import { and, asc, eq } from "drizzle-orm";
import { db } from "../config/db.js";
import { zones } from "./schema.js";

const fields = {
  id: zones.id,
  cameraId: zones.cameraId,
  name: zones.name,
  type: zones.type,
  points: zones.points,
  thresholdSeconds: zones.thresholdSeconds,
  maxPeople: zones.maxPeople,
  severity: zones.severity,
};
const owned = (userId, id) => and(eq(zones.userId, userId), eq(zones.id, id));

export const listZones = (userId, { cameraId }) =>
  db
    .select(fields)
    .from(zones)
    // `and` skips an undefined condition.
    .where(and(eq(zones.userId, userId), cameraId && eq(zones.cameraId, cameraId)))
    .orderBy(asc(zones.createdAt), asc(zones.id));

export async function findZone(userId, id) {
  const [zone] = await db.select(fields).from(zones).where(owned(userId, id));
  return zone;
}

export async function createZone(userId, values) {
  const [zone] = await db.insert(zones).values({ ...values, userId }).returning(fields);
  return zone;
}

export async function updateZone(userId, id, values) {
  const [zone] = await db.update(zones).set(values).where(owned(userId, id)).returning(fields);
  return zone;
}

export async function deleteZone(userId, id) {
  const [zone] = await db.delete(zones).where(owned(userId, id)).returning(fields);
  return zone;
}
