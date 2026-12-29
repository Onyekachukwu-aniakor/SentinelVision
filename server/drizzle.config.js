import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// DATABASE_URL is read directly, not through env.js, because
// `drizzle-kit generate` has to work without a database.
export default defineConfig({
  dialect: "postgresql",
  schema: "./models/schema.js",
  out: "./migrations",
  casing: "snake_case",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
