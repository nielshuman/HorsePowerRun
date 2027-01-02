import assert from "node:assert/strict";
import { test } from "node:test";
import { sendEmails, type Mail } from "../src/mailer.ts";
import { registrations } from "../src/schema.ts";
import { setup, signUp } from "./helpers.ts";

const settings = { MOLLIE_API_KEY: "test_key", COST_PER_PARTICIPANT_GBP: "35", COST_PER_PASSENGER_GBP: "25" };

test("a motorcycle from after 1920 is a request: nothing to pay yet, and an email that says so", async () => {
  const { db, config, post } = await setup(settings);
  // Also when someone gets around the form and asks to pay
  const { status, body } = await post(signUp({ build_year: 1921 }));
  assert.equal(status, 201);
  assert.equal(body.request, true);
  assert.equal(body.pay_url, undefined);
  assert.equal(body.amount_cents, 3750);
  assert.equal((await post(signUp({ build_year: 1921, pay_by: undefined }))).status, 201, "what the form sends");
  assert.equal((await post(signUp({ build_year: 1921, country: "UK", currency: "GBP" }))).status, 422);

  const sent: Mail[] = [];
  await sendEmails(db, config, async (mail) => sent.push(mail));
  assert.equal(sent.length, 2, "at once");
  assert.equal(sent[0].subject, "Aanvraag ontvangen – HorsePowerRun 2027");
  assert.match(sent[0].text, /nog niet definitief/);
  assert.doesNotMatch(sent[0].text, /IBAN|api\/pay|37,50|is gelukt/);
});

test("1920 is still a normal sign-up, 1929 the last year for a request", async () => {
  const { post } = await setup();
  assert.equal((await post(signUp({ build_year: 1920 }))).body.request, false);
  assert.equal((await post(signUp({ build_year: 1929 }))).body.request, true);
});

test("a request is not on the public list until the organisers accept it", async () => {
  const { db, app, post } = await setup(settings);
  await post(signUp({ first_name: "Gewoon" }));
  await post(signUp({ first_name: "Aanvraag", build_year: 1922 }));
  // Both paid, so only the request keeps someone off the list
  await db.update(registrations).set({ transfer_received: true });
  const names = async () =>
    ((await (await app.request("/api/participants")).json()) as any).participants.map((p: any) => p.name.split(" ")[0]);
  assert.deepEqual(await names(), ["Gewoon"]);

  const [normal, request] = await db.select().from(registrations).orderBy(registrations.number);
  assert.deepEqual([normal.to_judge, request.to_judge], [false, true]);
  assert.equal(request.pay_link, `https://api.horsepowerrun.nl/api/pay/${request.pay_token}`);
  assert.equal(normal.pay_link, "");

  await db.update(registrations).set({ to_judge: false });
  assert.deepEqual(await names(), ["Gewoon", "Aanvraag"]);
});
