import { z } from "zod";
import { incidentTypes, severity } from "../models/schema.js";
import { isTimeZone } from "./incidentSchema.js";

export const questionSchema = z.object({
  // The conversation so far, ending with the new question. Nothing of it is stored.
  messages: z
    .array(
      z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) }),
    )
    .min(1)
    .max(11)
    .refine(
      (messages) =>
        messages.length % 2 === 1 &&
        messages.every(({ role }, i) => role === (i % 2 ? "assistant" : "user")),
      "Questions and answers must take turns",
    )
    .refine((messages) => !(messages.at(-1)?.content.length > 500), "Please ask a shorter question"),
  timeZone: z.string().max(64).refine(isTimeZone, "Unknown time zone").default("UTC"),
});

// The only searches the model can make. It fills in these values, and never writes SQL.
const hour = (max) => z.number().int().min(0).max(max).optional();
const filters = {
  from: z.iso.date().optional().describe("First day, as YYYY-MM-DD. Leave out for no start."),
  to: z.iso.date().optional().describe("Last day, included, as YYYY-MM-DD. Leave out for no end."),
  fromHour: hour(23).describe("Only alerts at or after this hour of the day. Needs toHour."),
  toHour: hour(24).describe(
    "Only alerts before this hour. It can be lower than fromHour: 22 to 6 means overnight.",
  ),
  type: z.enum(incidentTypes).optional(),
  severity: z.enum(severity.enumValues).optional(),
  camera: z.string().min(1).max(200).optional().describe("The camera's name"),
  zone: z.string().min(1).max(200).optional().describe("The zone's name"),
};
const search = (shape) =>
  z
    .strictObject({ ...filters, ...shape })
    .refine(
      ({ fromHour, toHour }) => (fromHour === undefined) === (toHour === undefined),
      "Give fromHour and toHour together",
    )
    .refine(({ from, to }) => !from || !to || from <= to, "from must not be after to");

export const GROUPS = ["day", "weekday", "month", "hour", "type", "severity", "camera", "zone"];

export const searches = {
  count_alerts: {
    description:
      "Counts the alerts that match the filters. With groupBy, it also counts them per group, largest first. Use this for every question about how many, which has the most, or when it is busiest.",
    schema: search({ groupBy: z.enum(GROUPS).optional() }),
  },
  list_alerts: {
    description:
      "Lists single alerts that match the filters, with their time, type, severity, camera and zone. Use this for questions about particular alerts, such as the latest one. It returns up to 20, so do not count with it.",
    schema: search({
      order: z.enum(["newest", "oldest"]).default("newest"),
      limit: z.number().int().min(1).max(20).default(5),
    }),
  },
  list_cameras: {
    description:
      "Lists the user's cameras and their zones, with each zone's type, time limit in seconds, limit on people if it has one, and severity. Use this for questions about the setup.",
    schema: z.strictObject({}),
  },
};
