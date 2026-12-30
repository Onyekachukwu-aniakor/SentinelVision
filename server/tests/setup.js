import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { vi } from "vitest";

// Tests use an in-memory Postgres with the real migrations. The other services are faked.
vi.mock("../config/db.js", async () => {
  const db = drizzle(new PGlite(), { casing: "snake_case" });
  await migrate(db, { migrationsFolder: "./migrations" });
  return { db };
});
vi.mock("../config/rateLimit.js", () => {
  const names = [
    "register",
    "loginIp",
    "loginEmail",
    "forgotPassword",
    "accountEmails",
    "incidents",
    "uploads",
    "recordings",
    "emails",
    "assistant",
    "assistantTotal",
  ];
  const limit = () => ({ limit: vi.fn().mockResolvedValue({ success: true }) });
  return { limits: Object.fromEntries(names.map((name) => [name, limit()])) };
});
vi.mock("../config/claude.js", () => ({ claude: { beta: { messages: { create: vi.fn() } } } }));
vi.mock("../config/email.js", () => ({ sendEmail: vi.fn(async () => {}) }));
vi.mock("../config/cloudinary.js", async (importActual) => ({
  ...(await importActual()),
  deleteImages: vi.fn(),
  deleteVideos: vi.fn(),
  deleteUserFiles: vi.fn(),
  findRecording: vi.fn(),
  findFilesOlderThan: vi.fn().mockResolvedValue([]),
}));
