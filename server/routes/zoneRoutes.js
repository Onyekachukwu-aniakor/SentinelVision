import { Router } from "express";
import { createZone, deleteZone, listZones, updateZone } from "../controllers/zoneController.js";
import { requireUser } from "../middleware/authMiddleware.js";
import { validate, validateId } from "../middleware/validateMiddleware.js";
import { newZoneSchema, zoneListSchema, zoneSchema } from "../validators/zoneSchema.js";

const router = Router();

router.use(requireUser);
router.param("id", validateId);

router.get("/", validate(zoneListSchema, "query"), listZones);
router.post("/", validate(newZoneSchema), createZone);
router.put("/:id", validate(zoneSchema), updateZone);
router.delete("/:id", deleteZone);

export default router;
