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

test("paying at the event can cost extra, once per sign-up", async () => {
  const { app, post } = await setup({ EXTRA_COST_PAY_AT_EVENT: "5.00" });
  const edition = (await (await app.request("/api/edition")).json()) as any;
  assert.equal(edition.extra_cost_pay_at_event, 500);
  const amount = async (changes: Record<string, unknown>) => (await post(signUp(changes))).body.amount_cents;
  assert.equal(await amount({ pay_in_advance: true, passengers: ["Een Ander"] }), 6500);
  assert.equal(await amount({ pay_in_advance: false, passengers: ["Een Ander"] }), 7000);
});

test("without an extra amount both ways to pay cost the same", async () => {
  const { post } = await setup();
  assert.equal((await post(signUp({ pay_in_advance: false }))).body.amount_cents, 3750);
});
