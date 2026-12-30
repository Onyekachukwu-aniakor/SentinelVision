import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: "./tests/setup.js",
    // Password hashing is slow on purpose, and slower still on a busy computer.
    testTimeout: 30_000,
    // Placeholders so env.js validates. They also replace the real keys from .env, so tests
    // can never reach the real services.
    env: {
      NODE_ENV: "test",
      APP_URL: "http://localhost:5173",
      SENTRY_DSN: "",
      DATABASE_URL: "postgresql://test:test@localhost/test",
      JWT_SECRET: "test-secret-test-secret-test-secret",
      CRON_SECRET: "test-cron-secret",
      CLOUDINARY_CLOUD_NAME: "test-cloud",
      CLOUDINARY_API_KEY: "test-key",
      CLOUDINARY_API_SECRET: "test-secret",
      UPSTASH_REDIS_REST_URL: "https://redis.invalid",
      UPSTASH_REDIS_REST_TOKEN: "test-token",
      RESEND_API_KEY: "test-key",
      ANTHROPIC_API_KEY: "test-key",
    },
  },
});
