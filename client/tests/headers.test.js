import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const { headers } = JSON.parse(readFileSync("vercel.json", "utf8"));

it("stops other sites from showing any page in a frame", () => {
  const everyPage = headers.find((rule) => rule.source === "/(.*)").headers;

  expect(everyPage).toContainEqual({
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'",
  });
  expect(everyPage).toContainEqual({ key: "X-Frame-Options", value: "DENY" });
});
