import { and, asc, eq, exists, isNull, lt, lte, or, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { confirmationEmail, paidEmail } from "./email.ts";
import { paymentState } from "./payments.ts";
import { payments, registrations } from "./schema.ts";
import type { Warn } from "./warnings.ts";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  bcc?: string;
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
  return (mail) => transport.sendMail({ from: config.MAIL_FROM, bcc: config.MAIL_BCC, ...mail });
}

/**
 * Send every email that is due, except to who cancelled: the confirmation, and later "payment received" if the confirmation
 * did not say that yet. The database is the queue: a failed email is tried again after 5, 10, 20...
 * minutes, also when the API was restarted.
 */
export async function sendEmails(db: Db, config: Config, sendMail: SendMail, warn?: Warn) {
  while (await sendNext(db, config, sendMail, warn));
}

function sendNext(db: Db, config: Config, sendMail: SendMail, warn?: Warn): Promise<boolean> {
  return db.transaction(async (tx) => {
    const paidInFull = tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.registration_id, registrations.id),
          eq(payments.status, "paid"),
          eq(payments.returned_cents, 0),
        ),
      );
    // The lock keeps a second container from sending the same email
    const [registration] = await tx
      .select()
      .from(registrations)
      .where(
        and(
          eq(registrations.cancelled, false),
          or(
            isNull(registrations.confirmation_sent_at),
            and(isNull(registrations.paid_email_sent_at), exists(paidInFull)),
          ),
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
      const now = new Date();
      if (registration.confirmation_sent_at) {
        await sendMail({ to: registration.email, ...paidEmail(registration, config) });
        await update({ paid_email_sent_at: now });
      } else {
        const all = await tx.select().from(payments).where(eq(payments.registration_id, registration.id));
        const { status } = paymentState(registration, all);
        await sendMail({ to: registration.email, ...confirmationEmail(registration, config, status) });
        await update({
          confirmation_sent_at: now,
          paid_email_sent_at: status === "paid" ? now : null,
          confirmation_attempts: 0,
        });
      }
    } catch (error) {
      const attempts = registration.confirmation_attempts + 1;
      console.error(
        `Email for ${registration.reference} failed (attempt ${attempts} of ${MAX_ATTEMPTS}):`,
        error instanceof Error ? error.message : error,
      );
      if (attempts === 3) warn?.("Emails keep failing", error);
      const minutes = 5 * 2 ** (attempts - 1);
      await update({
        confirmation_attempts: attempts,
        confirmation_next_try: new Date(Date.now() + minutes * 60_000),
      });
    }
    return true;
  });
}
