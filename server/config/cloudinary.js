import { v2 as cloudinary } from "cloudinary";
import { env } from "./env.js";

const FOLDER = "sentinelvision";
const MAX_PER_REQUEST = 100;
// "authenticated" images have no public address. They only open through a link we sign.
const TYPE = "authenticated";
const LINK_SECONDS = 60;
// Longer, because the browser asks for a video in parts while it plays.
const VIDEO_LINK_SECONDS = 10 * 60;

cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
  secure: true,
});

// Built from the incident's own IDs, so a retried upload replaces the same image.
export const snapshotPublicId = (userId, clientId) => `${FOLDER}/${userId}/${clientId}`;
export const recordingPublicId = (userId, id) => `${FOLDER}/${userId}/${id}`;

function signFields(kind, publicId, options) {
  const params = {
    ...options,
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
    type: TYPE,
  };
  return {
    url: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/${kind}/upload`,
    fields: {
      ...params,
      api_key: env.CLOUDINARY_API_KEY,
      signature: cloudinary.utils.api_sign_request(params, env.CLOUDINARY_API_SECRET),
    },
  };
}

export const signUpload = (publicId) => signFields("image", publicId, { allowed_formats: "jpg" });

// Without overwriting, a saved recording cannot be swapped for a longer one.
export const signRecordingUpload = (publicId) =>
  signFields("video", publicId, { allowed_formats: "mp4,webm,mov", overwrite: "false" });

// Cloudinary signs its answer to an upload, which proves that the image really exists.
export const isUploadGenuine = (publicId, { version, signature }) =>
  cloudinary.utils.verify_api_response_signature(publicId, version, signature);

// A link to the photo that stops working after a minute.
export const temporaryPhotoUrl = (publicId) =>
  cloudinary.utils.private_download_url(publicId, "jpg", {
    type: TYPE,
    expires_at: Math.floor(Date.now() / 1000) + LINK_SECONDS,
  });

export const temporaryVideoUrl = (publicId, format) =>
  cloudinary.utils.private_download_url(publicId, format, {
    resource_type: "video",
    type: TYPE,
    expires_at: Math.floor(Date.now() / 1000) + VIDEO_LINK_SECONDS,
  });

// What Cloudinary knows about an uploaded recording, or null when it is not there.
export async function findRecording(publicId) {
  try {
    const { format, bytes, duration } = await cloudinary.api.resource(publicId, {
      resource_type: "video",
      type: TYPE,
      // The length is left out without this.
      media_metadata: true,
    });
    return { format, bytes, duration };
  } catch (failure) {
    if ((failure.error ?? failure).http_code === 404) return null;
    throw failure;
  }
}

// Files that are already gone are not an error.
async function deleteFiles(kind, publicIds) {
  for (let i = 0; i < publicIds.length; i += MAX_PER_REQUEST) {
    await cloudinary.api.delete_resources(publicIds.slice(i, i + MAX_PER_REQUEST), {
      invalidate: true,
      resource_type: kind,
      type: TYPE,
    });
  }
}

export const deleteImages = (publicIds) => deleteFiles("image", publicIds);
export const deleteVideos = (publicIds) => deleteFiles("video", publicIds);

// Deletes all of a user's photos and recordings.
export async function deleteUserFiles(userId) {
  for (const kind of ["image", "video"]) {
    let partial = true;
    // Each request deletes up to 1000 files, and says when some are left.
    while (partial) {
      ({ partial } = await cloudinary.api.delete_resources_by_prefix(`${FOLDER}/${userId}/`, {
        invalidate: true,
        resource_type: kind,
        type: TYPE,
      }));
    }
  }
}

// `kind` is "image" or "video".
export async function findFilesOlderThan(kind, days) {
  const { resources } = await cloudinary.search
    .expression(
      `resource_type:${kind} AND public_id:${FOLDER}/* AND type:${TYPE} AND uploaded_at<${days}d`,
    )
    .max_results(500)
    .execute();
  return resources.map((file) => file.public_id);
}
