import { randomUUID } from "node:crypto";
import { env } from "./env.js";

// Plain text on purpose: camera and zone names come from users and would need escaping in HTML.
// Resend sends one email per `idempotencyKey`, so give one when the same email may be tried twice.
export async function sendEmail({ to, subject, text, idempotencyKey = randomUUID() }) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, to, subject, text }),
    // The incident request waits for this, so a slow email service must not hold it up.
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
  }
}
