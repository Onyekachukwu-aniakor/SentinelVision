import { and, desc, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "../config/db.js";
import { incidents, zones } from "./schema.js";

const fields = {
  id: incidents.id,
  clientId: incidents.clientId,
  cameraId: incidents.cameraId,
  zoneId: incidents.zoneId,
  zoneName: zones.name,
  type: incidents.type,
  severity: incidents.severity,
  trackId: incidents.trackId,
  // Our own address, which checks who is asking.
  snapshotUrl: sql`case when ${incidents.snapshotPublicId} is not null
    then '/api/incidents/' || ${incidents.id} || '/photo' end`,
  occurredAt: incidents.occurredAt,
};
const owned = (userId, id) => and(eq(incidents.userId, userId), eq(incidents.id, id));
const noSnapshot = { snapshotPublicId: null };

const selectIncidents = () =>
  db.select(fields).from(incidents).leftJoin(zones, eq(zones.id, incidents.zoneId));

export const listIncidents = (userId, { limit }) =>
  selectIncidents()
    .where(eq(incidents.userId, userId))
    .orderBy(desc(incidents.occurredAt), desc(incidents.id))
    .limit(limit);

// A repeated clientId returns the incident that is already saved, with `created: false`.
export async function createIncident(userId, values) {
  const inserted = await db
    .insert(incidents)
    .values({ ...values, userId })
    .onConflictDoNothing({ target: [incidents.userId, incidents.clientId] })
    .returning({ id: incidents.id });
  const [incident] = await selectIncidents().where(
    and(eq(incidents.userId, userId), eq(incidents.clientId, values.clientId)),
  );
  return { incident, created: inserted.length > 0 };
}

export async function findSnapshotId(userId, id) {
  const [incident] = await db
    .select({ snapshotPublicId: incidents.snapshotPublicId })
    .from(incidents)
    .where(owned(userId, id));
  return incident;
}

export async function listCameraSnapshotIds(userId, cameraId) {
  const rows = await db
    .select({ id: incidents.snapshotPublicId })
    .from(incidents)
    .where(
      and(
        eq(incidents.userId, userId),
        eq(incidents.cameraId, cameraId),
        isNotNull(incidents.snapshotPublicId),
      ),
    );
  return rows.map((row) => row.id);
}

export const clearSnapshot = (userId, id) =>
  db.update(incidents).set(noSnapshot).where(owned(userId, id));

export const deleteIncident = (userId, id) => db.delete(incidents).where(owned(userId, id));

// The last two are for the daily cleanup, which covers every user. It goes by the time the
// server saved the incident, because `occurredAt` comes from the browser's clock.
export async function listOldSnapshotIds(before) {
  const rows = await db
    .select({ id: incidents.snapshotPublicId })
    .from(incidents)
    .where(and(isNotNull(incidents.snapshotPublicId), lt(incidents.createdAt, before)))
    .limit(500);
  return rows.map((row) => row.id);
}

export async function clearSnapshots(publicIds) {
  if (!publicIds.length) return;
  await db.update(incidents).set(noSnapshot).where(inArray(incidents.snapshotPublicId, publicIds));
}
