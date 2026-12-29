import { flush } from "@sentry/browser";
import { expect, it, vi } from "vitest";
import { report, start } from "../src/errorReporting.js";

it("reports an error without the secret in an emailed link", async () => {
  const sent = [];
  vi.stubGlobal("fetch", async (url, { body }) => {
    sent.push(typeof body === "string" ? body : new TextDecoder().decode(body));
    return new Response("{}");
  });
  window.history.replaceState(null, "", "/reset-password#secret-token");

  start("https://key@sentry.invalid/1");
  report(new Error("Broken page"), { level: "warning", tags: { vision: "detect" } });
  await flush(2000);

  const sentText = sent.join("\n");
  expect(sentText).toContain("Broken page");
  expect(sentText).toContain('"level":"warning"');
  expect(sentText).toContain('"vision":"detect"');
  expect(sentText).toContain("/reset-password");
  expect(sentText).not.toContain("secret-token");
});
