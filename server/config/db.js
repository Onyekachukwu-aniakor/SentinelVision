import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "../models/schema.js";
import { env } from "./env.js";

export const db = drizzle(neon(env.DATABASE_URL), { schema, casing: "snake_case" });
