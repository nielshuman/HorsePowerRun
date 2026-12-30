import { serve } from "@hono/node-server";
import { albumList } from "./albums.ts";
import { createApp } from "./app.ts";
import { background } from "./background.ts";
import { loadConfig } from "./config.ts";
import { connect } from "./db.ts";
import { googleSheet } from "./google.ts";
import { sendEmails, smtp } from "./mailer.ts";
import { mollie } from "./mollie.ts";
import { participantList, updateSheet } from "./participants.ts";
import { paymentService } from "./payments.ts";
import { warnings } from "./warnings.ts";

const config = loadConfig(process.env);
const db = await connect(config.DATABASE_URL);

const sendMail = smtp(config);
const warn = config.WARN_EMAIL ? warnings(sendMail, config.WARN_EMAIL) : undefined;
console.log(`Warnings by email: ${warn ? "on" : "off, WARN_EMAIL is not set"}`);

const jobs = [
  background(
    "Sending emails",
    () => sendEmails(db, config, sendMail, warn),
    (error) => warn?.("Emails keep failing", error),
  ),
];

let participants;
if (config.GOOGLE_SHEET_ID && config.GOOGLE_SERVICE_ACCOUNT) {
  const sheet = googleSheet(config.GOOGLE_SHEET_ID, config.GOOGLE_SERVICE_ACCOUNT);
  jobs.push(
    background(
      "Updating the Google Sheet",
      () => updateSheet(db, sheet, config),
      (error) => warn?.("The Google Sheet cannot be updated", error),
    ),
  );
  participants = participantList(db, sheet);
} else {
  console.log("No Google Sheet: GOOGLE_SHEET_ID and GOOGLE_SERVICE_ACCOUNT are not both set");
}

const payments = config.MOLLIE_API_KEY ? paymentService(db, config, mollie(config.MOLLIE_API_KEY), warn) : undefined;
if (payments) {
  // What this finds goes to the sheet and into an email by the jobs above, within a minute
  background(
    "Checking unfinished payments",
    payments.recheck,
    (error) => warn?.("Unfinished payments cannot be checked", error),
    10 * 60_000,
  );
}
console.log(`Online payment: ${config.MOLLIE_API_KEY?.split("_")[0] ?? "off, MOLLIE_API_KEY is not set"}`);

const app = createApp({
  db,
  config,
  participants,
  albums: albumList(config.LYCHEE_URL),
  payments,
  warn,
  onChange: () => jobs.forEach((run) => run()),
});
const server = serve({ fetch: app.fetch, port: config.PORT }, ({ port }) => console.log(`Listening on port ${port}`));

// Dokploy stops the old container on every deploy: finish running requests first
process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 8_000).unref();
});
