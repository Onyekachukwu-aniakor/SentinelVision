import { z } from "zod";
import { severity, zoneType } from "../models/schema.js";

const fraction = z.number().min(0).max(1);

export const zoneSchema = z.object({
  name: z.string().trim().min(1, "Enter a zone name").max(60),
  type: z.enum(zoneType.enumValues),
  points: z.array(z.object({ x: fraction, y: fraction })).min(3).max(100),
  thresholdSeconds: z.number().int().min(1).max(3600),
  severity: z.enum(severity.enumValues),
});

export const newZoneSchema = zoneSchema.extend({ cameraId: z.uuid() });

export const zoneListSchema = z.object({ cameraId: z.uuid().optional() });
