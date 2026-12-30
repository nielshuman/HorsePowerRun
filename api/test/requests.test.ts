import assert from "node:assert/strict";
import { test } from "node:test";
import { sendEmails, type Mail } from "../src/mailer.ts";
import { participantList, TAB, updateSheet } from "../src/participants.ts";
import { fakeGoogle } from "./fake-google.ts";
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

test("a request is not on the public list until the organiser unticks it", async () => {
  const { db, config, post } = await setup(settings);
  const google = fakeGoogle();
  await post(signUp({ first_name: "Gewoon" }));
  await post(signUp({ first_name: "Aanvraag", build_year: 1922 }));
  await updateSheet(db, google.sheet, config);
  const names = async () => (await participantList(db, google.sheet)())!.map((p) => p.name.split(" ")[0]);
  const [header, normal, request] = google.rows(TAB);
  // Both paid, so only the request keeps someone off the list
  normal[header.indexOf("Overboeking ontvangen")] = true;
  request[header.indexOf("Overboeking ontvangen")] = true;
  assert.deepEqual(await names(), ["Gewoon"]);

  const link = header.indexOf("Betaallink");
  assert.match(String(request[link]), /\/api\/pay\/[0-9a-f-]{36}$/);
  assert.ok(!normal[link]);
  const asked = header.indexOf("Aanvraag");
  assert.deepEqual([normal[asked], request[asked]], ["", "Ja"]);
  request[header.indexOf("Te beoordelen")] = false;
  assert.deepEqual(await names(), ["Gewoon", "Aanvraag"]);

  header[header.indexOf("Te beoordelen")] = "Oude lijst";
  assert.deepEqual(await names(), ["Gewoon"], "a list without the column");
});
