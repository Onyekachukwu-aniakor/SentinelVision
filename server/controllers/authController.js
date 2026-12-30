import bcrypt from "bcryptjs";
import { deleteUserFiles } from "../config/cloudinary.js";
import { sendEmail } from "../config/email.js";
import { env } from "../config/env.js";
import { reportError } from "../config/sentry.js";
import * as sessionModel from "../models/sessionModel.js";
import * as userModel from "../models/userModel.js";
import {
  cookieOptions,
  createLinkToken,
  isTiedTo,
  readLinkToken,
  readSessionId,
  setTokenCookie,
  TOKEN_COOKIE,
} from "../utils/generateToken.js";

const ROUNDS = 12;
// Compared when the email is unknown, so the response time does not reveal which emails exist.
const unknownUserHash = bcrypt.hash("no such user", ROUNDS);

const badLink = (res) =>
  res.status(400).json({ message: "This link has expired or was already used. Ask for a new one." });

// After the # so the token never reaches a server log. The user's name is left out of these
// emails, because anyone can type someone else's address and any text as a name.
const link = (purpose, user, tiedTo) =>
  `${env.APP_URL}/${purpose}#${createLinkToken(purpose, user.id, tiedTo)}`;

const sendConfirmation = (user) =>
  sendEmail({
    to: user.email,
    subject: "Confirm your email for SentinelVision",
    text: [
      "Open this link to confirm your email address and receive alerts:",
      link("confirm-email", user, user.email),
      "The link works for 24 hours.",
      "If you did not create a SentinelVision account, ignore this email. No alerts will be sent to you.",
    ].join("\n\n"),
  });

async function startSession(res, userId) {
  setTokenCookie(res, await sessionModel.createSession(userId));
}

export async function register(req, res) {
  const { name, email, password } = req.valid;
  const user = await userModel.createUser({
    name,
    email,
    passwordHash: await bcrypt.hash(password, ROUNDS),
  });
  if (!user) {
    return res.status(409).json({ message: "That email is already registered", field: "email" });
  }

  await startSession(res, user.id);
  // The account works without it, and the user can ask for another.
  await sendConfirmation(user).catch(reportError);
  res.status(201).json({ user });
}

export async function login(req, res) {
  const { email, password } = req.valid;
  const found = await userModel.findUserForLogin(email);
  const { passwordHash, ...user } = found ?? { passwordHash: await unknownUserHash };
  const matches = await bcrypt.compare(password, passwordHash);
  if (!found || !matches) {
    return res.status(401).json({ message: "Wrong email or password" });
  }

  await startSession(res, user.id);
  res.json({ user });
}

export async function logout(req, res) {
  const sessionId = readSessionId(req.cookies[TOKEN_COOKIE]);
  if (sessionId) await sessionModel.deleteSession(sessionId);
  res.clearCookie(TOKEN_COOKIE, cookieOptions);
  res.status(204).end();
}

export function getMe(req, res) {
  res.json({ user: req.user });
}

export async function resendConfirmation(req, res) {
  if (!req.user.emailVerified) await sendConfirmation(req.user);
  res.status(204).end();
}

export async function confirmEmail(req, res) {
  const claims = readLinkToken("confirm-email", req.valid.token);
  const user = claims && (await userModel.findUserWithHash(claims.sub));
  if (!user || !isTiedTo(claims, user.email)) return badLink(res);

  await userModel.verifyEmail(user.id);
  res.status(204).end();
}

// Answers the same whether or not the email has an account.
export async function forgotPassword(req, res) {
  const user = await userModel.findUserForLogin(req.valid.email);
  if (user) {
    await sendEmail({
      to: user.email,
      subject: "Reset your SentinelVision password",
      text: [
        "Open this link to choose a new password:",
        link("reset-password", user, user.passwordHash),
        "The link works once, for 1 hour.",
        "If you did not ask for this, ignore this email. Your password stays the same.",
      ].join("\n\n"),
    });
  }
  res.status(204).end();
}

export async function resetPassword(req, res) {
  const claims = readLinkToken("reset-password", req.valid.token);
  const user = claims && (await userModel.findUserWithHash(claims.sub));
  if (!user || !isTiedTo(claims, user.passwordHash)) return badLink(res);

  const newHash = await bcrypt.hash(req.valid.password, ROUNDS);
  if (!(await userModel.updatePassword(user.id, user.passwordHash, newHash))) return badLink(res);

  await sessionModel.deleteSessions(user.id);
  // The link arrived by email, so it proves the address as well.
  await userModel.verifyEmail(user.id);
  res.status(204).end();
}

// Returns the user's password hash, or undefined after answering that the password is wrong.
// Not a 401, which means "signed out" to the client.
async function checkPassword(req, res, field) {
  const user = await userModel.findUserWithHash(req.user.id);
  if (user && (await bcrypt.compare(req.valid[field], user.passwordHash))) return user.passwordHash;
  res.status(403).json({ message: "That is not your current password", field });
}

export async function changePassword(req, res) {
  const oldHash = await checkPassword(req, res, "currentPassword");
  if (!oldHash) return;

  const newHash = await bcrypt.hash(req.valid.password, ROUNDS);
  if (!(await userModel.updatePassword(req.user.id, oldHash, newHash))) {
    return res.status(409).json({ message: "Your password was just changed somewhere else" });
  }
  await sessionModel.deleteOtherSessions(req.user.id, req.sessionId);
  res.status(204).end();
}

export async function deleteAccount(req, res) {
  if (!(await checkPassword(req, res, "currentPassword"))) return;

  // Photos and recordings go first: if that fails, the account is still there to try again with.
  await deleteUserFiles(req.user.id);
  await userModel.deleteUser(req.user.id);
  res.clearCookie(TOKEN_COOKIE, cookieOptions);
  res.status(204).end();
}
