import { z } from "zod";

const amount = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, "use an amount like 37.50")
  .transform((value) => Math.round(Number(value) * 100));

const schema = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),

  SIGNUP_OPEN: z.enum(["true", "false"]).transform((value) => value === "true"),
  EVENT_DATE: z.iso.date(),
  REFUND_BEFORE: z.iso.date().optional(), // who cancels before this day gets everything back
  COST_PER_PARTICIPANT: amount,
  COST_PER_PASSENGER: amount,
  // With both of these, people from the United Kingdom can choose to pay online in pounds
  COST_PER_PARTICIPANT_GBP: amount.optional(),
  COST_PER_PASSENGER_GBP: amount.optional(),

  SITE_URL: z.url().default("https://horsepowerrun.nl"),
  API_URL: z.url().default("https://api.horsepowerrun.nl"), // where this API is
  LYCHEE_URL: z.url().default("https://photos.horsepowerrun.nl"), // where the photos are
  // Without a key, everyone gets the bank details
  MOLLIE_API_KEY: z.string().regex(/^(test|live)_\w+$/, "a Mollie key starts with test_ or live_").optional(),
  PAYMENT_IBAN: z.string().min(1),
  PAYMENT_NAME: z.string().min(1),

  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().default(465),
  SMTP_USER: z.string().min(1),
  SMTP_PASSWORD: z.string().min(1),
  MAIL_FROM: z.string().min(1),
  MAIL_BCC: z.string().optional(),
  WARN_EMAIL: z.email().optional(), // who hears about problems

  // With this, Mathesar can connect as the database user organiser
  ORGANISER_PASSWORD: z.string().min(16).optional(),
}).transform((config) => ({
  ...config,
  EDITION: Number(config.EVENT_DATE.slice(0, 4)),
  REFUND_BEFORE: config.REFUND_BEFORE ?? `${config.EVENT_DATE.slice(0, 4)}-04-01`,
}));

export type Config = z.infer<typeof schema>;

export function loadConfig(env: Record<string, string | undefined>): Config {
  // Left empty means not set
  const result = schema.safeParse(Object.fromEntries(Object.entries(env).filter(([, value]) => value !== "")));
  if (!result.success) {
    throw new Error(`Environment variables are not right:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
