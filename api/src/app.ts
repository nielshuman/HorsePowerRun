import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import type { Participant } from "./participants.ts";
import { register, registrationInput, registrationNumber } from "./registrations.ts";

const HOUR = 60 * 60 * 1000;

interface Options {
  db: Db;
  config: Config;
  /** The public list, or undefined while it cannot be read. */
  participants?: () => Promise<Participant[] | undefined>;
  /** Called after a sign-up is saved; not waited for. */
  onRegistered: () => void;
}

export function createApp({ db, config, participants, onRegistered }: Options) {
  const app = new Hono().basePath("/api");
  // Every sign-up sends an email to an address someone typed, so limit abuse
  const perVisitor = rateLimit(10, HOUR);
  const everyone = rateLimit(200, HOUR);

  app.get("/health", async (c) => {
    await db.execute("select 1");
    return c.json({ ok: true });
  });

  app.get("/edition", (c) =>
    c.json(
      {
        open: config.SIGNUP_OPEN,
        event_date: config.EVENT_DATE,
        cost_per_participant: config.COST_PER_PARTICIPANT,
        cost_per_passenger: config.COST_PER_PASSENGER,
      },
      200,
      { "Cache-Control": "no-store" },
    ),
  );

  app.get("/participants", async (c) => {
    const list = await participants?.();
    if (!list) return c.json({ error: "unavailable" }, 503);
    return c.json({ participants: list }, 200, { "Cache-Control": "no-store" });
  });

  app.post("/registrations", bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: "invalid" }, 413) }), async (c) => {
    if (!config.SIGNUP_OPEN) return c.json({ error: "closed" }, 403);

    // Asking for JSON keeps other websites from posting this form
    if (!c.req.header("content-type")?.startsWith("application/json")) return c.json({ error: "invalid" }, 415);
    const body = await c.req.json().catch(() => null);

    const input = registrationInput.safeParse(body);
    if (!input.success) {
      const fields = [...new Set(input.error.issues.map((issue) => issue.path.join(".")))];
      return c.json({ error: "invalid", fields }, 422);
    }

    // Netlify passes on the address of the visitor
    const visitor = c.req.header("x-nf-client-connection-ip") ?? c.req.header("x-forwarded-for") ?? "unknown";
    if (!perVisitor(visitor) || !everyone("everyone")) return c.json({ error: "too_many" }, 429);

    const registration = await register(db, config, input.data);
    onRegistered();
    return c.json({ number: registrationNumber(registration), amount_cents: registration.amount_cents }, 201);
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((error, c) => {
    console.error(`${c.req.method} ${c.req.path}:`, error);
    return c.json({ error: "server" }, 500);
  });
  return app;
}

function rateLimit(max: number, period: number) {
  const counts = new Map<string, number>();
  setInterval(() => counts.clear(), period).unref();
  return (key: string) => {
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count <= max;
  };
}
