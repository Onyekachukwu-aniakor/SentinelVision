import bcrypt from "bcryptjs";
import { createUser, findUserForLogin } from "../models/userModel.js";
import { cookieOptions, setTokenCookie, TOKEN_COOKIE } from "../utils/generateToken.js";

const ROUNDS = 12;
// Compared when the email is unknown, so the response time does not reveal which emails exist.
const unknownUserHash = bcrypt.hash("no such user", ROUNDS);

export async function register(req, res) {
  const { name, email, password } = req.valid;
  const user = await createUser({ name, email, passwordHash: await bcrypt.hash(password, ROUNDS) });
  if (!user) {
    return res.status(409).json({ message: "That email is already registered", field: "email" });
  }

  setTokenCookie(res, user.id);
  res.status(201).json({ user });
}

export async function login(req, res) {
  const { email, password } = req.valid;
  const found = await findUserForLogin(email);
  const matches = await bcrypt.compare(password, found?.passwordHash ?? (await unknownUserHash));
  if (!found || !matches) {
    return res.status(401).json({ message: "Wrong email or password" });
  }

  setTokenCookie(res, found.id);
  res.json({ user: { id: found.id, name: found.name, email: found.email } });
}

export function logout(req, res) {
  res.clearCookie(TOKEN_COOKIE, cookieOptions);
  res.status(204).end();
}

export function getMe(req, res) {
  res.json({ user: req.user });
}
