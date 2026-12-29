import { Router } from "express";
import { createSignature } from "../controllers/uploadController.js";
import { requireUser } from "../middleware/authMiddleware.js";
import { byUser, rateLimit } from "../middleware/rateLimitMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import { uploadSchema } from "../validators/incidentSchema.js";

const router = Router();

router.post(
  "/signature",
  requireUser,
  rateLimit("uploads", byUser),
  validate(uploadSchema),
  createSignature,
);

export default router;
