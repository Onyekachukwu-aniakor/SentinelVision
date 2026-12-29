import { createServer } from "node:http";
import { DrizzleQueryError } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

// Put together here, because Sentry also sends the lines of code around an error.
const SECRET = ["ada", "example.com"].join("@");
const PASSWORD = ["correct", "horse"].join(" ");
const IP_FIELD = ["ip", "address"].join("_");

let sentry;
let report;
let log;

// Stands in for Sentry, and keeps what it receives.
beforeAll(async () => {
  sentry = createServer((req, res) => {
    req.setEncoding("utf8").on("data", (part) => (report += part));
    req.on("end", () => res.end("{}"));
  });
  await new Promise((resolve) => sentry.listen(0, "127.0.0.1", resolve));
  vi.resetModules();
  vi.stubEnv("SENTRY_DSN", `http://key@127.0.0.1:${sentry.address().port}/1`);
});
afterAll(() => sentry.close());
beforeEach(() => {
  report = "";
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});

it("reports the cause of a failed query without the values in it", async () => {
  const { reportError } = await import("../config/sentry.js");
  await reportError(new DrizzleQueryError("insert", [SECRET], new Error("connection lost")));

  expect(report).toContain("connection lost");
  expect(report).not.toContain(SECRET);
  expect(String(log.mock.lastCall[0])).not.toContain(SECRET);
});

it("reports an error during a request without the password or email in it", async () => {
  const { sendEmail } = await import("../config/email.js");
  const { default: app } = await import("../index.js");
  sendEmail.mockRejectedValueOnce(new Error("Resend is down"));
  await request(app)
    .post("/api/auth/register")
    .set("Cookie", `token=${PASSWORD}`)
    .send({ name: "Ada", email: SECRET, password: PASSWORD })
    .expect(201);

  expect(report).toContain("Resend is down");
  expect(report).not.toContain(IP_FIELD);
  expect(report).not.toContain(SECRET);
  expect(report).not.toContain(PASSWORD);
}, 30_000);
