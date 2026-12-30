import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { mergeConfig } from "vitest/config";
import config from "./vitest.config.js";

// Scores the assistant's answers. Uses the real key from .env, so each run costs money, but the
// alerts are made up and in memory. Never part of `npm test`.
const { ANTHROPIC_API_KEY } = parse(readFileSync(".env"));
if (!ANTHROPIC_API_KEY) throw new Error("Put ANTHROPIC_API_KEY in server/.env first.");

export default mergeConfig(config, {
  test: {
    include: ["tests/assistant.evaluate.js"],
    testTimeout: 600_000,
    env: { ANTHROPIC_API_KEY },
    // Always print the answers: Vitest hides them when an AI agent runs it.
    reporters: ["default"],
    silent: false,
  },
});
