import assert from "node:assert/strict";
import { test } from "node:test";
import { sendEmails, type Mail } from "../src/mailer.ts";
import { registrations } from "../src/schema.ts";
import { setup, signUp } from "./helpers.ts";

test(
"saves a sign-up and works out the price itself", async () => {
  const { db, post } = await setup();
  const { status, body } = await post(signUp({ passengers: ["Een Ander", "Nog Iemand"], amount_cents: 1 }));
  assert.equal(status, 201);
  assert.deepEqual(body, { number: "HPR27-001", amount_cents: 9250, request: false });

  const rows = await db.select().from(registrations);
  assert.equal(rows[0].birthdate, "1960-05-04");
  assert.deepEqual(rows[0].passengers, ["Een Ander", "Nog Iemand"]);
  assert.equal(rows[0].power, "2¾");
});

test("numbers count up, and sending the same form twice registers once", async () => {
  const { post, count } = await setup();
  const form = signUp();
  const results = await Promise.all([post(form), post(form), post(signUp())]);
  assert.deepEqual(results.map((r) => r.body.number), ["HPR27-001", "HPR27-001", "HPR27-002"]);
  assert.equal(await count(), 2);
});

test("one email address can sign up several people, each with their own number and email", async () => {
  const { db, config, post } = await setup();
  await post(signUp({ first_name: "Broer", last_name: "Een" }));
  await post(signUp({ first_name: "Broer", last_name: "Twee" }));
  const sent: Mail[] = [];
  await sendEmails(db, config, async (mail) => sent.push(mail));
  assert.deepEqual(sent.map((mail) => mail.to), ["rider@example.com", "rider@example.com"]);
  assert.match(sent[0].text, /HPR27-001[^]*Broer Een/);
  assert.match(sent[1].text, /HPR27-002[^]*Broer Twee/);
});

test("the refund date is 1 April of the year of the event, unless it is set", async () => {
  const refundBefore = async (changes = {}) => {
    const { app } = await setup(changes);
    return ((await (await app.request("/api/edition")).json()) as any).refund_before;
  };
  assert.equal(await refundBefore(), "2027-04-01");
  assert.equal(await refundBefore({ REFUND_BEFORE: "2027-03-15" }), "2027-03-15");
});

test("people from the Netherlands pay online, others can also choose a bank transfer", async () => {
  const { post } = await setup();
  const result = async (country: string, pay_by?: string) => {
    const { status, body } = await post(signUp({ country, pay_by }));
    return status === 201 ? "ok" : body.fields;
  };
  assert.equal(await result("NL", "online"), "ok");
  assert.deepEqual(await result("NL", "transfer"), ["pay_by"]);
  assert.equal(await result("DE", "online"), "ok");
  assert.equal(await result("DE", "transfer"), "ok");
  assert.deepEqual(await result("DE", "event"), ["pay_by"]);
  assert.deepEqual(await result("DE"), ["pay_by"]);
});
