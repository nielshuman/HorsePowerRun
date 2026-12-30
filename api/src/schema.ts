import { boolean, date, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

// All tables of the database. After a change here, run: npm run migration
// The names are the same as the fields of the form (_includes/formulier.html).

export const registrations = pgTable(
  "registrations",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    submission_id: uuid().notNull().unique(), // made by the form, so that sending twice does not register twice
    edition: integer().notNull(),
    number: integer().notNull(), // per edition: HPR27-001
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lang: text({ enum: ["nl", "en", "de", "fr"] }).notNull(),

    // Person
    salutation: text({ enum: ["mr", "ms"] }), // optional
    first_name: text().notNull(),
    last_name: text().notNull(),
    address: text().notNull(),
    postcode: text().notNull(),
    city: text().notNull(),
    country: text().notNull(),
    birthdate: date().notNull(),
    phone: text().notNull(),
    emergency_phone: text().notNull(),
    email: text().notNull(), // not unique: people sign up others with their own address
    passengers: jsonb().$type<string[]>().notNull(), // names

    // Motorcycle
    vehicle_type: text({ enum: ["solo", "sidecar", "forecar", "tricycle"] }).notNull(),
    brand: text().notNull(),
    model: text().notNull(),
    engine_cc: integer().notNull(),
    power: text().notNull(), // text, for values like 2¾
    build_year: integer().notNull(),
    plate: text().notNull(),
    vehicle_info: text().notNull(),
    participated_before: boolean().notNull(),
    pioneer_certificate: text().notNull(),
    frame_number: text().notNull(),
    engine_number: text().notNull(),
    engine_type: text().notNull(),
    engine_brand: text().notNull(),

    // Finish
    pay_by: text({ enum: ["online", "transfer"] }), // empty for a request: nothing to pay yet
    medal: boolean().notNull(),
    remarks: text().notNull(),
    amount_cents: integer().notNull(), // the price in euros when signing up
    amount_gbp_pence: integer(), // only for who chose to pay online in pounds: the price for that

    // Confirmation email
    confirmation_sent_at: timestamp({ withTimezone: true }),
    paid_email_sent_at: timestamp({ withTimezone: true }), // when an email said that the payment was received
    // For the next email, whichever that is
    confirmation_attempts: integer().notNull().default(0),
    confirmation_next_try: timestamp({ withTimezone: true }).notNull().defaultNow(),

    // Google Sheet
    sheet_added_at: timestamp({ withTimezone: true }), // when it was added to the organiser's list
    sheet_payment: text(), // what the payments tab says now

    pay_token: uuid().notNull().unique().defaultRandom(), // secret part of the link to pay
  },
  (table) => [unique().on(table.edition, table.number)],
);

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
