import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmationEmail } from "../src/email.ts";
import { sendEmails, type Mail } from "../src/mailer.ts";
import { registrations, type Registration } from "../src/schema.ts";
import { setup, signUp, testConfig } from "./helpers.ts";

test("sends each confirmation once, and tries again later when it fails", async () => {
  const { db, config, post } = await setup();
  await post(signUp());
  const sent: Mail[] = [];
  let broken = true;
  const send = async (mail: Mail) => {
    if (broken) throw new Error("mail server is down (expected in this test)");
    sent.push(mail);
  };

  await sendEmails(db, config, send);
  broken = false;
  await sendEmails(db, config, send);
  assert.equal(sent.length, 0, "waits before trying again");

  await db.update(registrations).set({ confirmation_next_try: new Date(0) });
  await sendEmails(db, config, send);
  await sendEmails(db, config, send);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "rider@example.com");
});

test("the email is in the right language, escaped, and fits the way of paying", () => {
  const config = testConfig();
  const registration = (changes: Record<string, unknown>) =>
    ({ ...signUp(changes), id: 1, edition: 2027, number: 7, amount_cents: 6500 }) as unknown as Registration;

  const dutch = confirmationEmail(registration({ first_name: "<b>Test</b>", passengers: ["Een Ander"] }), config);
  assert.equal(dutch.subject, "Voorlopig ingeschreven: betaling nog nodig – HorsePowerRun 2027");
  assert.match(dutch.text, /HPR27-007/);
  assert.match(dutch.text, /€\s65,00 overmaken naar IBAN NL00 TEST/);
  assert.match(dutch.text, /vóór 1 april/);
  assert.match(dutch.text, /4 mei 1960/);
  assert.doesNotMatch(dutch.html, /<b>/);

  const french = confirmationEmail(registration({ lang: "fr", pay_in_advance: false }), config);
  assert.equal(french.subject, "Inscription confirmée – HorsePowerRun 2027", "nothing to wait for when paying at the event");
  assert.match(french.text, /régler 65,00\s€ sur place/);
  assert.doesNotMatch(french.text, /IBAN/);
});
