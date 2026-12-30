import "dotenv/config";
import { z } from "zod";

// Add each variable here in the phase that first uses it.
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  JWT_SECRET: z.string().min(32),
  CLOUDINARY_CLOUD_NAME: z.string().min(1),
  CLOUDINARY_API_KEY: z.string().min(1),
  CLOUDINARY_API_SECRET: z.string().min(1),
  UPSTASH_REDIS_REST_URL: z.url({ protocol: /^https$/ }),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),
  // Resend's shared sender only delivers to the Resend account's own address.
  EMAIL_FROM: z.string().min(1).default("SentinelVision <onboarding@resend.dev>"),
  CRON_SECRET: z.string().min(16),
  // Where the links in emails point. Never taken from the request, which could be forged.
  APP_URL: z.url({ protocol: /^https?$/ }).default(
    process.env.NODE_ENV === "production"
      ? "https://sentinelvision-client.vercel.app"
      : "http://localhost:5173",
  ),
  // Optional: without it, the assistant is switched off.
  ANTHROPIC_API_KEY: z.string().optional(),
  // Optional: without it, errors are only logged.
  SENTRY_DSN: z.url().or(z.literal("")).optional(),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
}

export const env = result.data;
