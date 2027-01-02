import { sql, type SQL } from "drizzle-orm";
import { boolean, check, date, integer, jsonb, numeric, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

// All tables of the database. After a change here, run: npm run migration
//
// The organisers see and correct `registrations` in Mathesar (see README.md). What is useful to them has a Dutch name
// in the database; in the code, the names are the same as the fields of the form (_includes/formulier.html).
// What they may change is in the function lock_registrations, in migrations/0008_organiser.sql.

const no = (name: string) => boolean(name).notNull().default(false);

export const registrations = pgTable(
  "registrations",
  {
    // For example HPR27-001
    reference: text("Inschrijfnummer").notNull().generatedAlwaysAs(
      (): SQL => sql`'HPR' || ${registrations.edition} % 100 || '-' || lpad(${registrations.number}::text, 3, '0')`,
    ),
    first_name: text("Voornaam").notNull(),
    last_name: text("Achternaam").notNull(),
    online_payment: text("Online betaling").notNull().default(""), // for the organisers, see payments.ts
    transfer_received: no("Overboeking ontvangen"),
    cancelled: no("Afgemeld"),
    to_judge: no("Te beoordelen"), // a request that is not accepted yet, see isRequest
    notes: text("Notities").notNull().default(""),

    // Motorcycle
    brand: text("Merk").notNull(),
    model: text("Model").notNull(),
    build_year: integer("Bouwjaar").notNull(),
    engine_cc: integer("Cilinderinhoud").notNull(),
    power: text("HorsePower").notNull(), // text, for values like 2¾
    vehicle_type: text("Soort", { enum: ["solo", "sidecar", "forecar", "tricycle"] }).notNull(),
    plate: text("Kenteken").notNull(),
    vehicle_info: text("Extra informatie").notNull(),
    participated_before: boolean("Eerder meegedaan").notNull(),
    pioneer_certificate: text("Pioneercertificaat").notNull(),
    frame_number: text("Framenummer").notNull(),
    engine_number: text("Motornummer").notNull(),
    engine_type: text("Motortype").notNull(),
    engine_brand: text("Merk motorblok").notNull(),

    // Person
    passengers: jsonb("Passagiers").$type<string[]>().notNull(), // names
    medal: boolean("Medaille").notNull(),
    remarks: text("Opmerkingen").notNull(),
    salutation: text("Aanhef", { enum: ["mr", "ms"] }), // optional
    address: text("Adres").notNull(),
    postcode: text("Postcode").notNull(),
    city: text("Woonplaats").notNull(),
    country: text("Land").notNull(),
    birthdate: date("Geboortedatum").notNull(),
    phone: text("Telefoon").notNull(),
    emergency_phone: text("Noodtelefoon").notNull(),
    email: text("E-mail").notNull(), // not unique: people sign up others with their own address

    // Only to look at
    amount: numeric("Bedrag", { precision: 8, scale: 2 }).generatedAlwaysAs((): SQL => sql`${registrations.amount_cents} / 100.0`),
    pay_by: text("Betaalt via", { enum: ["online", "transfer"] }), // empty for a request: nothing to pay yet
    pay_link: text("Betaallink").notNull().default(""), // to send to someone whose request is accepted
    created_at: timestamp("Ingeschreven", { withTimezone: true }).notNull().defaultNow(),

    // Only for the API
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    submission_id: uuid().notNull().unique(), // made by the form, so that sending twice does not register twice
    edition: integer().notNull(),
    number: integer().notNull(), // per edition
    lang: text({ enum: ["nl", "en", "de", "fr"] }).notNull(),
    amount_cents: integer().notNull(), // the price in euros when signing up
    amount_gbp_pence: integer(), // only for who chose to pay online in pounds: the price for that
    pay_token: uuid().notNull().unique().defaultRandom(), // secret part of the link to pay
    confirmation_sent_at: timestamp({ withTimezone: true }),
    paid_email_sent_at: timestamp({ withTimezone: true }), // when an email said that the payment was received
    // For the next email, whichever that is
    confirmation_attempts: integer().notNull().default(0),
    confirmation_next_try: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.edition, table.number),
    // The form is stricter. These catch typing mistakes in Mathesar
    check("naam_ingevuld", sql`${table.first_name} <> '' and ${table.last_name} <> ''`),
    check("bouwjaar_klopt", sql`${table.build_year} between 1880 and 1929`),
    check("cilinderinhoud_klopt", sql`${table.engine_cc} between 1 and 30000`),
    check("soort_klopt", sql`${table.vehicle_type} in ('solo', 'sidecar', 'forecar', 'tricycle')`),
    check("aanhef_klopt", sql`${table.salutation} in ('mr', 'ms')`),
    check("passagiers_is_een_lijst", sql`jsonb_typeof(${table.passengers}) = 'array'`),
  ],
);

/** What someone filled in, as it came in. Corrections do not change it. */
export const originals = pgTable("originals", {
  registration_id: integer()
    .primaryKey()
    .references(() => registrations.id, { onDelete: "cascade" }),
  submitted: jsonb().notNull(),
});

/** Attempts to pay online. A registration can have several: cancelled, expired, and then paid. */
export const payments = pgTable("payments", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  registration_id: integer()
    .notNull()
    .references(() => registrations.id, { onDelete: "cascade" }),
  mollie_id: text().notNull().unique(),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  amount_cents: integer().notNull(), // in pence when the registration has a price in pounds
  returned_cents: integer().notNull().default(0), // refunds and chargebacks
  status: text({ enum: ["open", "pending", "authorized", "paid", "canceled", "expired", "failed"] }).notNull(),
  method: text(), // ideal, creditcard...
  paid_at: timestamp({ withTimezone: true }),
});

export type Payment = typeof payments.$inferSelect;
export type Registration = typeof registrations.$inferSelect;
