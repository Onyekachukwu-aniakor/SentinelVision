import { Router } from "express";
import { askAssistant, requireAssistant } from "../controllers/assistantController.js";
import { requireUser } from "../middleware/authMiddleware.js";
import { byEveryone, byUser, rateLimit } from "../middleware/rateLimitMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import { questionSchema } from "../validators/assistantSchema.js";

const router = Router();

router.post(
  "/",
  requireUser,
  requireAssistant,
  validate(questionSchema),
  rateLimit("assistant", byUser),
  rateLimit("assistantTotal", byEveryone),
  askAssistant,
);

export default router;
