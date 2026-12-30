import { and, count, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "../config/db.js";
import { recordings } from "./schema.js";

const fields = {
  id: recordings.id,
  durationSeconds: recordings.durationSeconds,
  createdAt: recordings.createdAt,
};
const owned = (userId, id) => and(eq(recordings.userId, userId), eq(recordings.id, id));

export const listRecordings = (userId) =>
  db
    .select(fields)
    .from(recordings)
    .where(eq(recordings.userId, userId))
    .orderBy(desc(recordings.createdAt), desc(recordings.id));

export async function countRecordings(userId) {
  const [row] = await db
    .select({ total: count() })
    .from(recordings)
    .where(eq(recordings.userId, userId));
  return row.total;
}

export async function findRecording(userId, id) {
  const [recording] = await db.select(fields).from(recordings).where(owned(userId, id));
  return recording;
}

// Where the file is. Only for the server, never sent to the browser.
export async function findRecordingFile(userId, id) {
  const [file] = await db
    .select({ publicId: recordings.publicId, format: recordings.format })
    .from(recordings)
    .where(owned(userId, id));
  return file;
}

// Returns undefined when the ID is already used.
export async function createRecording(userId, values) {
  const [recording] = await db
    .insert(recordings)
    .values({ ...values, userId })
    .onConflictDoNothing()
    .returning(fields);
  return recording;
}

export const deleteRecording = (userId, id) => db.delete(recordings).where(owned(userId, id));

// For the daily cleanup, which covers every user.
export const listOldRecordings = (before) =>
  db
    .select({ id: recordings.id, publicId: recordings.publicId })
    .from(recordings)
    .where(lt(recordings.createdAt, before));

export async function deleteRecordings(ids) {
  if (ids.length) await db.delete(recordings).where(inArray(recordings.id, ids));
}
