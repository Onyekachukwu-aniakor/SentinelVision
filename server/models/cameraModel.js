import { and, asc, eq } from "drizzle-orm";
import { db } from "../config/db.js";
import { cameras } from "./schema.js";

const fields = { id: cameras.id, name: cameras.name, createdAt: cameras.createdAt };
const owned = (userId, id) => and(eq(cameras.userId, userId), eq(cameras.id, id));

export const listCameras = (userId) =>
  db
    .select(fields)
    .from(cameras)
    .where(eq(cameras.userId, userId))
    .orderBy(asc(cameras.createdAt), asc(cameras.id));

export async function findCamera(userId, id) {
  const [camera] = await db.select(fields).from(cameras).where(owned(userId, id));
  return camera;
}

export async function createCamera(userId, { name }) {
  const [camera] = await db.insert(cameras).values({ userId, name }).returning(fields);
  return camera;
}

export async function updateCamera(userId, id, { name }) {
  const [camera] = await db
    .update(cameras)
    .set({ name })
    .where(owned(userId, id))
    .returning(fields);
  return camera;
}

// The database deletes the camera's zones and incidents with it.
export async function deleteCamera(userId, id) {
  const [camera] = await db.delete(cameras).where(owned(userId, id)).returning(fields);
  return camera;
}
