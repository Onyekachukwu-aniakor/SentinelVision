import { Router } from "express";
import { cleanUp } from "../controllers/cronController.js";

const router = Router();

router.get("/cleanup", cleanUp);

export default router;
