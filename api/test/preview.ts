// Try the form without a server or email: node test/preview.ts [folder with the built site]
// Uses an empty database and stand-ins for Google and Mollie in memory, and prints emails instead of sending them.
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { serve } from "@hono/node-server";
import { sendEmails } from "../src/mailer.ts";
import { albumList } from "../src/albums.ts";
import { createApp } from "../src/app.ts";
import { background } from "../src/background.ts";
import { updateSheet, participantList } from "../src/participants.ts";
import { paymentService } from "../src/payments.ts";
import { fakeGoogle } from "./fake-google.ts";
import { fakeMollie } from "./fake-mollie.ts";
import { db, testConfig } from "./helpers.ts";

const site = process.argv[2] ?? join(import.meta.dirname, "../../_site");
const SITE_URL = "http://127.0.0.1:4100";
const API_URL = "http://localhost:4100"; // for a browser another site, like the real one
const config = testConfig({ SIGNUP_OPEN: process.env.SIGNUP_OPEN ?? "true", MOLLIE_API_KEY: "test_key", SITE_URL, API_URL, COST_PER_PARTICIPANT_GBP: "35", COST_PER_PASSENGER_GBP: "25" });

const { sheet } = fakeGoogle();
const fake = fakeMollie(`${SITE_URL}/fake-mollie`);
const jobs = [
  background("Emails", () =>
    sendEmails(db, config, async (mail) => console.log(`\nTo: ${mail.to}\n${mail.subject}\n\n${mail.text}\n`)),
  ),
  background("Sheet", () => updateSheet(db, sheet, config)),
];
const app = createApp({
  db,
  config,
  participants: participantList(db, sheet),
  albums: albumList(config.LYCHEE_URL),
  payments: paymentService(db, config, fake.mollie),
  onChange: () => jobs.forEach((run) => run()),
});
const types: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };

/** /fake-mollie/tr_1 asks what should happen; /fake-mollie/tr_1?paid does it and goes back. */
function fakeCheckout(request: Request) {
  const { pathname, search } = new URL(request.url);
  const id = pathname.split("/").at(-1)!;
  if (!search) {
    const links = ["paid", "canceled", "pending"].map((status) => `<p><a href="?${status}">${status}</a></p>`);
    return new Response(`<h1>Not really Mollie</h1>${links.join("")}`, { headers: { "Content-Type": "text/html" } });
  }
  fake.change(id, { status: search.slice(1) as "paid", method: "ideal", paidAt: new Date().toISOString() });
  return Response.redirect(fake.payments.get(id)!.asked.redirectUrl);
}

serve(
  {
    port: 4100,
    hostname: "127.0.0.1",
    async fetch(request: Request) {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith("/api/")) return app.fetch(request);
      if (pathname.startsWith("/fake-mollie/")) return fakeCheckout(request);
      const path = join(site, normalize(decodeURIComponent(pathname)));
      const file = extname(path) ? path : pathname.endsWith("/") ? join(path, "index.html") : `${path}.html`;
      const body = await readFile(file).catch(() => null);
      // Let the pages use the API here, never the live one
      const page = file.endsWith(".html") ? String(body).replace(/data-api="[^"]*"/, `data-api="${API_URL}/api"`) : body;
      return body
        ? new Response(page, { headers: { "Content-Type": types[extname(file)] ?? "application/octet-stream" } })
        : new Response("Not found", { status: 404 });
    },
  },
  () => console.log("http://127.0.0.1:4100/nl/inschrijven"),
);
