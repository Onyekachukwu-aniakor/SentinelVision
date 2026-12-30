import Anthropic from "@anthropic-ai/sdk";
import { env } from "./env.js";

// Null without a key. The assistant is then switched off, and the rest of the app still works.
export const claude = env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 })
  : null;
