import { eq, sql } from "drizzle-orm";
import { db } from "../config/db.js";
import { users } from "./schema.js";

const publicFields = { id: users.id, name: users.name, email: users.email };

// Returns undefined when the email is already registered.
export async function createUser({ name, email, passwordHash }) {
  const [user] = await db
    .insert(users)
    .values({ name, email, passwordHash })
    .onConflictDoNothing()
    .returning(publicFields);
  return user;
}

export async function findUserById(id) {
  const [user] = await db.select(publicFields).from(users).where(eq(users.id, id));
  return user;
}

// The only query that returns the password hash.
export async function findUserForLogin(email) {
  const [user] = await db
    .select({ ...publicFields, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(sql`lower(${users.email})`, email));
  return user;
}
