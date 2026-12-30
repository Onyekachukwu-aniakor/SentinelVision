import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { db } from "../config/db.js";
import { cameras, incidents, zones } from "./schema.js";

// Read-only searches for the assistant. Days and hours are the user's, not the server's.

const MOST_GROUPS = 100;

const localTime = (timeZone) => sql`(${incidents.occurredAt} at time zone ${timeZone})`;
const sameName = (column, name) => sql`lower(${column}) = lower(${name})`;

function matching(userId, query, timeZone) {
  const { from, to, fromHour, toHour, type, severity, camera, zone } = query;
  const local = localTime(timeZone);
  const hour = sql`extract(hour from ${local})`;
  // Overnight hours, such as 22 to 6, are the ones after the start or before the end.
  const join = fromHour < toHour ? sql`and` : sql`or`;
  return and(
    eq(incidents.userId, userId),
    from && sql`${local} >= ${from}::date`,
    to && sql`${local} < ${to}::date + 1`,
    fromHour === undefined
      ? undefined
      : sql`(${hour} >= ${fromHour} ${join} ${hour} < ${toHour})`,
    type && eq(incidents.type, type),
    severity && eq(incidents.severity, severity),
    camera && sameName(cameras.name, camera),
    zone && sameName(zones.name, zone),
  );
}

const groupNames = (timeZone) => {
  const local = localTime(timeZone);
  return {
    day: sql`to_char(${local}, 'YYYY-MM-DD')`,
    weekday: sql`to_char(${local}, 'FMDay')`,
    month: sql`to_char(${local}, 'YYYY-MM')`,
    hour: sql`to_char(${local}, 'HH24:00')`,
    type: sql`${incidents.type}::text`,
    severity: sql`${incidents.severity}::text`,
    camera: cameras.name,
    // Two cameras can each have a zone called Door.
    zone: sql`coalesce(${zones.name}, 'no zone, or a deleted one') || ', camera ' || ${cameras.name}`,
  };
};

const fromIncidents = (fields) =>
  db
    .select(fields)
    .from(incidents)
    .innerJoin(cameras, eq(cameras.id, incidents.cameraId))
    .leftJoin(zones, eq(zones.id, incidents.zoneId));

export async function countAlerts(userId, { groupBy, ...query }, timeZone) {
  const where = matching(userId, query, timeZone);
  const [[{ total }], groups] = await Promise.all([
    fromIncidents({ total: count() }).where(where),
    groupBy &&
      fromIncidents({ name: groupNames(timeZone)[groupBy], count: count() })
        .where(where)
        .groupBy(sql`1`)
        .orderBy(desc(count()), sql`1`)
        .limit(MOST_GROUPS + 1),
  ]);
  if (!groups) return { total };
  return { total, groups: groups.slice(0, MOST_GROUPS), moreGroups: groups.length > MOST_GROUPS };
}

export async function listAlerts(userId, { order, limit, ...query }, timeZone) {
  const direction = order === "oldest" ? asc : desc;
  const alerts = await fromIncidents({
    time: sql`to_char(${localTime(timeZone)}, 'YYYY-MM-DD HH24:MI:SS')`,
    type: incidents.type,
    severity: incidents.severity,
    camera: cameras.name,
    zone: zones.name,
  })
    .where(matching(userId, query, timeZone))
    .orderBy(direction(incidents.occurredAt), direction(incidents.id))
    .limit(limit + 1);
  return { alerts: alerts.slice(0, limit), hasMore: alerts.length > limit };
}
