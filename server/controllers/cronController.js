import { deleteImages, findImagesOlderThan } from "../config/cloudinary.js";
import { env } from "../config/env.js";
import { deleteExpiredSessions } from "../models/sessionModel.js";
import { clearSnapshots, listOldSnapshotIds } from "../models/incidentModel.js";

const KEEP_DAYS = 30;

// Vercel calls this once a day. It removes ended sessions and old photos, and keeps the incidents themselves.
export async function cleanUp(req, res) {
  if (req.get("Authorization") !== `Bearer ${env.CRON_SECRET}`) {
    return res.status(401).json({ message: "Not allowed" });
  }

  const saved = await listOldSnapshotIds(new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000));
  await deleteImages(saved);
  await clearSnapshots(saved);

  // Photos whose incident was never saved, for example because the browser was closed.
  const unused = await findImagesOlderThan(KEEP_DAYS + 1);
  await deleteImages(unused);

  await deleteExpiredSessions();
  res.json({ deleted: saved.length + unused.length });
}
