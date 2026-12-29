import { findUserById } from "../models/userModel.js";
import { readToken, TOKEN_COOKIE } from "../utils/generateToken.js";

export async function requireUser(req, res, next) {
  const userId = readToken(req.cookies[TOKEN_COOKIE]);
  // Looked up every time, so a deleted account stops working at once.
  const user = userId && (await findUserById(userId));
  if (!user) return res.status(401).json({ message: "Please sign in" });

  req.user = user;
  next();
}
