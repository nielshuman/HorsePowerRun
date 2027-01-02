import { and, desc, eq, inArray, ne } from "drizzle-orm";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import type { Mollie, MolliePayment } from "./mollie.ts";
import { onlinePrice, PAYMENT_STATUS, paysWithIdeal } from "./registrations.ts";
import { payments, registrations, type Payment, type Registration } from "./schema.ts";
import type { Warn } from "./warnings.ts";

const LOCALES = { nl: "nl_NL", en: "en_GB", de: "de_DE", fr: "fr_FR" };

/** Not finished yet: Mollie may still say that it was paid. */
const UNFINISHED: Payment["status"][] = ["open", "pending", "authorized"];

const toCents = (amount?: { value: string }) => Math.round(Number(amount?.value ?? 0) * 100);

/** Where a registration stands, from all payments made for it. */
export function paymentState(registration: Registration, all: Payment[]) {
  const { cents: amount } = onlinePrice(registration);
  const paid = all.filter((payment) => payment.status === "paid");
  const returned = paid.reduce((sum, payment) => sum + payment.returned_cents, 0);
  const received = paid.reduce((sum, payment) => sum + payment.amount_cents, 0) - returned;
  if (received >= amount && paid.length > 0) return { status: "paid", received } as const;
  if (returned > 0) return { status: received > 0 ? "partly_returned" : "returned", received } as const;
  // Money is on its way, for example a bank transfer through Mollie
  if (all.some((payment) => payment.status === "pending" || payment.status === "authorized")) {
    return { status: "pending", received } as const;
  }
  return { status: "open", received } as const;
}

export type PaymentStatus = ReturnType<typeof paymentState>["status"];

export function paymentService(db: Db, config: Config, mollie: Mollie, warn?: Warn) {
  const find = async (token: string) =>
    (await db.select().from(registrations).where(eq(registrations.pay_token, token)))[0] as Registration | undefined;

  const paymentsOf = (registration: Registration, tx: Pick<Db, "select"> = db) =>
    tx.select().from(payments).where(eq(payments.registration_id, registration.id)).orderBy(desc(payments.id));

  /** Never trust what a browser or a webhook says about a payment: ask Mollie. */
  async function refresh(mollieId: string, outer: Pick<Db, "transaction"> = db): Promise<MolliePayment> {
    const payment = await mollie.get(mollieId);
    await outer.transaction(async (tx) => {
      // One at a time per person, or an older answer could decide what the organisers see
      const [registration] = await tx
        .select()
        .from(registrations)
        .where(
          inArray(
            registrations.id,
            tx.select({ id: payments.registration_id }).from(payments).where(eq(payments.mollie_id, mollieId)),
          ),
        )
        .for("update");
      if (!registration) return;

      const [updated] = await tx
        .update(payments)
        .set({
          status: payment.status,
          method: payment.method,
          paid_at: payment.paidAt ? new Date(payment.paidAt) : null,
          returned_cents: toCents(payment.amountRefunded) + toCents(payment.amountChargedBack),
        })
        .where(
          and(
            eq(payments.mollie_id, mollieId),
            // Paid is final, also after a refund. Another status is an older answer that came in later
            payment.status === "paid" ? undefined : ne(payments.status, "paid"),
          ),
        )
        .returning();
      if (!updated) return;

      const { status } = paymentState(registration, await paymentsOf(registration, tx));
      // The confirmation email was waiting for this
      const emailNow =
        ["paid", "pending", "authorized"].includes(payment.status) &&
        !registration.confirmation_sent_at &&
        registration.confirmation_attempts === 0;
      await tx
        .update(registrations)
        .set({
          online_payment: status === "open" && registration.pay_by !== "online" ? "" : PAYMENT_STATUS[status],
          ...(emailNow && { confirmation_next_try: new Date() }),
        })
        .where(eq(registrations.id, registration.id));
    });
    return payment;
  }

  /** The address where this person can pay now, or undefined when there is nothing (more) to pay. */
  function checkout(registration: Registration): Promise<string | undefined> {
    return db.transaction(async (tx) => {
      // Someone who clicks twice gets the same payment, not two
      await tx.select().from(registrations).where(eq(registrations.id, registration.id)).for("update");

      const [latest] = await paymentsOf(registration, tx);
      if (latest?.status === "open") {
        const payment = await refresh(latest.mollie_id, tx);
        if (payment.status === "open" && payment._links.checkout) return payment._links.checkout.href;
      }
      const { status } = paymentState(registration, await paymentsOf(registration, tx));
      if (status !== "open") return undefined;

      const number = registration.reference;
      const { currency, cents } = onlinePrice(registration);
      const payment = await mollie.create({
        amount: { currency, value: (cents / 100).toFixed(2) },
        description: `HorsePowerRun ${number} ${registration.first_name} ${registration.last_name}`,
        redirectUrl: `${config.API_URL}/api/paid/${registration.pay_token}`,
        webhookUrl: `${config.API_URL}/api/mollie/webhook`,
        locale: LOCALES[registration.lang],
        method: paysWithIdeal(registration) ? "ideal" : undefined,
        metadata: { registration: number },
      });
      await tx.insert(payments).values({
        registration_id: registration.id,
        mollie_id: payment.id,
        amount_cents: cents,
        status: payment.status,
      });
      return payment._links.checkout?.href;
    });
  }

  /** Where this person stands now, asking Mollie if a payment was not finished yet. */
  async function status(registration: Registration): Promise<PaymentStatus> {
    const [latest] = await paymentsOf(registration);
    if (latest && UNFINISHED.includes(latest.status)) await refresh(latest.mollie_id);
    return paymentState(registration, await paymentsOf(registration)).status;
  }

  /** Mollie says that something changed. It only tells which payment. */
  async function webhook(mollieId: string) {
    const [known] = await db.select().from(payments).where(eq(payments.mollie_id, mollieId));
    if (known) {
      await refresh(mollieId);
      return;
    }
    // Anyone can call this, so only warn about a payment that Mollie knows
    const payment = /^tr_\w+$/.test(mollieId) ? await mollie.find(mollieId) : undefined;
    if (payment?.status === "paid") {
      const number = payment.metadata?.registration ?? "unknown";
      warn?.("A payment is not in the database", `Mollie received ${mollieId}, for registration ${number}`);
    }
  }

  /** Ask Mollie about every payment that is not finished, in case its webhook did not get here. */
  async function recheck() {
    const unfinished = await db.select().from(payments).where(inArray(payments.status, UNFINISHED));
    let failure: unknown;
    for (const { mollie_id } of unfinished) {
      // One that fails must not keep the others from being checked
      await refresh(mollie_id).catch((error) => (failure = error));
    }
    if (failure) throw failure;
  }

  return { find, checkout, status, webhook, recheck };
}

export type PaymentService = ReturnType<typeof paymentService>;
