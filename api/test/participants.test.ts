import assert from "node:assert/strict";
import { test } from "node:test";
import { eq, sql } from "drizzle-orm";
import type { Db } from "../src/db.ts";
import { originals, payments, registrations } from "../src/schema.ts";
import { setup, signUp } from "./helpers.ts";

const change = (db: Db, name: string, values: Partial<typeof registrations.$inferInsert>) =>
  db.update(registrations).set(values).where(eq(registrations.first_name, name));

test("the public list shows the corrections of the organisers and no personal details", async () => {
  const { db, app, post } = await setup();
  const list = async () => ((await (await app.request("/api/participants")).json()) as any).participants;
  assert.deepEqual(await list(), []);

  for (const first_name of ["Jan", "Sven", "Afgemeld", "Vorige"]) await post(signUp({ first_name }));
  await db.update(registrations).set({ transfer_received: true });
  await change(db, "Jan", { model: "Type 2" });
  await change(db, "Afgemeld", { cancelled: true });
  await change(db, "Vorige", { edition: 2026 });
  const jan = { name: "Jan Rijder", country: "NL", brand: "Eysink", model: "Type 2", build_year: 1912, engine_cc: 365, power: "2¾" };
  assert.deepEqual(await list(), [jan, { ...jan, name: "Sven Rijder", model: "Type 1" }]);

  const [original] = await db.select().from(originals);
  assert.equal((original.submitted as any).model, "Type 1", "what was filled in is kept");
});

test("only who paid is on the public list", async () => {
  const { db, app, post } = await setup();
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
  await pay("Terug", "paid", 3750);
  await change(db, "Overgemaakt", { transfer_received: true });

  const { participants } = (await (await app.request("/api/participants")).json()) as any;
  assert.deepEqual(participants.map((p: any) => p.name.split(" ")[0]), ["Betaald", "Deels", "Overgemaakt"]);
});

test("in Mathesar, the organisers can correct a sign-up, but not its number or price, and not delete it", async () => {
  const { db, post } = await setup();
  await post(signUp());
  const asOrganiser = (query: string) =>
    db.transaction(async (tx) => {
      await tx.execute(sql`set local role organiser`);
      await tx.execute(sql.raw(query));
    });
  const refuses = (query: string, why: RegExp) =>
    assert.rejects(asOrganiser(query), (error: Error) => why.test(String(error.cause)), query);

  await asOrganiser(`update registrations set "Achternaam" = 'Beter', "Afgemeld" = true, "Passagiers" = '["Een Ander"]'`);
  for (const column of ["amount_cents", "number", "edition"]) {
    await refuses(`update registrations set ${column} = 7`, /niet wijzigen/);
  }
  await refuses(`update registrations set "Online betaling" = 'Betaald'`, /"Online betaling" niet wijzigen/);
  await refuses(`update registrations set "Bouwjaar" = 191`, /bouwjaar_klopt/);
  await refuses(`update registrations set "Voornaam" = ''`, /naam_ingevuld/);
  await refuses(`update registrations set "Passagiers" = '"Een Ander"'`, /passagiers_is_een_lijst/);
  await refuses(`update originals set submitted = '{}'`, /permission denied/);
  await refuses(`update payments set status = 'paid'`, /permission denied/);
  await refuses(`delete from registrations`, /permission denied/);
  await refuses(`truncate registrations cascade`, /permission denied/);

  const [r] = await db.select().from(registrations);
  assert.deepEqual([r.last_name, r.cancelled, r.passengers, r.reference, r.amount], ["Beter", true, ["Een Ander"], "HPR27-001", "37.50"]);
});
