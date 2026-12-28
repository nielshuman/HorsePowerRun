import { and, asc, eq, isNull, lt, lte, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { confirmationEmail } from "./email.ts";
import { registrationNumber } from "./registrations.ts";
import { registrations } from "./schema.ts";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}
export type SendMail = (mail: Mail) => Promise<unknown>;

const MAX_ATTEMPTS = 10;

export function smtp(config: Config): SendMail {
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    requireTLS: true,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD },
    connectionTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return (mail) => transport.sendMail({ ...mail, from: config.MAIL_FROM, bcc: config.MAIL_BCC || undefined });
}

/**
 * Send every confirmation that is due. The database is the queue: a failed email
 * is tried again after 5, 10, 20... minutes, also when the API was restarted.
 */
export async function sendConfirmations(db: Db, config: Config, sendMail: SendMail) {
  while (await sendNext(db, config, sendMail));
}

function sendNext(db: Db, config: Config, sendMail: SendMail): Promise<boolean> {
  return db.transaction(async (tx) => {
    // The lock keeps a second container from sending the same email
    const [registration] = await tx
      .select()
      .from(registrations)
      .where(
        and(
          isNull(registrations.confirmation_sent_at),
          lt(registrations.confirmation_attempts, MAX_ATTEMPTS),
          lte(registrations.confirmation_next_try, sql`now()`),
        ),
      )
      .orderBy(asc(registrations.id))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!registration) return false;

    const update = (values: Partial<typeof registrations.$inferInsert>) =>
      tx.update(registrations).set(values).where(eq(registrations.id, registration.id));

    try {
      await sendMail({ to: registration.email, ...confirmationEmail(registration, config) });
      await update({ confirmation_sent_at: new Date() });
    } catch (error) {
      const attempts = registration.confirmation_attempts + 1;
      console.error(
        `Confirmation for ${registrationNumber(registration)} failed (attempt ${attempts} of ${MAX_ATTEMPTS}):`,
        error instanceof Error ? error.message : error,
      );
      const minutes = 5 * 2 ** (attempts - 1);
      await update({
        confirmation_attempts: attempts,
        confirmation_next_try: new Date(Date.now() + minutes * 60_000),
      });
    }
    return true;
  });
}
