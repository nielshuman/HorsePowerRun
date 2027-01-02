import { and, asc, eq, exists, or, sql } from "drizzle-orm";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { payments, registrations } from "./schema.ts";

/**
 * The public list of this edition, with the corrections of the organisers.
 * Everyone may see this, so do not add personal details: the form says what is public.
 */
export function participantList(db: Db, config: Config) {
  // Only who paid, so nobody can put something on the website just by filling in the form.
  // Who got a part back, for example for a passenger, still takes part
  const paidOnline = db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.registration_id, registrations.id),
        eq(payments.status, "paid"),
        sql`${payments.returned_cents} < ${payments.amount_cents}`,
      ),
    );
  return db
    .select({
      name: sql<string>`${registrations.first_name} || ' ' || ${registrations.last_name}`,
      country: registrations.country, // two letters as in the form, such as NL
      brand: registrations.brand,
      model: registrations.model,
      build_year: registrations.build_year,
      engine_cc: registrations.engine_cc,
      power: registrations.power,
    })
    .from(registrations)
    .where(
      and(
        eq(registrations.edition, config.EDITION),
        eq(registrations.cancelled, false),
        eq(registrations.to_judge, false),
        or(eq(registrations.transfer_received, true), exists(paidOnline)),
      ),
    )
    .orderBy(asc(registrations.number));
}
