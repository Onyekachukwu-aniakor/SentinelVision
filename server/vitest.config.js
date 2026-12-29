import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Placeholder so env.js validates. Tests never connect to it.
    env: { DATABASE_URL: "postgresql://test:test@localhost/test" },
  },
});
