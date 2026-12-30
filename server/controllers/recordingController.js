import {
  deleteVideos,
  findRecording as findUpload,
  recordingPublicId,
  signRecordingUpload,
  temporaryVideoUrl,
} from "../config/cloudinary.js";
import * as recordingModel from "../models/recordingModel.js";

const MAX_RECORDINGS = 5;
// The app stops at 2 minutes. The rest allows for how browsers cut the end of a recording.
const MAX_SECONDS = 125;
const MAX_BYTES = 60_000_000;

const notFound = (res) => res.status(404).json({ message: "Recording not found" });
const full = (res) =>
  res.status(409).json({
    message: `You can keep ${MAX_RECORDINGS} recordings. Delete one, then save again.`,
  });

export async function listRecordings(req, res) {
  res.json({ recordings: await recordingModel.listRecordings(req.user.id) });
}

// The browser uploads straight to Cloudinary, because Vercel refuses requests this large.
export async function createSignature(req, res) {
  if ((await recordingModel.countRecordings(req.user.id)) >= MAX_RECORDINGS) return full(res);
  res.json(signRecordingUpload(recordingPublicId(req.user.id, req.valid.id)));
}

// Called after the upload. Cloudinary is asked about the file, so nothing the browser says about
// it has to be believed.
export async function createRecording(req, res) {
  const { id } = req.valid;
  const existing = await recordingModel.findRecording(req.user.id, id);
  if (existing) return res.json({ recording: existing });

  const publicId = recordingPublicId(req.user.id, id);
  const file = await findUpload(publicId);
  if (!file) return res.status(400).json({ message: "The recording was not uploaded" });
  if (!(file.duration <= MAX_SECONDS) || file.bytes > MAX_BYTES) {
    await deleteVideos([publicId]);
    return res.status(400).json({ message: "The recording is too long" });
  }
  if ((await recordingModel.countRecordings(req.user.id)) >= MAX_RECORDINGS) {
    await deleteVideos([publicId]);
    return full(res);
  }

  const recording = await recordingModel.createRecording(req.user.id, {
    id,
    publicId,
    format: file.format,
    durationSeconds: Math.max(1, Math.round(file.duration)),
  });
  if (recording) return res.status(201).json({ recording });
  // The same request arrived twice at once, or the ID is someone else's.
  const saved = await recordingModel.findRecording(req.user.id, id);
  if (!saved) return notFound(res);
  res.json({ recording: saved });
}

export async function showVideo(req, res) {
  const file = await recordingModel.findRecordingFile(req.user.id, req.params.id);
  if (!file) return notFound(res);
  res.json({ url: temporaryVideoUrl(file.publicId, file.format) });
}

export async function deleteRecording(req, res) {
  const file = await recordingModel.findRecordingFile(req.user.id, req.params.id);
  if (!file) return notFound(res);
  // The video goes first: once the row is gone, nothing records which file to delete.
  await deleteVideos([file.publicId]);
  await recordingModel.deleteRecording(req.user.id, req.params.id);
  res.status(204).end();
}
