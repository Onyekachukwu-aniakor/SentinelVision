import { Router } from "express";
import {
  createIncident,
  deleteIncident,
  deleteSnapshot,
  listIncidents,
  showPhoto,
} from "../controllers/incidentController.js";
import { requireUser } from "../middleware/authMiddleware.js";
import { byUser, rateLimit } from "../middleware/rateLimitMiddleware.js";
import { validate, validateId } from "../middleware/validateMiddleware.js";
import { incidentListSchema, incidentSchema } from "../validators/incidentSchema.js";

const router = Router();

router.use(requireUser);
router.param("id", validateId);

router.get("/", validate(incidentListSchema, "query"), listIncidents);
router.post("/", rateLimit("incidents", byUser), validate(incidentSchema), createIncident);
router.get("/:id/photo", showPhoto);
router.delete("/:id/snapshot", deleteSnapshot);
router.delete("/:id", deleteIncident);

export default router;
