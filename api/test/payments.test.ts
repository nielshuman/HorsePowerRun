import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import { confirmationEmail } from "../src/email.ts";
import { sendEmails, type Mail } from "../src/mailer.ts";
import { paymentService } from "../src/payments.ts";
import { registrations } from "../src/schema.ts";
import { fakeMollie } from "./fake-mollie.ts";
import { setup, signUp } from "./helpers.ts";

const SITE = "https://horsepowerrun.nl";
const API = "https://api.horsepowerrun.nl";
const TRANSFER = { country: "BE", pay_by: "transfer" };

async function setupPayments(changes = {}) {
  const base = await setup({ MOLLIE_API_KEY: "test_key", ...changes });
  const fake = fakeMollie();
  const payments = paymentService(base.db, base.config, fake.mollie);
  const app = createApp({ db: base.db, config: base.config, payments, onChange: () => {} });
  const register = async (changes = {}) => {
    const response = await app.request("/api/registrations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(signUp(changes)),
    });
    return (await response.json()) as { pay_url?: string };
  };
  /** Open a link, and return where it leads. */
  const open = async (url: string) => (await app.request(url)).headers.get("location");
  const webhook = async (id: string) =>
    (await app.request("/api/mollie/webhook", { method: "POST", body: new URLSearchParams({ id }) })).status;
  return { ...base, fake, register, open, webhook };
}

test("goes from sign-up to Mollie and back to the thank-you page", async () => {
  const { fake, register, open } = await setupPayments();
  const { pay_url } = await register({ passengers: ["Een Ander"], lang: "de" });
  const token = pay_url!.split("/").at(-1)!;
  assert.equal(await open(pay_url!), "https://mollie.example/checkout/tr_1");

  const { asked } = fake.payments.get("tr_1")!;
  assert.deepEqual(asked.amount, { currency: "EUR", value: "65.00" });
  assert.equal(asked.description, "HorsePowerRun HPR27-001 Test Rijder");
  assert.equal(asked.locale, "de_DE");
  assert.equal(asked.redirectUrl, `${API}/api/paid/${token}`);
  assert.equal(asked.webhookUrl, `${API}/api/mollie/webhook`);

  // The visitor can be back before the webhook
  fake.change("tr_1", { status: "paid", method: "ideal", paidAt: "2027-01-02T10:00:00+00:00" });
  assert.equal(await open(`/api/paid/${token}`), `${SITE}/de/bedankt`);
  assert.equal(await open(pay_url!), `${SITE}/de/bedankt`, "nobody pays twice");
  assert.equal(fake.payments.size, 1);
});

test("the same link gives the open payment again, and a new one after it was cancelled", async () => {
  const { fake, register, open } = await setupPayments();
  const pay = (await register()).pay_url!;
  const paid = pay.replace("/pay/", "/paid/");
  const token = pay.split("/").at(-1);

  assert.deepEqual(await Promise.all([open(pay), open(pay)]), Array(2).fill("https://mollie.example/checkout/tr_1"));
  fake.change("tr_1", { status: "canceled" });
  assert.equal(await open(paid), `${SITE}/nl/betaling?status=open&pay=${token}`);
  assert.equal(await open(pay), "https://mollie.example/checkout/tr_2");

  fake.change("tr_2", { status: "pending", method: "banktransfer" });
  assert.equal(await open(paid), `${SITE}/nl/betaling?status=pending&pay=${token}`);
  assert.equal(await open(pay), `${SITE}/nl/betaling?status=pending&pay=${token}`, "money is on its way");
  assert.equal(fake.payments.size, 2);
});

test("a partly refunded payment is not asked for again", async () => {
  const { fake, register, open, webhook } = await setupPayments();
  const pay = (await register()).pay_url!;
  await open(pay);
  fake.change("tr_1", { status: "paid", amountRefunded: { value: "10.00" } });
  await webhook("tr_1");
  assert.match((await open(pay))!, /status=partly_returned/);
  assert.equal(fake.payments.size, 1);
});

