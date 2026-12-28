// Try the form without a server or email: node test/preview.ts [folder with the built site]
// Uses an empty database and a stand-in for Google in memory, and prints emails instead of sending them.
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { serve } from "@hono/node-server";
import { sendConfirmations } from "../src/mailer.ts";
import { createApp } from "../src/app.ts";
import { background } from "../src/background.ts";
import { addToSheet, participantList } from "../src/participants.ts";
import { fakeGoogle } from "./fake-google.ts";
import { db, testConfig } from "./helpers.ts";

const site = process.argv[2] ?? join(import.meta.dirname, "../../_site");
const config = testConfig({ SIGNUP_OPEN: process.env.SIGNUP_OPEN ?? "true" });

const { sheet } = fakeGoogle();
const jobs = [
  background("Emails", () =>
    sendConfirmations(db, config, async (mail) => console.log(`\nTo: ${mail.to}\n${mail.subject}\n\n${mail.text}\n`)),
  ),
  background("Sheet", () => addToSheet(db, sheet)),
];
const app = createApp({
  db,
  config,
  participants: participantList(sheet),
  onRegistered: () => jobs.forEach((run) => run()),
});
const types: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };

serve(
  {
    port: 4100,
    hostname: "127.0.0.1",
    async fetch(request: Request) {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith("/api/")) return app.fetch(request);
      const path = join(site, normalize(decodeURIComponent(pathname)));
      const file = extname(path) ? path : pathname.endsWith("/") ? join(path, "index.html") : `${path}.html`;
      const body = await readFile(file).catch(() => null);
      return body
        ? new Response(body, { headers: { "Content-Type": types[extname(file)] ?? "application/octet-stream" } })
        : new Response("Not found", { status: 404 });
    },
  },
  () => console.log("http://127.0.0.1:4100/nl/inschrijven"),
);
