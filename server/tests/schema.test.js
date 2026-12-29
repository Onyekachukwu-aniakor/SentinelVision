import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cameras, incidents, users, zones } from "../models/schema.js";

// Runs the real migrations against an in-memory Postgres.
let client;
let db;
let user;
let camera;

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { casing: "snake_case" });
  await migrate(db, { migrationsFolder: "./migrations" });

  [user] = await db
    .insert(users)
    .values({ name: "Ada", email: "ada@example.com", passwordHash: "x" })
    .returning();
  [camera] = await db.insert(cameras).values({ userId: user.id, name: "Door" }).returning();
}, 60_000);

afterAll(() => client?.close());

const incident = (values) => ({
  userId: user.id,
  cameraId: camera.id,
  clientId: crypto.randomUUID(),
  type: "intrusion",
  severity: "high",
  trackId: 4,
  occurredAt: new Date(),
  ...values,
});

describe("database schema", () => {
  it("rejects a second incident with the same user and clientId", async () => {
    const row = incident();
    await db.insert(incidents).values(row);

    await expect(db.insert(incidents).values(row)).rejects.toMatchObject({
      cause: { code: "23505" },
    });
  });

  it("treats emails as unique regardless of case", async () => {
    await expect(
      db.insert(users).values({ name: "B", email: "ADA@example.com", passwordHash: "x" }),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
  });

  it("keeps an incident when its zone is deleted", async () => {
    const [zone] = await db
      .insert(zones)
      .values({
        userId: user.id,
        cameraId: camera.id,
        name: "Gate",
        type: "restricted",
        points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }],
        thresholdSeconds: 3,
      })
      .returning();
    const row = incident({ zoneId: zone.id });
    await db.insert(incidents).values(row);

    await db.delete(zones);

    const saved = (await db.select().from(incidents)).find((i) => i.clientId === row.clientId);
    expect(saved.zoneId).toBeNull();
  });
});
