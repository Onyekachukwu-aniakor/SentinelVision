import { Router } from "express";
import { getMe, login, logout, register } from "../controllers/authController.js";
import { requireUser } from "../middleware/authMiddleware.js";
import { byEmail, byIp, rateLimit } from "../middleware/rateLimitMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import { loginSchema, registerSchema } from "../validators/authSchema.js";

const router = Router();

router.post("/register", rateLimit("register", byIp), validate(registerSchema), register);
router.post(
  "/login",
  rateLimit("loginIp", byIp),
  validate(loginSchema),
  rateLimit("loginEmail", byEmail),
  login,
);
router.post("/logout", logout);
router.get("/me", requireUser, getMe);

export default router;
