import { findSessionUser } from "../models/sessionModel.js";
import { readSessionId, TOKEN_COOKIE } from "../utils/generateToken.js";

export async function requireUser(req, res, next) {
  const sessionId = readSessionId(req.cookies[TOKEN_COOKIE]);
  // Looked up every time, so signing out or deleting the account works at once.
  const user = sessionId && (await findSessionUser(sessionId));
  if (!user) return res.status(401).json({ message: "Please sign in" });

  req.user = user;
  req.sessionId = sessionId;
  next();
}
