import { randomUUID } from "node:crypto";
import { eq, max, sql } from "drizzle-orm";
import { z } from "zod";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { originals, registrations, type Registration } from "./schema.ts";

const MAX_PASSENGERS = 3;
/** A newer motorcycle is a request: the organisers decide, so it cannot be paid yet. */
const LAST_BUILD_YEAR = 1920;
/** Anything newer than this cannot take part at all. Also in _includes/formulier.html. */
const LAST_REQUEST_YEAR = 1929;

/** The Dutch all have iDEAL/Wero, so they pay with that right away and are not asked how. Also in assets/js/signup.js. */
export const paysWithIdeal = (r: { country: string }) => r.country === "NL";

export const isRequest = (r: { build_year: number }) => r.build_year > LAST_BUILD_YEAR;

const required = (max = 100) => z.string().trim().min(1).max(max);
const optional = (max = 100) => z.string().trim().max(max).default("");
const phone = z.string().trim().regex(/^\+?[\d ()\/.-]{6,25}$/);

/** What the form sends. The names are the same as in schema.ts. */
export const registrationInput = z.object({
  submission_id: z.uuid(),
  lang: z.enum(registrations.lang.enumValues),
  agree: z.literal(true),

  salutation: z.enum([...registrations.salutation.enumValues, ""]).default("").transform((value) => value || null),
  first_name: required(),
  last_name: required(),
  address: required(200),
  postcode: required(20),
  city: required(),
  country: required(60),
  birthdate: z.iso
    .date()
    .refine((date) => date >= "1900-01-01" && date < new Date().toISOString().slice(0, 10)),
  phone,
  emergency_phone: phone,
  email: z.email().max(200),
  passengers: z.array(required()).max(MAX_PASSENGERS),

  vehicle_type: z.enum(registrations.vehicle_type.enumValues),
  brand: required(),
  model: required(),
  engine_cc: z.int().min(1).max(30000),
  power: required(20),
  build_year: z.int().min(1880).max(LAST_REQUEST_YEAR),
  plate: required(20),
  vehicle_info: optional(2000),
  participated_before: z.boolean(),
  pioneer_certificate: optional(),
  frame_number: required(),
  engine_number: required(),
  engine_type: optional(),
  engine_brand: optional(),

  pay_by: z.enum(registrations.pay_by.enumValues).optional(), // not for a request
  currency: z.enum(["EUR", "GBP"]).default("EUR"),
  medal: z.boolean(),
  remarks: optional(2000),
}).refine((r) => isRequest(r) || r.pay_by === "online" || (r.pay_by === "transfer" && !paysWithIdeal(r)), {
  path: ["pay_by"],
});

export type RegistrationInput = z.infer<typeof registrationInput>;

/** The prices in pounds, if they are set. Only Mollie takes pounds, so not for a transfer. */
export function poundPrices(config: Config) {
  const { MOLLIE_API_KEY, COST_PER_PARTICIPANT_GBP: participant, COST_PER_PASSENGER_GBP: passenger } = config;
  return MOLLIE_API_KEY && participant && passenger ? { participant, passenger } : undefined;
}

/** The price in pounds in pence, or undefined when this person cannot choose that. */
export function priceInPounds(config: Config, input: RegistrationInput) {
  const prices = poundPrices(config);
  if (!prices || input.pay_by !== "online" || isRequest(input) || input.country !== "UK") return undefined;
  return prices.participant + input.passengers.length * prices.passenger;
}

/** What someone pays online: euros, or pounds if they chose that. */
export function onlinePrice(r: Registration): { currency: "EUR" | "GBP"; cents: number } {
  return r.amount_gbp_pence === null
    ? { currency: "EUR", cents: r.amount_cents }
    : { currency: "GBP", cents: r.amount_gbp_pence };
}

/** Where someone can pay, or sees that it is done. It keeps working, whatever happens to earlier payments. */
export const payLink = (config: Config, token: string) => `${config.API_URL}/api/pay/${token}`;

/** What the organisers see about paying online. */
export const PAYMENT_STATUS = {
  open: "Nog niet betaald",
  pending: "In behandeling",
  paid: "Betaald",
  partly_returned: "Deels terugbetaald",
  returned: "Terugbetaald",
};

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

function price(config: Config, input: RegistrationInput) {
  return config.COST_PER_PARTICIPANT + input.passengers.length * config.COST_PER_PASSENGER;
}

/** Save a sign-up. Sending the same form again returns the registration that is already there. */
export async function register(db: Db, config: Config, input: RegistrationInput): Promise<Registration> {
  const { agree, currency, ...values } = input;
  const request = isRequest(input);
  const payBy = request ? null : input.pay_by;
  const payToken = randomUUID();

  return db.transaction(async (tx) => {
    // One at a time, so that numbers are unique and have no gaps
    await tx.execute(sql`select pg_advisory_xact_lock(1)`);

    const [existing] = await tx
      .select()
      .from(registrations)
      .where(eq(registrations.submission_id, input.submission_id));
    if (existing) return existing;

    const [last] = await tx
      .select({ number: max(registrations.number) })
      .from(registrations)
      .where(eq(registrations.edition, config.EDITION));

    const [registration] = await tx
      .insert(registrations)
      .values({
        ...values,
        passengers: input.passengers.join(", "),
        pay_by: payBy,
        to_judge: request,
        online_payment: payBy === "online" ? PAYMENT_STATUS.open : "",
        pay_token: payToken,
        pay_link: request && config.MOLLIE_API_KEY ? payLink(config, payToken) : "",
        edition: config.EDITION,
        number: (last.number ?? 0) + 1,
        amount_cents: price(config, input),
        amount_gbp_pence: currency === "GBP" ? priceInPounds(config, input) : null,
        // Give people time to pay first, so the email can say that it was received. Paying sends it at once.
        confirmation_next_try: config.MOLLIE_API_KEY && payBy === "online" ? minutesFromNow(10) : undefined,
      })
      .returning();
    await tx.insert(originals).values({ registration_id: registration.id, submitted: input });
    return registration;
  });
}
