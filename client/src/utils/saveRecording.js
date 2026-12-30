import axios from "axios";
import api from "../api/axios.js";

// Sends the video straight to Cloudinary, then asks our server to add it to the user's account.
export async function saveRecording({ id, blob }, onProgress) {
  const { data } = await api.post("/recordings/signature", { id });
  const form = new FormData();
  for (const [name, value] of Object.entries(data.fields)) form.append(name, value);
  form.append("file", blob, "recording");

  // Without a time limit, because a slow connection may need several minutes.
  await axios.post(data.url, form, {
    onUploadProgress: ({ progress }) => onProgress(Math.round((progress ?? 0) * 100)),
  });
  await api.post("/recordings", { id }, { timeout: 30_000 });
}
