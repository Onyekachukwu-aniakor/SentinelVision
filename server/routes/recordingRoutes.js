import { Router } from "express";
import {
  createRecording,
  createSignature,
  deleteRecording,
  listRecordings,
  showVideo,
} from "../controllers/recordingController.js";
import { requireUser } from "../middleware/authMiddleware.js";
import { byUser, rateLimit } from "../middleware/rateLimitMiddleware.js";
import { validate, validateId } from "../middleware/validateMiddleware.js";
import { recordingSchema } from "../validators/recordingSchema.js";

const router = Router();

router.use(requireUser);
router.param("id", validateId);

router.get("/", listRecordings);
router.post(
  "/signature",
  rateLimit("recordings", byUser),
  validate(recordingSchema),
  createSignature,
);
router.post("/", rateLimit("uploads", byUser), validate(recordingSchema), createRecording);
router.get("/:id/video", showVideo);
router.delete("/:id", deleteRecording);

export default router;
