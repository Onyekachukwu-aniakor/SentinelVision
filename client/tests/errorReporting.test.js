import { captureException, flush } from "@sentry/browser";
import { expect, it, vi } from "vitest";
import { start } from "../src/errorReporting.js";

it("reports an error without the secret in an emailed link", async () => {
  const sent = [];
  vi.stubGlobal("fetch", async (url, { body }) => {
    sent.push(typeof body === "string" ? body : new TextDecoder().decode(body));
    return new Response("{}");
  });
  window.history.replaceState(null, "", "/reset-password#secret-token");

  start("https://key@sentry.invalid/1");
  captureException(new Error("Broken page"));
  await flush(2000);

  const report = sent.join("\n");
  expect(report).toContain("Broken page");
  expect(report).toContain("/reset-password");
  expect(report).not.toContain("secret-token");
});
