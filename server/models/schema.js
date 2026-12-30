import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const severity = pgEnum("severity", ["low", "medium", "high"]);
export const zoneType = pgEnum("zone_type", ["restricted", "monitored", "crowd"]);
export const incidentType = pgEnum("incident_type", [
  "intrusion",
  "loitering",
  "no_helmet",
  "crowding",
]);
// "no_helmet" was never used, but Postgres cannot remove a value from a type.
export const incidentTypes = incidentType.enumValues.filter((type) => type !== "no_helmet");

const id = () => uuid().primaryKey().defaultRandom();
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const ownerId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

export const users = pgTable(
  "users",
  {
    id: id(),
    name: text().notNull(),
    email: text().notNull(),
    passwordHash: text().notNull(),
    // Null until the user opens the link we email them. No alerts are emailed before that.
    emailVerifiedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("users_email_unique").on(sql`lower(${table.email})`)],
);

// One row per signed-in browser. Deleting it signs that browser out.
export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: ownerId(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const cameras = pgTable(
  "cameras",
  {
    id: id(),
    userId: ownerId(),
    name: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("cameras_user_id_idx").on(table.userId)],
);

export const zones = pgTable(
  "zones",
  {
    id: id(),
    userId: ownerId(),
    cameraId: uuid()
      .notNull()
      .references(() => cameras.id, { onDelete: "cascade" }),
    name: text().notNull(),
    // restricted zones raise intrusions, monitored zones loitering, and crowd zones crowding
    type: zoneType().notNull(),
    // [{ x, y }, ...] as 0-1 fractions of the frame, never pixels
    points: jsonb().notNull(),
    thresholdSeconds: integer().notNull(),
    // Only for crowd zones: more people than this is too many
    maxPeople: integer(),
    severity: severity().notNull().default("medium"),
    createdAt: createdAt(),
  },
  (table) => [
    index("zones_user_id_idx").on(table.userId),
    index("zones_camera_id_idx").on(table.cameraId),
    check("zones_threshold_positive", sql`${table.thresholdSeconds} > 0`),
    check("zones_max_people_positive", sql`${table.maxPeople} > 0`),
  ],
);

export const incidents = pgTable(
  "incidents",
  {
    id: id(),
    userId: ownerId(),
    // Created by the browser, so a retried request cannot add a duplicate
    clientId: uuid().notNull(),
    cameraId: uuid()
      .notNull()
      .references(() => cameras.id, { onDelete: "cascade" }),
    // Null for rules without a zone, and when the zone is deleted later
    zoneId: uuid().references(() => zones.id, { onDelete: "set null" }),
    type: incidentType().notNull(),
    severity: severity().notNull(),
    trackId: integer().notNull(),
    // No longer used: photos are private, and opened by their public ID.
    snapshotUrl: text(),
    snapshotPublicId: text(),
    occurredAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique("incidents_user_client_unique").on(table.userId, table.clientId),
    index("incidents_user_occurred_idx").on(table.userId, table.occurredAt),
    index("incidents_camera_id_idx").on(table.cameraId),
    index("incidents_zone_id_idx").on(table.zoneId),
  ],
);

// Videos the user recorded on the Monitor page and chose to save.
export const recordings = pgTable(
  "recordings",
  {
    // Created by the browser, so a retried request cannot add a duplicate
    id: uuid().primaryKey(),
    userId: ownerId(),
    publicId: text().notNull(),
    format: text().notNull(),
    durationSeconds: integer().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("recordings_user_id_idx").on(table.userId)],
);
