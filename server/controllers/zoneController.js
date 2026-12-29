import { findCamera } from "../models/cameraModel.js";
import * as zoneModel from "../models/zoneModel.js";

const notFound = (res) => res.status(404).json({ message: "Zone not found" });

export async function listZones(req, res) {
  res.json({ zones: await zoneModel.listZones(req.user.id, req.valid) });
}

export async function createZone(req, res) {
  if (!(await findCamera(req.user.id, req.valid.cameraId))) {
    return res.status(404).json({ message: "Camera not found" });
  }
  res.status(201).json({ zone: await zoneModel.createZone(req.user.id, req.valid) });
}

export async function updateZone(req, res) {
  const zone = await zoneModel.updateZone(req.user.id, req.params.id, req.valid);
  if (!zone) return notFound(res);
  res.json({ zone });
}

export async function deleteZone(req, res) {
  const zone = await zoneModel.deleteZone(req.user.id, req.params.id);
  if (!zone) return notFound(res);
  res.status(204).end();
}