test("the webhook asks Mollie, ignores unknown payments and wants a retry when Mollie fails", async () => {
  const { fake, register, open, webhook } = await setupPayments();
  await open((await register()).pay_url!);
  assert.equal(await webhook("tr_unknown"), 200);
  fake.down = true;
  assert.equal(await webhook("tr_1"), 500);
  assert.match((await open((await register()).pay_url!))!, /\/nl\/betaling\?status=error/);
});

test("an older answer from Mollie that comes in later does not undo a payment", async () => {
  const { db, config, fake, register, open, webhook } = await setupPayments();
  await open((await register()).pay_url!);
  const [registration] = await db.select().from(registrations);

  // Mollie answers "open", but that answer only gets here after the webhook
  const older = structuredClone(fake.payments.get("tr_1")!);
  let arrive!: () => void;
  const delay = new Promise<void>((resolve) => (arrive = resolve));
  const slow = paymentService(db, config, { ...fake.mollie, get: async () => (await delay, older) });
  const status = slow.status(registration);
  fake.change("tr_1", { status: "paid" });
  await webhook("tr_1");
  arrive();
  assert.equal(await status, "paid");

  fake.change("tr_1", { amountRefunded: { value: "37.50" } });
  await webhook("tr_1");
  assert.equal(await slow.status(registration), "returned", "a refund still comes in");
});

test("finds payments that Mollie could not report, also when another one fails", async () => {
  const { db, config, fake, register, open } = await setupPayments();
  await open((await register()).pay_url!);
  await open((await register()).pay_url!);
  fake.change("tr_2", { status: "paid" });
  fake.payments.delete("tr_1");
  const service = paymentService(db, config, fake.mollie);
  await assert.rejects(service.recheck(), /404/);
  const all = await db.select().from(registrations).orderBy(registrations.id);
  assert.equal(await service.status(all[1]), "paid");
});

test("warns about a payment that is not in the database, but not about a made-up one", async () => {
  const { db, config, fake, register, open } = await setupPayments();
  await open((await register()).pay_url!);
  await db.delete(registrations);
  const warned: unknown[] = [];
  const service = paymentService(db, config, fake.mollie, (_, error) => warned.push(error));
  await service.webhook("tr_1");
  await service.webhook("tr_madeup");
  assert.deepEqual(warned, [], "not paid, or not at Mollie");
  fake.change("tr_1", { status: "paid", metadata: { registration: "HPR27-001" } });
  await service.webhook("tr_1");
  assert.deepEqual(warned, ["Mollie received tr_1, for registration HPR27-001"]);
});

test("no payment right away for a bank transfer, without a key, or with a wrong token", async () => {
  const { register, open } = await setupPayments();
  assert.equal((await register(TRANSFER)).pay_url, undefined);
  assert.equal(await open("/api/pay/00000000-0000-4000-8000-000000000000"), SITE);
  assert.equal(await open("/api/pay/nonsense"), SITE);
  const without = await setup({ MOLLIE_API_KEY: "" });
  assert.equal((await without.post(signUp())).body.pay_url, undefined);
});

test("the email has the link to pay, and the bank details except for the Dutch", async () => {
  const { db, config, register } = await setupPayments();
  const { pay_url } = await register();
  const [registration] = await db.select().from(registrations);
  for (const lang of ["nl", "en", "de", "fr"] as const) {
    const mail = confirmationEmail({ ...registration, lang, country: "DE" }, config);
    assert.ok(mail.text.includes(pay_url!) && mail.html.includes(`href="${pay_url}"`), lang);
    assert.match(mail.text, /NL00 TEST[^]*: HPR27-001/);
  }
  const dutch = confirmationEmail(registration, config);
  assert.ok(dutch.text.includes(pay_url!));
  assert.doesNotMatch(dutch.text + dutch.html, /IBAN/);

  // A transfer: first the bank details, then the link for who changes their mind
  const transfer = confirmationEmail({ ...registration, ...TRANSFER, pay_by: "transfer" }, config);
  assert.match(transfer.text, /NL00 TEST[^]*uiterlijk op[^]*Toch liever online[^]*api\/pay/);
  assert.ok(transfer.html.indexOf("NL00 TEST") < transfer.html.indexOf(`href="${pay_url}"`));
});

