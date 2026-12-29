import { sql } from "drizzle-orm";
import { db } from "../config/db.js";

export async function getHealth(req, res) {
  try {
    await db.execute(sql`select 1`);
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error("Health check could not reach the database:", error);
    res.status(503).json({ status: "degraded", database: "unavailable" });
  }
}
