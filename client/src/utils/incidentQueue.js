import api from "../api/axios.js";

const FIRST_DELAY = 2000;
const LONGEST_DELAY = 60_000;
const PHOTO_ATTEMPTS = 3;
// The server will never accept these, so trying again is pointless.
const REFUSED = [400, 404, 413];

const settled = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

// IndexedDB rather than localStorage, because it can hold photos.
async function withStore(mode, action) {
  const opening = indexedDB.open("sentinelvision", 1);
  opening.onupgradeneeded = () =>
    opening.result.createObjectStore("incidents", { keyPath: "clientId" });
  const database = await settled(opening);
  try {
    return await settled(action(database.transaction("incidents", mode).objectStore("incidents")));
  } finally {
    database.close();
  }
}

// Removes everything kept on this device for a user whose account is deleted.
export async function forgetIncidents(userId) {
  const saved = await withStore("readonly", (store) => store.getAll());
  for (const item of saved.filter((item) => item.userId === userId)) {
    await withStore("readwrite", (store) => store.delete(item.clientId));
  }
}

// Sends the photo straight to Cloudinary. Returns what proves to our server that it arrived, or
// null after giving up: an incident without a photo is better than none.
async function uploadPhoto(item) {
  const { data } = await api.post("/uploads/signature", { clientId: item.clientId });
  const form = new FormData();
  for (const [name, value] of Object.entries(data.fields)) form.append(name, value);
  form.append("file", item.photo, "photo.jpg");

  try {
    const response = await fetch(data.url, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Photo upload failed (status ${response.status})`);
    const { version, signature } = await response.json();
    return { version, signature };
  } catch (error) {
    item.photoFailures = (item.photoFailures ?? 0) + 1;
    if (item.photoFailures < PHOTO_ATTEMPTS) throw error;
    console.error(error);
    item.photo = null;
    return null;
  }
}

// Saves incidents on the server, and keeps the ones that could not be sent on this device until
// they can. Each keeps its clientId, so the server saves it once however often it is sent.
//   onChange({ problem })  problem: null, "offline" or "signedOut"
//   onRestored(incidents)  incidents left over from an earlier visit
//   onSaved(incident)      the saved record
//   onRefused(clientId)    the server will not accept this one
export function createIncidentQueue({ userId, onChange, onRestored, onSaved, onRefused }) {
  const items = new Map();
  let running = false;
  let stopped = false;
  let failures = 0;
  let timer;

  async function remove(clientId) {
    items.delete(clientId);
    await withStore("readwrite", (store) => store.delete(clientId)).catch(console.error);
  }

  async function send(item) {
    if (item.photo) item.snapshot ??= await uploadPhoto(item);
    const { data } = await api.post("/incidents", {
      ...item.incident,
      snapshot: item.snapshot ?? null,
    });
    return data.incident;
  }

  // Decides what to do about a failed request. Returns the problem, or null to carry on.
  async function handleFailure(item, error) {
    const status = error.response?.status;
    if (status === 401) return "signedOut";
    if (!REFUSED.includes(status)) return "offline";

    // Someone else may have signed in from another tab. Then this is not their incident.
    const { data } = await api.get("/auth/me");
    if (data.user.id !== userId) {
      item.snapshot = null;
      return "signedOut";
    }
    // The zone may have been deleted before the incident was sent.
    if (status === 404 && item.incident.zoneId) {
      item.incident.zoneId = null;
      return null;
    }
    await remove(item.clientId);
    if (!stopped) onRefused(item.clientId);
    return null;
  }

  async function run() {
    if (running || stopped) return;
    running = true;
    clearTimeout(timer);

    while (items.size && !stopped) {
      const [item] = items.values();
      let problem = null;
      let retryAfter = 0;
      try {
        const saved = await send(item);
        await remove(item.clientId);
        if (!stopped) onSaved(saved);
      } catch (error) {
        retryAfter = Number(error.response?.headers?.["retry-after"]) * 1000 || 0;
        problem = await handleFailure(item, error).catch((e) =>
          e.response?.status === 401 ? "signedOut" : "offline",
        );
      }
      if (stopped) break;
      onChange({ problem });
      if (!problem) {
        failures = 0;
        continue;
      }

      // To the back of the line, so one bad incident cannot hold up the others.
      if (items.delete(item.clientId)) items.set(item.clientId, item);
      const delay = Math.min(LONGEST_DELAY, FIRST_DELAY * 2 ** failures);
      failures += 1;
      timer = setTimeout(run, Math.max(delay, retryAfter));
      break;
    }
    running = false;
  }

  async function restore() {
    const saved = await withStore("readonly", (store) => store.getAll());
    const mine = saved.filter((item) => item.userId === userId && !items.has(item.clientId));
    if (stopped || !mine.length) return;
    for (const item of mine) items.set(item.clientId, item);
    onRestored(mine.map((item) => item.incident));
    run();
  }

  window.addEventListener("online", run);
  // Without IndexedDB the queue still works, but only until the page is closed.
  restore().catch(console.error);

  return {
    async add(incident, photo) {
      const item = { clientId: incident.clientId, userId, incident, photo };
      items.set(item.clientId, item);
      // Stored first, so closing the page during the request loses nothing.
      await withStore("readwrite", (store) => store.put(item)).catch(console.error);
      run();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", run);
    },
  };
}