test("the organisers see what was paid online, next to their own corrections", async () => {
  const { db, fake, register, open, webhook } = await setupPayments();
  const status = async () =>
    (await db.select().from(registrations).orderBy(registrations.number)).map((r) => r.online_payment);
  const transfer = (await register(TRANSFER)).pay_url;
  assert.equal(transfer, undefined);
  const pay = (await register()).pay_url!;
  assert.deepEqual(await status(), ["", "Nog niet betaald"]);

  await open(pay);
  const change = async (values: object) => {
    fake.change("tr_1", values);
    await webhook("tr_1");
    return (await status())[1];
  };
  await db.update(registrations).set({ last_name: "Beter" });
  assert.equal(await change({ status: "pending" }), "In behandeling");
  assert.equal(await change({ status: "paid", method: "ideal", paidAt: "2027-01-02T10:00:00+00:00" }), "Betaald");
  assert.equal(await change({ amountRefunded: { value: "10.00" } }), "Deels terugbetaald");
  assert.equal(await change({ amountRefunded: { value: "37.50" } }), "Terugbetaald");
  assert.equal((await status())[0], "");
  assert.equal((await db.select().from(registrations))[0].last_name, "Beter");
});

test("who cancelled cannot pay any more and gets no more emails", async () => {
  const { db, config, fake, register, open, webhook } = await setupPayments();
  const cancel = (cancelled: boolean) =>
    db.update(registrations).set({ cancelled, confirmation_next_try: new Date(0) });
  const emails = async () => {
    const sent: Mail[] = [];
    await sendEmails(db, config, async (mail) => sent.push(mail));
    return sent.length;
  };
  const pay = (await register()).pay_url!;
  await cancel(true);
  assert.equal(await open(pay), `${SITE}/nl/betaling?status=cancelled`);
  assert.equal(fake.payments.size, 0, "Mollie is not asked for a payment");
  assert.equal(await emails(), 0);

  await cancel(false);
  await open(pay);
  assert.equal(fake.payments.size, 1, "the same link works again");

  // They still had the page of Mollie open: the organisers must see that there is something to refund
  await cancel(true);
  fake.change("tr_1", { status: "paid", method: "ideal", paidAt: "2027-01-02T10:00:00+00:00" });
  await webhook("tr_1");
  assert.equal(await open(pay.replace("/pay/", "/paid/")), `${SITE}/nl/betaling?status=cancelled`);
  const [r] = await db.select().from(registrations);
  assert.equal(r.online_payment, "Betaald");
  assert.equal(await emails(), 0);
});

