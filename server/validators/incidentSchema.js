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

export const incidentListSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
