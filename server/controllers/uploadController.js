import { signUpload, snapshotPublicId } from "../config/cloudinary.js";

// The browser uploads straight to Cloudinary, using these signed fields.
export function createSignature(req, res) {
  res.json(signUpload(snapshotPublicId(req.user.id, req.valid.clientId)));
}
