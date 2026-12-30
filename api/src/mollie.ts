/** The part of a Mollie payment that we use. https://docs.mollie.com/reference/get-payment */
export interface MolliePayment {
  id: string;
  status: "open" | "pending" | "authorized" | "paid" | "canceled" | "expired" | "failed";
  method: string | null;
  paidAt?: string;
  amountRefunded?: { value: string };
  amountChargedBack?: { value: string };
  metadata?: { registration?: string } | null;
  _links: { checkout?: { href: string } };
}

export interface NewPayment {
  amount: { currency: "EUR" | "GBP"; value: string };
  description: string;
  redirectUrl: string;
  webhookUrl: string;
  locale: string;
  /** Goes straight to this way of paying. Without it, people choose at Mollie. */
  method?: "ideal";
  metadata: Record<string, string>;
}

export function mollie(apiKey: string) {
  async function send(path: string, body?: NewPayment) {
    return fetch(`https://api.mollie.com/v2/payments${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(8_000), // Mollie waits 15 seconds for the answer to its webhook
    });
  }

  async function read(response: Response): Promise<MolliePayment> {
    const text = await response.text();
    if (!response.ok) throw new Error(`Mollie answered ${response.status}: ${text.slice(0, 500)}`);
    return JSON.parse(text);
  }

  return {
    create: async (payment: NewPayment) => read(await send("", payment)),
    get: async (id: string) => read(await send(`/${encodeURIComponent(id)}`)),
    /** The same, but undefined when Mollie does not know this payment. */
    async find(id: string) {
      const response = await send(`/${encodeURIComponent(id)}`);
      return response.status === 404 ? undefined : read(response);
    },
  };
}

export type Mollie = ReturnType<typeof mollie>;
