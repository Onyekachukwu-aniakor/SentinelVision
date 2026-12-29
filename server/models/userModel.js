import { and, eq, sql } from "drizzle-orm";
import { db } from "../config/db.js";
import { users } from "./schema.js";

export const publicFields = {
  id: users.id,
  name: users.name,
  email: users.email,
  emailVerified: sql`${users.emailVerifiedAt} is not null`.mapWith(Boolean),
};
// For checking a password. Never send these to the browser.
const loginFields = { ...publicFields, passwordHash: users.passwordHash };

// Returns undefined when the email is already registered.
export async function createUser({ name, email, passwordHash }) {
  const [user] = await db
    .insert(users)
    .values({ name, email, passwordHash })
    .onConflictDoNothing()
    .returning(publicFields);
  return user;
}

export async function findUserForLogin(email) {
  const [user] = await db
    .select(loginFields)
    .from(users)
    .where(eq(sql`lower(${users.email})`, email));
  return user;
}

export async function findUserWithHash(id) {
  const [user] = await db.select(loginFields).from(users).where(eq(users.id, id));
  return user;
}

export const verifyEmail = (id) =>
  db
    .update(users)
    .set({ emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` })
    .where(eq(users.id, id));

// Returns false when the password has changed since `oldHash` was read, so two requests that use
// the same reset link cannot both succeed.
export async function updatePassword(id, oldHash, newHash) {
  const changed = await db
    .update(users)
    .set({ passwordHash: newHash })
    .where(and(eq(users.id, id), eq(users.passwordHash, oldHash)))
    .returning({ id: users.id });
  return changed.length > 0;
}

// The database deletes the user's sessions, cameras, zones and incidents too.
export const deleteUser = (id) => db.delete(users).where(eq(users.id, id));
