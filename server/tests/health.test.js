import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../config/db.js";
import app from "../index.js";

afterEach(() => vi.restoreAllMocks());

describe("GET /api/health", () => {
  it("reports ok when the database answers", async () => {
    vi.spyOn(db, "execute").mockResolvedValue({ rows: [] });

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", database: "connected" });
  });

  it("returns 503 without leaking details when the database is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db, "execute").mockRejectedValue(new Error("secret host"));

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "degraded", database: "unavailable" });
  });
});

describe("error handling", () => {
  it("returns JSON 404 for unknown routes", async () => {
    const res = await request(app).get("/api/nope");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Not found" });
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{bad");

    expect(res.status).toBe(400);
  });
});
