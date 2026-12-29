import { Router } from "express";
import {
  createIncident,
  deleteIncident,
  deleteSnapshot,
  listIncidents,
  showPhoto,
  showSummary,
} from "../controllers/incidentController.js";
import { requireUser } from "../middleware/authMiddleware.js";
import { byUser, rateLimit } from "../middleware/rateLimitMiddleware.js";
import { validate, validateId } from "../middleware/validateMiddleware.js";
import {
  incidentListSchema,
  incidentSchema,
  incidentSummarySchema,
} from "../validators/incidentSchema.js";

const router = Router();

router.use(requireUser);
router.param("id", validateId);

router.get("/", validate(incidentListSchema, "query"), listIncidents);
router.get("/summary", validate(incidentSummarySchema, "query"), showSummary);
router.post("/", rateLimit("incidents", byUser), validate(incidentSchema), createIncident);
router.get("/:id/photo", showPhoto);
router.delete("/:id/snapshot", deleteSnapshot);
router.delete("/:id", deleteIncident);

export default router;
