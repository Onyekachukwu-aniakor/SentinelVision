import { createHmac } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { SESSION_DAYS } from "../models/sessionModel.js";

// Every token names its purpose as the audience, so one kind can never be used as another.
const sign = (purpose, subject, expiresIn, claims = {}) =>
  jwt.sign(claims, env.JWT_SECRET, { audience: purpose, subject, expiresIn });

// Returns null when the token is missing, changed, expired or made for something else.
function read(purpose, token) {
  try {
    return jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"], audience: purpose });
  } catch {
    return null;
  }
}

export const TOKEN_COOKIE = "token";

export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: env.NODE_ENV === "production",
  path: "/",
};

export function setTokenCookie(res, sessionId) {
  const token = sign("session", sessionId, `${SESSION_DAYS}d`);
  res.cookie(TOKEN_COOKIE, token, {
    ...cookieOptions,
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  });
}

export const readSessionId = (token) => read("session", token)?.sub ?? null;

// Emailed links. Each is tied to a value that must still be the same when it is used: the email
// address it confirms, or the old password hash, which makes a reset link work only once.
const EXPIRES_IN = { "confirm-email": "24h", "reset-password": "1h" };

const fingerprint = (value) => createHmac("sha256", env.JWT_SECRET).update(value).digest("hex");

export const createLinkToken = (purpose, userId, tiedTo) =>
  sign(purpose, userId, EXPIRES_IN[purpose], { key: fingerprint(tiedTo) });

export const readLinkToken = (purpose, token) => read(purpose, token);

export const isTiedTo = (claims, value) => claims.key === fingerprint(value);
