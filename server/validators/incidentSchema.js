import { z } from "zod";
import { incidentType, severity } from "../models/schema.js";

export const incidentSchema = z.object({
  clientId: z.uuid(),
  cameraId: z.uuid(),
  zoneId: z.uuid().nullable().default(null),
  type: z.enum(incidentType.enumValues),
  severity: z.enum(severity.enumValues),
  trackId: z.number().int().positive().max(2_147_483_647),
  occurredAt: z.iso.datetime().transform((value) => new Date(value)),
  // The version and signature from Cloudinary's answer to the upload.
  snapshot: z
    .object({ version: z.number().int().positive(), signature: z.string().max(200) })
    .nullable()
    .default(null),
});

export const uploadSchema = z.object({ clientId: z.uuid() });

const moment = z.iso.datetime().transform((value) => new Date(value));

export const incidentListSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cameraId: z.uuid().optional(),
    type: z.enum(incidentType.enumValues).optional(),
    severity: z.enum(severity.enumValues).optional(),
    from: moment.optional(),
    to: moment.optional(),
    // The last incident of the page before. The ID separates incidents from the same moment.
    before: moment.optional(),
    beforeId: z.uuid().optional(),
  })
  .refine((query) => !query.before === !query.beforeId, "Send before and beforeId together");

// Names such as Europe/London. Postgres reads offsets such as +01:00 the other way round.
export function isTimeZone(name) {
  if (!/^[a-z]/i.test(name)) return false;
  try {
    return Boolean(new Intl.DateTimeFormat("en", { timeZone: name }));
  } catch {
    return false;
  }
}

export const incidentSummarySchema = z.object({
  days: z.coerce.number().pipe(z.literal([7, 30, 90])).default(30),
  timeZone: z.string().max(64).refine(isTimeZone, "Unknown time zone").default("UTC"),
  cameraId: z.uuid().optional(),
});
