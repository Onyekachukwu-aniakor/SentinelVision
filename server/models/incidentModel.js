import { and, count, desc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "../config/db.js";
import { cameras, incidents, incidentTypes, zones } from "./schema.js";

const fields = {
  id: incidents.id,
  clientId: incidents.clientId,
  cameraId: incidents.cameraId,
  cameraName: cameras.name,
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
  db
    .select(fields)
    .from(incidents)
    .innerJoin(cameras, eq(cameras.id, incidents.cameraId))
    .leftJoin(zones, eq(zones.id, incidents.zoneId));

export async function listIncidents(userId, query) {
  const { limit, cameraId, type, severity, from, to, before, beforeId } = query;
  // One more than asked for, to know whether there is another page.
  const rows = await selectIncidents()
    .where(
      // `and` skips an undefined condition.
      and(
        eq(incidents.userId, userId),
        cameraId && eq(incidents.cameraId, cameraId),
        type && eq(incidents.type, type),
        severity && eq(incidents.severity, severity),
        from && gte(incidents.occurredAt, from),
        to && lt(incidents.occurredAt, to),
        before &&
          sql`(${incidents.occurredAt}, ${incidents.id}) <
            (${before.toISOString()}::timestamptz, ${beforeId}::uuid)`,
      ),
    )
    .orderBy(desc(incidents.occurredAt), desc(incidents.id))
    .limit(limit + 1);
  return { incidents: rows.slice(0, limit), hasMore: rows.length > limit };
}

const DAY = 24 * 60 * 60 * 1000;
const dayAfter = (day, days) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);

// Counts for the last `days` days, ending today. Days and hours are the user's, not the server's.
export async function summariseIncidents(userId, { days, timeZone, cameraId }) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(
    new Date(),
  );
  const first = dayAfter(today, 1 - days);
  const midnight = (day) => sql`(${day}::timestamp at time zone ${timeZone})`;
  const between = (start, end) =>
    and(
      eq(incidents.userId, userId),
      cameraId && eq(incidents.cameraId, cameraId),
      gte(incidents.occurredAt, midnight(start)),
      lt(incidents.occurredAt, midnight(end)),
    );
  const period = between(first, dayAfter(today, 1));
  const local = sql`(${incidents.occurredAt} at time zone ${timeZone})`;

  const [byDay, byHour, bySeverity, byZone, [previous]] = await Promise.all([
    // Grouped by position, because Postgres does not see that two parameters are the same.
    db
      .select({ day: sql`to_char(${local}, 'YYYY-MM-DD')`, type: incidents.type, count: count() })
      .from(incidents)
      .where(period)
      .groupBy(sql`1, 2`),
    db
      .select({ hour: sql`extract(hour from ${local})::int`, count: count() })
      .from(incidents)
      .where(period)
      .groupBy(sql`1`),
    db
      .select({ severity: incidents.severity, count: count() })
      .from(incidents)
      .where(period)
      .groupBy(incidents.severity),
    db
      .select({ id: zones.id, name: zones.name, cameraName: cameras.name, count: count() })
      .from(incidents)
      .innerJoin(zones, eq(zones.id, incidents.zoneId))
      .innerJoin(cameras, eq(cameras.id, zones.cameraId))
      .where(period)
      .groupBy(zones.id, cameras.id)
      .orderBy(desc(count()), zones.name)
      .limit(5),
    db.select({ count: count() }).from(incidents).where(between(dayAfter(first, -days), first)),
  ]);

  const none = (names) => Object.fromEntries(names.map((name) => [name, 0]));
  const daily = Array.from({ length: days }, (_, i) => ({
    day: dayAfter(first, i),
    ...none(incidentTypes),
  }));
  for (const row of byDay) daily.find(({ day }) => day === row.day)[row.type] = row.count;
  const hours = Array(24).fill(0);
  for (const row of byHour) hours[row.hour] = row.count;
  const severities = none(incidents.severity.enumValues);
  for (const row of bySeverity) severities[row.severity] = row.count;

  return {
    total: bySeverity.reduce((sum, row) => sum + row.count, 0),
    previousTotal: previous.count,
    days: daily,
    hours,
    severities,
    zones: byZone,
  };
}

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
