import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { payments, registrations } from "../src/schema.ts";
import { updateSheet, participantList, TAB } from "../src/participants.ts";
import { account, fakeGoogle } from "./fake-google.ts";
import { setup, signUp, testConfig } from "./helpers.ts";

const column = (rows: any[][], name: string) => rows.slice(1).map((row) => row[rows[0].indexOf(name)]);

test("adds one row per sign-up and never touches it again", async () => {
  const { db, post } = await setup();
  const google = fakeGoogle();
  await post(signUp({ passengers: ["Een Ander", "Nog Iemand"], vehicle_info: "=1+1" }));
  await updateSheet(db, google.sheet);

  const rows = google.rows(TAB);
  assert.deepEqual(column(rows, "Nummer"), ["HPR27-001"]);
  assert.deepEqual(column(rows, "Passagiers"), ["Een Ander, Nog Iemand"]);
  assert.deepEqual(column(rows, "Bedrag"), [92.5]);
  assert.deepEqual(column(rows, "Geboortedatum"), [22040], "4 May 1960 as Sheets counts it");
  assert.deepEqual(column(rows, "Extra informatie"), ["=1+1"]);

  // The organiser corrects a row and moves the columns around; a new sign-up still fits
  rows[1][rows[0].indexOf("Merk")] = "Verbeterd";
  rows.forEach((row) => row.reverse());
  rows.forEach((row, index) => row.unshift(index ? "prijs" : "Eigen kolom"));
  await post(signUp({ brand: "Ariel", salutation: "" }));
  await updateSheet(db, google.sheet);
  await updateSheet(db, google.sheet);
  assert.deepEqual(column(rows, "Nummer"), ["HPR27-001", "HPR27-002"]);
  assert.deepEqual(column(rows, "Merk"), ["Verbeterd", "Ariel"]);
  assert.deepEqual(column(rows, "Aanhef"), ["Mevr.", ""], "optional");
  assert.deepEqual(column(rows, "Eigen kolom"), ["prijs", ""]);

  // A row the organiser removed does not come back
  rows.splice(1, 1);
  await updateSheet(db, google.sheet);
  assert.deepEqual(column(rows, "Nummer"), ["HPR27-002"]);
});

test("tries again when Google fails, without adding someone twice", async () => {
  const { db, post } = await setup();
  const google = fakeGoogle();
  await post(signUp());
  google.down = true;
  await assert.rejects(updateSheet(db, google.sheet), /503/);
  google.down = false;
  await updateSheet(db, google.sheet);

  await post(signUp());
  google.loseAnswer = true;
  await assert.rejects(updateSheet(db, google.sheet), /500/);
  google.loseAnswer = false;
  await updateSheet(db, google.sheet);
  assert.deepEqual(column(google.rows(TAB), "Nummer"), ["HPR27-001", "HPR27-002"]);
});

test("the public list shows the organiser's corrections and no personal details", async (t) => {
  const { db, config, post } = await setup();
  const google = fakeGoogle();
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const app = createApp({ db, config, participants: participantList(db, google.sheet), onChange: () => {} });
  const get = async () => {
    const response = await app.request("/api/participants");
    return { status: response.status, body: (await response.json()) as any };
  };
  assert.deepEqual((await get()).body, { participants: [] }, "no tab yet");

  await post(signUp({ first_name: "Jan" }));
  await post(signUp({ first_name: "Sven", country: "Zweden" }));
  await post(signUp({ first_name: "Verwijderde" }));
  await post(signUp({ first_name: "Afgemelde" }));
  await updateSheet(db, google.sheet);
  const rows = google.rows(TAB);
  rows.slice(1).forEach((row) => (row[rows[0].indexOf("Overboeking ontvangen")] = true));
  rows[1][rows[0].indexOf("Model")] = "Type 2";
  rows.splice(3, 1);
  rows[0].push("Afgemeld"); // the organiser may add this column
  rows[3].push(true);
  rows.push(rows[0].map((name) => (name === "Achternaam" ? "Handmatig" : ""))); // added by hand
  rows.push(["", ""]);

  t.mock.timers.tick(61_000);
  const expected = [
    { name: "Jan Rijder", country: "NL", brand: "Eysink", model: "Type 2", build_year: "1912", engine_cc: "365", power: "2¾" },
    { name: "Sven Rijder", country: "", brand: "Eysink", model: "Type 1", build_year: "1912", engine_cc: "365", power: "2¾" },
    { name: "Handmatig", country: "", brand: "", model: "", build_year: "", engine_cc: "", power: "" },
  ];
  assert.deepEqual((await get()).body.participants, expected);

  const { reads } = google;
  await Promise.all([get(), get()]);
  assert.equal(google.reads, reads, "at most one read a minute");
  google.down = true;
  t.mock.timers.tick(61_000);
  assert.deepEqual((await get()).body.participants, expected, "keeps the last list when Google fails");

  // Without its first row the list cannot be read, so keep the last one
  google.down = false;
  rows[0][rows[0].indexOf("Nummer")] = "Weg";
  t.mock.timers.tick(61_000);
  assert.deepEqual((await get()).body.participants, expected);
});

test("only who paid is on the public list", async () => {
  const { db, post } = await setup();
  const google = fakeGoogle();
  const people = ["Niets", "Bezig", "Mislukt", "Betaald", "Deels", "Terug", "Overgemaakt"];
  for (const first_name of people) await post(signUp({ first_name }));
  const pay = async (name: string, status: "paid" | "pending" | "failed", returned_cents = 0) => {
    const [r] = (await db.select().from(registrations)).filter((r) => r.first_name === name);
    const { id: registration_id, amount_cents } = r;
    await db.insert(payments).values({ registration_id, mollie_id: `tr_${name}`, amount_cents, status, returned_cents });
  };
  await pay("Bezig", "pending");
  await pay("Mislukt", "failed");
  await pay("Betaald", "paid");
  await pay("Deels", "paid", 100);
  await pay("Terug", "paid", 100_000);
  await updateSheet(db, google.sheet);
  const [header, ...rows] = google.rows(TAB);
  rows.at(-1)![header.indexOf("Overboeking ontvangen")] = true;

  const list = await participantList(db, google.sheet)();
  assert.deepEqual(list!.map((p) => p.name.split(" ")[0]), ["Betaald", "Deels", "Overgemaakt"]);
});

test("without a sheet the list is unavailable; a wrong key stops the start", async () => {
  const { app } = await setup({ GOOGLE_SHEET_ID: "", GOOGLE_SERVICE_ACCOUNT: "" });
  assert.equal((await app.request("/api/participants")).status, 503);

  const key = Buffer.from(JSON.stringify(account)).toString("base64");
  assert.deepEqual(testConfig({ GOOGLE_SERVICE_ACCOUNT: key }).GOOGLE_SERVICE_ACCOUNT, account);
  assert.throws(() => testConfig({ GOOGLE_SERVICE_ACCOUNT: "nonsense" }), /base64/);
  assert.throws(() => loadConfig({}), /DATABASE_URL/);
});
