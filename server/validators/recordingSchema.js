import { z } from "zod";

// The browser makes the ID, so a repeated request is recognised.
export const recordingSchema = z.object({ id: z.uuid() });
