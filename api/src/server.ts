import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { background } from "./background.ts";
import { loadConfig } from "./config.ts";
import { connect } from "./db.ts";
import { googleSheet } from "./google.ts";
import { sendConfirmations, smtp } from "./mailer.ts";
import { mollie } from "./mollie.ts";
import { participantList, updateSheet } from "./participants.ts";
import { paymentService } from "./payments.ts";

const config = loadConfig(process.env);
const db = await connect(config.DATABASE_URL);

const sendMail = smtp(config);
const jobs = [background("Sending confirmations", () => sendConfirmations(db, config, sendMail))];

let participants;
if (config.GOOGLE_SHEET_ID && config.GOOGLE_SERVICE_ACCOUNT) {
  const sheet = googleSheet(config.GOOGLE_SHEET_ID, config.GOOGLE_SERVICE_ACCOUNT);
  jobs.push(background("Updating the Google Sheet", () => updateSheet(db, sheet)));
  participants = participantList(sheet);
} else {
  console.log("No Google Sheet: GOOGLE_SHEET_ID and GOOGLE_SERVICE_ACCOUNT are not both set");
}

const payments = config.MOLLIE_API_KEY ? paymentService(db, config, mollie(config.MOLLIE_API_KEY)) : undefined;
console.log(`Online payment: ${config.MOLLIE_API_KEY?.split("_")[0] ?? "off, MOLLIE_API_KEY is not set"}`);

const app = createApp({ db, config, participants, payments, onChange: () => jobs.forEach((run) => run()) });
const server = serve({ fetch: app.fetch, port: config.PORT }, ({ port }) => console.log(`Listening on port ${port}`));

// Dokploy stops the old container on every deploy: finish running requests first
process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 8_000).unref();
});
