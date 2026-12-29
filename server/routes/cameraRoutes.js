import { Router } from "express";
import {
  createCamera,
  deleteCamera,
  listCameras,
  updateCamera,
} from "../controllers/cameraController.js";
import { requireUser } from "../middleware/authMiddleware.js";
import { validate, validateId } from "../middleware/validateMiddleware.js";
import { cameraSchema } from "../validators/cameraSchema.js";

const router = Router();

router.use(requireUser);
router.param("id", validateId);

router.get("/", listCameras);
router.post("/", validate(cameraSchema), createCamera);
router.put("/:id", validate(cameraSchema), updateCamera);
router.delete("/:id", deleteCamera);

export default router;
