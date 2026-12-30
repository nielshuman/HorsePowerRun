import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { z } from "zod";
import type { Album } from "./albums.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import type { Participant } from "./participants.ts";
import type { PaymentService, PaymentStatus } from "./payments.ts";
import { isRequest, poundPrices, priceInPounds, register, registrationInput, registrationNumber } from "./registrations.ts";
import type { Registration } from "./schema.ts";
import type { Warn } from "./warnings.ts";

const HOUR = 60 * 60 * 1000;
/** Shows the pages that are not published yet, see _plugins/hidden_pages.rb. */
const PREVIEW_SITE = "https://hpr-preview.netlify.app";

interface Options {
  db: Db;
  config: Config;
  /** The public list, or undefined while it cannot be read. */
  participants?: () => Promise<Participant[] | undefined>;
  /** The photo albums, or undefined while they cannot be read. */
  albums?: () => Promise<Album[] | undefined>;
  /** Online payment, if it is set up. */
  payments?: PaymentService;
  /** Reports problems by email, if that is set up. */
  warn?: Warn;
  /** Called after a sign-up is saved or a payment changed; not waited for. */
  onChange: () => void;
}

export function createApp({ db, config, participants, albums, payments, warn, onChange }: Options) {
  const app = new Hono().basePath("/api");
  // The only websites that may use this API from the browser
  app.use(cors({ origin: [config.SITE_URL, PREVIEW_SITE], allowMethods: ["GET", "POST"], allowHeaders: ["Content-Type"], maxAge: 3600 }));

  // Every sign-up sends an email to an address someone typed, so limit abuse
  const perVisitor = rateLimit(10, HOUR);
  const everyone = rateLimit(200, HOUR);

  app.get("/health", async (c) => {
    await db.execute("select 1");
    // The address shows whether the limit below can tell visitors apart
    return c.json({ ok: true, your_address: visitor(c) });
  });

  app.get("/edition", (c) =>
    c.json(
      {
        open: config.SIGNUP_OPEN,
        event_date: config.EVENT_DATE,
        refund_before: config.REFUND_BEFORE,
        cost_per_participant: config.COST_PER_PARTICIPANT,
        cost_per_passenger: config.COST_PER_PASSENGER,
        pounds: poundPrices(config),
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

  /** For the photo page: browsers may not read this list from Lychee themselves. */
  app.get("/albums", async (c) => {
    const list = await albums?.();
    if (!list) return c.json({ error: "unavailable" }, 503);
    return c.json({ albums: list }, 200, { "Cache-Control": "no-store" });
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

    if (input.data.currency === "GBP" && !priceInPounds(config, input.data)) {
      return c.json({ error: "invalid", fields: ["currency"] }, 422);
    }

    if (!perVisitor(visitor(c))) return c.json({ error: "too_many" }, 429);
    if (!everyone("everyone")) {
      warn?.("Sign-ups are refused", "There were more than 200 in an hour");
      return c.json({ error: "too_many" }, 429);
    }

    const registration = await register(db, config, input.data);
    onChange();
    return c.json(
      {
        number: registrationNumber(registration),
        amount_cents: registration.amount_cents,
        request: isRequest(registration),
        pay_url: payments && registration.pay_by === "online" ? `${config.API_URL}/api/pay/${registration.pay_token}` : undefined,
      },
      201,
    );
  });

  // The links below are opened in the browser, so they always lead to a page

  const page = (registration: Registration, status: PaymentStatus | "error") => {
    const home = `${config.SITE_URL}/${registration.lang}`;
    return status === "paid" ? `${home}/bedankt` : `${home}/betaling?status=${status}&pay=${registration.pay_token}`;
  };
  const findByToken = async (token: string) =>
    z.uuid().safeParse(token).success ? await payments?.find(token) : undefined;

  /** The link in the email. It stays the same, whatever happens to earlier payments. */
  app.get("/pay/:token", async (c) => {
    c.header("Cache-Control", "no-store");
    const registration = await findByToken(c.req.param("token"));
    if (!payments || !registration) return c.redirect(config.SITE_URL);
    try {
      return c.redirect((await payments.checkout(registration)) ?? page(registration, await payments.status(registration)));
    } catch (error) {
      console.error(`Starting the payment of ${registrationNumber(registration)} failed:`, error);
      warn?.("Someone could not pay online", error);
      return c.redirect(page(registration, "error"));
    }
  });

  /** Mollie sends people here afterwards, also when they did not pay. */
  app.get("/paid/:token", async (c) => {
    c.header("Cache-Control", "no-store");
    const registration = await findByToken(c.req.param("token"));
    if (!payments || !registration) return c.redirect(config.SITE_URL);
    try {
      const status = await payments.status(registration);
      onChange();
      return c.redirect(page(registration, status));
    } catch (error) {
      console.error(`Checking the payment of ${registrationNumber(registration)} failed:`, error);
      warn?.("A payment could not be checked", error);
      return c.redirect(page(registration, "pending"));
    }
  });

  /** If this fails, the answer is an error and Mollie tries again later. */
  app.post("/mollie/webhook", bodyLimit({ maxSize: 1024 }), async (c) => {
    const { id } = await c.req.parseBody();
    if (typeof id === "string") await payments?.webhook(id);
    onChange();
    return c.text("ok");
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((error, c) => {
    console.error(`${c.req.method} ${c.req.path}:`, error);
    warn?.(`${c.req.method} ${c.req.path} failed`, error);
    return c.json({ error: "server" }, 500);
  });
  return app;
}

/** The address of the visitor. Our server (Traefik) adds it at the end; anything before it can be made up. */
function visitor(c: Context) {
  return c.req.header("x-forwarded-for")?.split(",").at(-1)!.trim() || "unknown";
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
