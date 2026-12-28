import { mollie, type MolliePayment, type NewPayment } from "../src/mollie.ts";

/** Stands in for Mollie: replaces fetch and keeps the payments in memory. */
export function fakeMollie(checkoutPage = "https://mollie.example/checkout") {
  const payments = new Map<string, MolliePayment & { asked: NewPayment }>();
  const fake = {
    mollie: mollie("test_key"),
    down: false,
    payments,
    /** What happens at Mollie: someone pays, cancels, gets money back... */
    change(id: string, changes: Partial<MolliePayment>) {
      Object.assign(payments.get(id)!, changes);
    },
  };

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (!url.startsWith("https://api.mollie.com/v2/payments")) return realFetch(input, init);
    if (fake.down) return new Response("down", { status: 503 });
    if ((init!.headers as any).Authorization !== "Bearer test_key") return new Response("bad key", { status: 401 });
    if (init!.method === "POST") {
      const id = `tr_${payments.size + 1}`;
      const checkout = { href: `${checkoutPage}/${id}` };
      payments.set(id, { id, status: "open", method: null, _links: { checkout }, asked: JSON.parse(String(init!.body)) });
      return Response.json(payments.get(id), { status: 201 });
    }
    const payment = payments.get(url.split("/").at(-1)!);
    return payment ? Response.json(payment) : new Response("not found", { status: 404 });
  };
  return fake;
}
