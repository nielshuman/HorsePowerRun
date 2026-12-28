import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { connect } from "./db.ts";
import { sendConfirmations, smtp } from "./mailer.ts";

const config = loadConfig(process.env);
const db = await connect(config.DATABASE_URL);

const sendMail = smtp(config);
const sendDue = () => {
  sendConfirmations(db, config, sendMail).catch((error) => console.error("Sending confirmations failed:", error));
};
sendDue();
setInterval(sendDue, 60_000);

const app = createApp({ db, config, onRegistered: sendDue });
const server = serve({ fetch: app.fetch, port: config.PORT }, ({ port }) => console.log(`Listening on port ${port}`));

// Dokploy stops the old container on every deploy: finish running requests first
process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 8_000).unref();
});
