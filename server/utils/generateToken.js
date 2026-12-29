import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

const DAYS = 7;

export const TOKEN_COOKIE = "token";

export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: env.NODE_ENV === "production",
  path: "/",
};

export function setTokenCookie(res, userId) {
  const token = jwt.sign({}, env.JWT_SECRET, { subject: userId, expiresIn: `${DAYS}d` });
  res.cookie(TOKEN_COOKIE, token, { ...cookieOptions, maxAge: DAYS * 24 * 60 * 60 * 1000 });
}

// Returns the user ID, or null when the token is missing, changed or expired.
export function readToken(token) {
  try {
    return jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }).sub;
  } catch {
    return null;
  }
}
