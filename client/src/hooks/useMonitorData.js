import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../api/axios.js";
import { createIncidentQueue } from "../utils/incidentQueue.js";
import { readSaved, save } from "../utils/storage.js";

const MAX_INCIDENTS = 50;

// Adds incidents to the list, newest first, without repeating any.
function merge(current, added) {
  const known = new Set(current.map((incident) => incident.clientId));
  return [...current, ...added.filter((incident) => !known.has(incident.clientId))]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, MAX_INCIDENTS);
}

const lastCamera = (userId) => `camera ${userId}`;

// The cameras, zones and incidents on the Monitor page. They are saved to the server for a
// signed-in user, and kept in memory for a visitor, who has no cameras. Mount again when the
// user changes. The demo has no user, and gives the zones to start with.
export function useMonitorData(user, firstZones = []) {
  const userId = user?.id;
  const [cameras, setCameras] = useState([]);
  const [cameraId, setCameraId] = useState(null);
  // The zones of every camera. `zones` below are the ones of the chosen camera.
  const [allZones, setZones] = useState(firstZones);
  const [incidents, setIncidents] = useState([]);
  const [status, setStatus] = useState(userId ? "loading" : "ready");
  const [problem, setProblem] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const queue = useRef(null);

  const zones = useMemo(
    () => (userId ? allZones.filter((zone) => zone.cameraId === cameraId) : allZones),
    [userId, allZones, cameraId],
  );
  // For addIncidents, which must stay the same function: replacing it can lose a result.
  const latest = useRef({ allZones, cameraId });
  useEffect(() => {
    latest.current = { allZones, cameraId };
  }, [allZones, cameraId]);

  const update = useCallback(
    (clientId, change) =>
      setIncidents((current) =>
        current.map((incident) =>
          incident.clientId === clientId ? { ...incident, ...change(incident) } : incident,
        ),
      ),
    [],
  );

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    Promise.all([api.get("/cameras"), api.get("/zones"), api.get("/incidents")])
      .then(([savedCameras, savedZones, savedIncidents]) => {
        if (cancelled) return;
        const list = savedCameras.data.cameras;
        const last = readSaved(lastCamera(userId));
        setCameras(list);
        setCameraId((list.find(({ id }) => id === last) ?? list[0])?.id ?? null);
        setZones(savedZones.data.zones);
        setIncidents((current) => merge(current, savedIncidents.data.incidents));
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  useEffect(() => {
    if (!userId) return;
    queue.current = createIncidentQueue({
      userId,
      onChange: (change) => setProblem(change.problem),
      onRestored: (restored) =>
        setIncidents((current) =>
          merge(
            current,
            restored.map((incident) => ({ ...incident, state: "waiting" })),
          ),
        ),
      onSaved: (saved) =>
        update(saved.clientId, (incident) => ({
          ...saved,
          zoneName: saved.zoneName ?? incident.zoneName,
          state: "saved",
        })),
      onRefused: (clientId) => update(clientId, () => ({ state: "refused" })),
    });
    return () => queue.current.stop();
  }, [userId, update]);

  // Takes the incidents and the photo from one result of the worker.
  const addIncidents = useCallback((started, photo) => {
    if (!started.length) return;
    const added = started.map(({ timestamp, ...incident }) => ({
      ...incident,
      clientId: crypto.randomUUID(),
      occurredAt: new Date(Date.now() - (performance.now() - timestamp)).toISOString(),
    }));
    const saving = Boolean(queue.current);
    setIncidents((current) =>
      merge(
        current,
        added.map((incident) => ({ ...incident, live: true, state: saving ? "waiting" : null })),
      ),
    );
    if (!saving) return;
    for (const incident of added) {
      // The camera may have been changed just after this frame, so go by the zone.
      const zone = latest.current.allZones.find(({ id }) => id === incident.zoneId);
      const camera = zone?.cameraId ?? latest.current.cameraId;
      queue.current.add({ ...incident, cameraId: camera }, photo);
    }
  }, []);

  const hideIncident = (clientId) =>
    setIncidents((current) => current.filter((incident) => incident.clientId !== clientId));

  async function deleteIncident({ id, clientId }) {
    await api.delete(`/incidents/${id}`);
    hideIncident(clientId);
  }

  async function deletePhoto({ id, clientId }) {
    await api.delete(`/incidents/${id}/snapshot`);
    update(clientId, () => ({ snapshotUrl: null }));
  }

  function selectCamera(id) {
    setCameraId(id);
    if (id) save(lastCamera(userId), id);
  }

  // Renames the camera with this ID. Without an ID, adds one and switches to it.
  async function saveCamera({ id, name }) {
    if (!id) {
      const { data } = await api.post("/cameras", { name });
      setCameras((current) => [...current, data.camera]);
      selectCamera(data.camera.id);
      return data.camera;
    }
    const { data } = await api.put(`/cameras/${id}`, { name });
    setCameras((current) => current.map((other) => (other.id === id ? data.camera : other)));
    setIncidents((current) =>
      current.map((incident) =>
        incident.cameraId === id ? { ...incident, cameraName: data.camera.name } : incident,
      ),
    );
    return data.camera;
  }

  // The server deletes its zones, incidents and photos too.
  async function deleteCamera(id) {
    await api.delete(`/cameras/${id}`);
    const left = cameras.filter((camera) => camera.id !== id);
    setCameras(left);
    setZones((current) => current.filter((zone) => zone.cameraId !== id));
    setIncidents((current) => current.filter((incident) => incident.cameraId !== id));
    if (id === cameraId) selectCamera(left[0]?.id ?? null);
  }

  async function saveZone(zone) {
    const exists = zones.some(({ id }) => id === zone.id);
    let saved = zone;
    if (userId) {
      const camera = cameraId ?? (await saveCamera({ name: "My camera" })).id;
      const { data } = exists
        ? await api.put(`/zones/${zone.id}`, zone)
        : await api.post("/zones", { ...zone, cameraId: camera });
      saved = data.zone;
    }
    setZones((current) =>
      exists ? current.map((other) => (other.id === zone.id ? saved : other)) : [...current, saved],
    );
  }

  async function deleteZone(id) {
    if (userId) await api.delete(`/zones/${id}`);
    setZones((current) => current.filter((zone) => zone.id !== id));
  }

  function reload() {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }

  return {
    cameras,
    cameraId,
    selectCamera,
    saveCamera,
    deleteCamera,
    zones,
    incidents,
    status,
    problem,
    reload,
    addIncidents,
    hideIncident,
    deleteIncident,
    deletePhoto,
    saveZone,
    deleteZone,
  };
}
