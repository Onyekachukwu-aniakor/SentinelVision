import {
  deleteImages,
  isUploadGenuine,
  snapshotPublicId,
  temporaryPhotoUrl,
} from "../config/cloudinary.js";
import { sendEmail } from "../config/email.js";
import { env } from "../config/env.js";
import { limits } from "../config/rateLimit.js";
import { reportError } from "../config/sentry.js";
import { findCamera } from "../models/cameraModel.js";
import * as incidentModel from "../models/incidentModel.js";
import { findZone } from "../models/zoneModel.js";

const TITLES = {
  intrusion: "Intrusion",
  loitering: "Loitering",
  crowding: "Too many people",
};

const notFound = (res, what) => res.status(404).json({ message: `${what} not found` });

// Never throws: a failed email must not fail the request that saved the incident.
async function emailAlert(user, camera, incident) {
  // Someone else's address could have been used to sign up.
  if (!user.emailVerified) return;
  try {
    // Stops an account from being used to flood an inbox.
    const { success } = await limits.emails.limit(user.id);
    if (!success) return;

    const title = TITLES[incident.type] + (incident.zoneName ? ` in ${incident.zoneName}` : "");
    await sendEmail({
      to: user.email,
      subject: `SentinelVision alert: ${title}`,
      text: [
        `${title}, camera ${camera.name}`,
        `Time: ${incident.occurredAt.toISOString().replace("T", " ").slice(0, 19)} UTC`,
        `Severity: ${incident.severity}`,
        `See it in your account: ${env.APP_URL}/incidents`,
      ].join("\n"),
      idempotencyKey: `incident-${incident.id}`,
    });
  } catch (error) {
    await reportError(error);
  }
}

export async function listIncidents(req, res) {
  res.json(await incidentModel.listIncidents(req.user.id, req.valid));
}

export async function showSummary(req, res) {
  res.json(await incidentModel.summariseIncidents(req.user.id, req.valid));
}

export async function createIncident(req, res) {
  const { snapshot, ...values } = req.valid;
  const [camera, zone] = await Promise.all([
    findCamera(req.user.id, values.cameraId),
    values.zoneId && findZone(req.user.id, values.zoneId),
  ]);
  if (!camera) return notFound(res, "Camera");
  if (values.zoneId && zone?.cameraId !== camera.id) return notFound(res, "Zone");

  if (snapshot) {
    const publicId = snapshotPublicId(req.user.id, values.clientId);
    if (!isUploadGenuine(publicId, snapshot)) {
      return res.status(400).json({ message: "The photo was not uploaded", field: "snapshot" });
    }
    values.snapshotPublicId = publicId;
  }

  const { incident, created } = await incidentModel.createIncident(req.user.id, values);
  // Awaited, because Vercel may stop work that is still running after the response.
  if (created && incident.severity === "high") await emailAlert(req.user, camera, incident);
  res.status(created ? 201 : 200).json({ incident });
}

// Deletes the photo from Cloudinary. Returns false when the incident is not the user's.
async function removeSnapshot(req) {
  const found = await incidentModel.findSnapshotId(req.user.id, req.params.id);
  if (!found) return false;
  if (found.snapshotPublicId) await deleteImages([found.snapshotPublicId]);
  return true;
}

export async function showPhoto(req, res) {
  const found = await incidentModel.findSnapshotId(req.user.id, req.params.id);
  if (!found?.snapshotPublicId) return notFound(res, "Photo");
  res.redirect(temporaryPhotoUrl(found.snapshotPublicId));
}

export async function deleteSnapshot(req, res) {
  if (!(await removeSnapshot(req))) return notFound(res, "Incident");
  await incidentModel.clearSnapshot(req.user.id, req.params.id);
  res.status(204).end();
}

export async function deleteIncident(req, res) {
  if (!(await removeSnapshot(req))) return notFound(res, "Incident");
  await incidentModel.deleteIncident(req.user.id, req.params.id);
  res.status(204).end();
}
