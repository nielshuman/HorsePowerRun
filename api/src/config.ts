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
  PAY_BEFORE: z.iso.date(),
  COST_PER_PARTICIPANT: amount,
  COST_PER_PASSENGER: amount,

  PAYMENT_IBAN: z.string().min(1),
  PAYMENT_NAME: z.string().min(1),

  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().default(465),
  SMTP_USER: z.string().min(1),
  SMTP_PASSWORD: z.string().min(1),
  MAIL_FROM: z.string().min(1),
  MAIL_BCC: z.string().optional(),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: Record<string, string | undefined>): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(`Environment variables are not right:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
