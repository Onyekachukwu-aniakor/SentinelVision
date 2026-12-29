import { deleteImages } from "../config/cloudinary.js";
import * as cameraModel from "../models/cameraModel.js";
import { listCameraSnapshotIds } from "../models/incidentModel.js";

const notFound = (res) => res.status(404).json({ message: "Camera not found" });

export async function listCameras(req, res) {
  res.json({ cameras: await cameraModel.listCameras(req.user.id) });
}

export async function createCamera(req, res) {
  res.status(201).json({ camera: await cameraModel.createCamera(req.user.id, req.valid) });
}

export async function updateCamera(req, res) {
  const camera = await cameraModel.updateCamera(req.user.id, req.params.id, req.valid);
  if (!camera) return notFound(res);
  res.json({ camera });
}

export async function deleteCamera(req, res) {
  // Images go first: once the rows are gone, nothing records which images to delete.
  await deleteImages(await listCameraSnapshotIds(req.user.id, req.params.id));
  const camera = await cameraModel.deleteCamera(req.user.id, req.params.id);
  if (!camera) return notFound(res);
  res.status(204).end();
}
