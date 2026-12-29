import { afterEach, expect, it, vi } from "vitest";

// The real function, not the fake from setup.js.
const { sendEmail } = await vi.importActual("../config/email.js");
const email = { to: "ada@example.com", subject: "Hello", text: "Hi" };

afterEach(() => vi.unstubAllGlobals());

function fakeResend(response) {
  const fetch = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetch);
  return () => fetch.mock.calls.map(([, { headers }]) => headers["Idempotency-Key"]);
}

it("sends separate emails under different keys, and a repeated one under its own key", async () => {
  const keys = fakeResend(Response.json({}));
  await sendEmail(email);
  await sendEmail(email);
  await sendEmail({ ...email, idempotencyKey: "incident-1" });

  const [first, second, third] = keys();
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  expect(second).not.toBe(first);
  expect(third).toBe("incident-1");
});

it("fails when Resend refuses the email", async () => {
  fakeResend(new Response("no such domain", { status: 403 }));
  await expect(sendEmail(email)).rejects.toThrow("Resend answered 403: no such domain");
});
