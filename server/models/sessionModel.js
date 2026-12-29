import { and, eq, gt, lt, ne } from "drizzle-orm";
import { db } from "../config/db.js";
import { sessions, users } from "./schema.js";
import { publicFields } from "./userModel.js";

export const SESSION_DAYS = 7;

export async function createSession(userId) {
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const [session] = await db
    .insert(sessions)
    .values({ userId, expiresAt })
    .returning({ id: sessions.id });
  return session.id;
}

// Returns undefined once the session has ended or the account is gone.
export async function findSessionUser(id) {
  const [user] = await db
    .select(publicFields)
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date())));
  return user;
}

export const deleteSession = (id) => db.delete(sessions).where(eq(sessions.id, id));

export const deleteSessions = (userId) => db.delete(sessions).where(eq(sessions.userId, userId));

export const deleteOtherSessions = (userId, keepId) =>
  db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, keepId)));

export const deleteExpiredSessions = () =>
  db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
