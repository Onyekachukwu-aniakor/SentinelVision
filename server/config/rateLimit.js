import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { env } from "./env.js";

const redis = new Redis({
  url: env.UPSTASH_REDIS_REST_URL,
  token: env.UPSTASH_REDIS_REST_TOKEN,
  retry: { retries: 1 },
});

const limit = (name, requests, period) =>
  new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(requests, period),
    prefix: `sentinelvision:${name}`,
    // Requests are let through if Redis has not answered by then.
    timeout: 2000,
  });

export const limits = {
  register: limit("register", 20, "1 h"),
  loginIp: limit("login-ip", 100, "15 m"),
  loginEmail: limit("login-email", 10, "15 m"),
  forgotPassword: limit("forgot-password", 20, "1 h"),
  // Confirmation and reset emails to one address, whoever asks for them.
  accountEmails: limit("account-emails", 5, "1 h"),
  incidents: limit("incidents", 60, "1 m"),
  uploads: limit("uploads", 60, "1 m"),
  recordings: limit("recordings", 20, "1 h"),
  emails: limit("emails", 20, "1 h"),
  // Each question costs money, so there is also one limit for all users together.
  assistant: limit("assistant", 20, "1 h"),
  assistantTotal: limit("assistant-total", 200, "1 d"),
};
