import { deleteImages, deleteVideos, findFilesOlderThan } from "../config/cloudinary.js";
import { env } from "../config/env.js";
import { deleteRecordings, listOldRecordings } from "../models/recordingModel.js";
import { deleteExpiredSessions } from "../models/sessionModel.js";
import { clearSnapshots, listOldSnapshotIds } from "../models/incidentModel.js";

const KEEP_DAYS = 30;

// Vercel calls this once a day. It removes ended sessions, old photos and old
// recordings, and keeps the incidents themselves.
export async function cleanUp(req, res) {
  if (req.get("Authorization") !== `Bearer ${env.CRON_SECRET}`) {
    return res.status(401).json({ message: "Not allowed" });
  }

  const limit = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
  const saved = await listOldSnapshotIds(limit);
  await deleteImages(saved);
  await clearSnapshots(saved);

  const recordings = await listOldRecordings(limit);
  await deleteVideos(recordings.map(({ publicId }) => publicId));
  await deleteRecordings(recordings.map(({ id }) => id));

  // Files whose record was never saved, for example because the browser was closed.
  const photos = await findFilesOlderThan("image", KEEP_DAYS + 1);
  await deleteImages(photos);
  const videos = await findFilesOlderThan("video", KEEP_DAYS + 1);
  await deleteVideos(videos);

  await deleteExpiredSessions();
  res.json({ deleted: saved.length + recordings.length + photos.length + videos.length });
}
