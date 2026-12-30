import { z } from "zod";
import { severity, zoneType } from "../models/schema.js";

const fraction = z.number().min(0).max(1);

const zone = z.object({
  name: z.string().trim().min(1, "Enter a zone name").max(60),
  type: z.enum(zoneType.enumValues),
  points: z.array(z.object({ x: fraction, y: fraction })).min(3).max(100),
  thresholdSeconds: z.number().int().min(1).max(3600),
  maxPeople: z.number().int().min(1).max(50).nullable().default(null),
  severity: z.enum(severity.enumValues),
});

// Only crowd zones have a limit on people, and they always need one.
const checkLimit = (schema) =>
  schema
    .refine(({ type, maxPeople }) => type !== "crowd" || maxPeople, {
      message: "Enter how many people are allowed",
      path: ["maxPeople"],
    })
    .transform((values) => (values.type === "crowd" ? values : { ...values, maxPeople: null }));

export const zoneSchema = checkLimit(zone);

export const newZoneSchema = checkLimit(zone.extend({ cameraId: z.uuid() }));

export const zoneListSchema = z.object({ cameraId: z.uuid().optional() });
