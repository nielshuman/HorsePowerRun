import { randomUUID } from "node:crypto";
import { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { count as countRows } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { migrationsFolder, type Db } from "../src/db.ts";
import { registrations } from "../src/schema.ts";

// A real Postgres inside this process, so the tests need no database server.
// Starting it is slow: every test file starts one and empties it for each test.
const pglite = new PGlite();
after(() => pglite.close());

const pgliteDb = drizzle(pglite);
await migrate(pgliteDb, { migrationsFolder });
export const db: Db = pgliteDb;

export const testConfig = (changes: Record<string, string> = {}) =>
  loadConfig({
    DATABASE_URL: "unused",
    SIGNUP_OPEN: "true",
    EVENT_DATE: "2027-04-18",
    PAY_BEFORE: "2027-04-01",
    COST_PER_PARTICIPANT: "37.50",
    COST_PER_PASSENGER: "27.50",
    PAYMENT_IBAN: "NL00 TEST 0000 0000 00",
    PAYMENT_NAME: "Test",
    SMTP_HOST: "localhost",
    SMTP_USER: "test",
    SMTP_PASSWORD: "test",
    MAIL_FROM: "test@example.com",
    ...changes,
  });

export const signUp = (changes: Record<string, unknown> = {}) => ({
  submission_id: randomUUID(),
  lang: "nl",
  agree: true,
  salutation: "ms",
  first_name: "Test",
  last_name: "Rijder",
  address: "Dorpsstraat 1",
  postcode: "1234 AB",
  city: "Jubbega",
  country: "NL",
  birthdate: "1960-05-04",
  phone: "+31 6 12345678",
  emergency_phone: "0612345678",
  email: "rider@example.com",
  passengers: [],
  vehicle_type: "solo",
  brand: "Eysink",
  model: "Type 1",
  engine_cc: 365,
  power: "2¾",
  build_year: 1912,
  plate: "AB-12-34",
  vehicle_info: "",
  participated_before: false,
  pioneer_certificate: "",
  frame_number: "123",
  engine_number: "456",
  engine_type: "",
  engine_brand: "",
  pay_in_advance: true,
  medal: true,
  remarks: "",
  ...changes,
});

/** The API with an empty database, and shortcuts to use it. */
export async function setup(changes: Record<string, string> = {}) {
  await db.delete(registrations);
  const config = testConfig(changes);
  const app = createApp({ db, config, onRegistered: () => {} });
  const post = async (body: unknown, headers: Record<string, string> = {}) => {
    const response = await app.request("/api/registrations", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as any };
  };
  const count = async () => (await db.select({ n: countRows() }).from(registrations))[0].n;
  return { db, config, app, post, count };
}
