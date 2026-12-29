import { z } from "zod";

export const cameraSchema = z.object({
  name: z.string().trim().min(1, "Enter a camera name").max(60),
});
