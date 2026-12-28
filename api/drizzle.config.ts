import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./migrations",
  // Only for npm run studio
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
