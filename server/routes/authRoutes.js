import { Router } from "express";
import * as auth from "../controllers/authController.js";
import { requireUser } from "../middleware/authMiddleware.js";
import { byEmail, byIp, byUserEmail, rateLimit } from "../middleware/rateLimitMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import * as schemas from "../validators/authSchema.js";

const router = Router();

router.post(
  "/register",
  rateLimit("register", byIp),
  validate(schemas.registerSchema),
  rateLimit("accountEmails", byEmail),
  auth.register,
);
router.post(
  "/login",
  rateLimit("loginIp", byIp),
  validate(schemas.loginSchema),
  rateLimit("loginEmail", byEmail),
  auth.login,
);
router.post("/logout", auth.logout);

router.post(
  "/confirm-email",
  rateLimit("loginIp", byIp),
  validate(schemas.tokenSchema),
  auth.confirmEmail,
);
router.post(
  "/confirm-email/resend",
  requireUser,
  rateLimit("accountEmails", byUserEmail),
  auth.resendConfirmation,
);
router.post(
  "/forgot-password",
  rateLimit("forgotPassword", byIp),
  validate(schemas.emailSchema),
  rateLimit("accountEmails", byEmail),
  auth.forgotPassword,
);
router.post(
  "/reset-password",
  rateLimit("loginIp", byIp),
  validate(schemas.resetPasswordSchema),
  auth.resetPassword,
);

router.get("/me", requireUser, auth.getMe);
// These two check the password, so they share the limit on guessing it.
router.put(
  "/me/password",
  requireUser,
  rateLimit("loginEmail", byUserEmail),
  validate(schemas.changePasswordSchema),
  auth.changePassword,
);
router.delete(
  "/me",
  requireUser,
  rateLimit("loginEmail", byUserEmail),
  validate(schemas.deleteAccountSchema),
  auth.deleteAccount,
);

export default router;
