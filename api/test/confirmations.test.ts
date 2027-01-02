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
    ({ ...signUp(changes), reference: "HPR27-007", passengers: "", edition: 2027, amount_cents: 6500, created_at: new Date("2027-01-02T10:00:00Z"), ...changes }) as unknown as Registration;

  const dutch = confirmationEmail(registration({ first_name: "<b>Test</b>", passengers: "Een Ander" }), config);
  assert.equal(dutch.subject, "Voorlopig ingeschreven: betaling nog nodig – HorsePowerRun 2027");
  assert.match(dutch.text, /HPR27-007/);
  assert.match(dutch.text, /Bedrag: €\s65,00\nIBAN: NL00 TEST/);
  assert.match(dutch.text, /uiterlijk op 16 januari/);
  assert.match(dutch.text, /4 mei 1960/);
  assert.doesNotMatch(dutch.html, /<b>/);

  const late = registration({ created_at: new Date("2027-04-10T10:00:00Z") });
  assert.match(confirmationEmail(late, config).text, /uiterlijk op 17 april/, "before the event");
});
