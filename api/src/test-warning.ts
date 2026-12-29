// Sends a warning to see if it arrives: npm run test-warning, in the terminal of the running API
import { loadConfig } from "./config.ts";
import { smtp } from "./mailer.ts";
import { warnings } from "./warnings.ts";

const config = loadConfig(process.env);
if (!config.WARN_EMAIL) throw new Error("WARN_EMAIL is not set");
warnings(smtp(config), config.WARN_EMAIL)("Test, nothing is wrong", "You asked for this test.");
