import { v2 as cloudinary } from "cloudinary";
import { env } from "./env.js";

const FOLDER = "sentinelvision";
const MAX_PER_REQUEST = 100;

cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
  secure: true,
  // Keeps a tracking parameter out of photo addresses.
  urlAnalytics: false,
});

// Built from the incident's own IDs, so a retried upload replaces the same image.
export const snapshotPublicId = (userId, clientId) => `${FOLDER}/${userId}/${clientId}`;

export function signUpload(publicId) {
  const params = {
    allowed_formats: "jpg",
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
  };
  return {
    url: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`,
    fields: {
      ...params,
      api_key: env.CLOUDINARY_API_KEY,
      signature: cloudinary.utils.api_sign_request(params, env.CLOUDINARY_API_SECRET),
    },
  };
}

// Cloudinary signs its answer to an upload, which proves that the image really exists.
export const isUploadGenuine = (publicId, { version, signature }) =>
  cloudinary.utils.verify_api_response_signature(publicId, version, signature);

export const snapshotUrl = (publicId, version) =>
  cloudinary.url(publicId, { version, format: "jpg" });

// Images that are already gone are not an error.
export async function deleteImages(publicIds) {
  for (let i = 0; i < publicIds.length; i += MAX_PER_REQUEST) {
    await cloudinary.api.delete_resources(publicIds.slice(i, i + MAX_PER_REQUEST), {
      invalidate: true,
    });
  }
}

export async function findImagesOlderThan(days) {
  const { resources } = await cloudinary.search
    .expression(`public_id:${FOLDER}/* AND uploaded_at<${days}d`)
    .max_results(500)
    .execute();
  return resources.map((image) => image.public_id);
}