test("the email waits for the payment, and has a link to pay only when that is needed", async () => {
  const { db, config, fake, register, open, webhook } = await setupPayments();
  const sent: Mail[] = [];
  const send = () => sendEmails(db, config, async (mail) => sent.push(mail));

  await register(TRANSFER);
  await send();
  assert.equal(sent.length, 1, "nothing to wait for");

  await open((await register()).pay_url!);
  await send();
  assert.equal(sent.length, 1, "waits for the payment");
  fake.change("tr_1", { status: "failed" });
  await webhook("tr_1");
  await send();
  assert.equal(sent.length, 1, "they may try again");
  fake.change("tr_1", { status: "paid" });
  await webhook("tr_1");
  await send();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].subject, "Inschrijving gelukt – HorsePowerRun 2027");
  assert.match(sent[1].text, /betaling van €\s37,50 ontvangen/);
  assert.doesNotMatch(sent[1].text + sent[1].html, /api\/pay|IBAN/);

  await open((await register()).pay_url!);
  fake.change("tr_2", { status: "pending" });
  await webhook("tr_2");
  await send();
  assert.equal(sent[2].subject, "Voorlopig ingeschreven: betaling wordt verwerkt – HorsePowerRun 2027");
  assert.match(sent[2].text, /wordt nog verwerkt/);
  assert.doesNotMatch(sent[2].text, /nog nodig/, "do not make people pay twice");
  assert.doesNotMatch(sent[2].text + sent[2].html, /api\/pay|IBAN/);

  const { pay_url } = await register();
  await db.update(registrations).set({ confirmation_next_try: new Date(0) }); // 10 minutes later
  await send();
  assert.equal(sent.length, 4);
  assert.ok(sent[3].html.includes(pay_url!));

  await open(pay_url!);
  fake.change("tr_3", { status: "paid" });
  await webhook("tr_3");
  await send();
  await send();
  assert.equal(sent.length, 5, "and says once that the later payment was received");
  assert.equal(sent[4].subject, "Inschrijving compleet: betaling ontvangen – HorsePowerRun 2027");
  assert.match(sent[4].text, /^Uw inschrijving is compleet!\n.*37,50 ontvangen/s);
  assert.doesNotMatch(sent[4].html, /api\/pay|IBAN/);
});

test("the Dutch go straight to iDEAL, others choose at Mollie, also after choosing a transfer", async () => {
  const { db, fake, register, open } = await setupPayments();
  await open((await register()).pay_url!);
  await open((await register({ country: "DE" })).pay_url!);
  await register(TRANSFER);
  const [, , transfer] = await db.select().from(registrations).orderBy(registrations.id);
  assert.equal(await open(`/api/pay/${transfer.pay_token}`), "https://mollie.example/checkout/tr_3");
  assert.deepEqual([...fake.payments.values()].map((payment) => payment.asked.method), ["ideal", undefined, undefined]);
});

test("people from the United Kingdom can choose to pay in pounds", async () => {
  const pounds = { COST_PER_PARTICIPANT_GBP: "35", COST_PER_PASSENGER_GBP: "25" };
  const { db, config, app, fake, post, register, open, webhook } = await setupPayments(pounds);
  const edition = (await (await app.request("/api/edition")).json()) as any;
  assert.deepEqual(edition.pounds, { participant: 3500, passenger: 2500 });

  const british = { lang: "en", country: "UK", passengers: ["Someone Else"] };
  const pay = (await register({ ...british, currency: "GBP" })).pay_url!;
  await open(pay);
  assert.deepEqual(fake.payments.get("tr_1")!.asked.amount, { currency: "GBP", value: "60.00" });

  const [registration] = await db.select().from(registrations);
  assert.equal(registration.amount_cents, 6500, "the price in euros is kept too");
  const { text } = confirmationEmail(registration, config);
  assert.match(text, /fee of £60\.00 online/);
  assert.match(text, /Amount: €65\.00\nIBAN/);

  fake.change("tr_1", { status: "paid", method: "creditcard" });
  await webhook("tr_1");
  assert.equal(await open(pay), `${SITE}/en/bedankt`);
  assert.equal((await db.select().from(registrations))[0].online_payment, "Betaald");

  await open((await register(british)).pay_url!);
  assert.equal(fake.payments.get("tr_2")!.asked.amount.currency, "EUR", "only for who chooses it");

  for (const changes of [{ country: "NL" }, { pay_by: "transfer" }]) {
    const { status, body } = await post(signUp({ ...british, currency: "GBP", ...changes }));
    assert.deepEqual([status, body.fields], [422, ["currency"]]);
  }
  const without = await setup({ MOLLIE_API_KEY: "test_key" });
  assert.equal((await without.post(signUp({ ...british, currency: "GBP" }))).status, 422);
});
