import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api/axios.js";
import { createIncidentQueue } from "../utils/incidentQueue.js";

const MAX_INCIDENTS = 50;

// Adds incidents to the list, newest first, without repeating any.
function merge(current, added) {
  const known = new Set(current.map((incident) => incident.clientId));
  return [...current, ...added.filter((incident) => !known.has(incident.clientId))]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, MAX_INCIDENTS);
}

// The zones and incidents on the Monitor page. They are saved to the server for a signed-in
// user, and kept in memory for a visitor. Mount again when the user changes.
export function useMonitorData(user) {
  const userId = user?.id;
  const [zones, setZones] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [status, setStatus] = useState(userId ? "loading" : "ready");
  const [problem, setProblem] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const cameraId = useRef(null);
  const queue = useRef(null);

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
      .then(([cameras, savedZones, savedIncidents]) => {
        if (cancelled) return;
        // Phase 6 adds a choice of camera. Until then there is one per user.
        cameraId.current = cameras.data.cameras[0]?.id ?? null;
        setZones(savedZones.data.zones.filter((zone) => zone.cameraId === cameraId.current));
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

  const addIncidents = useCallback((added, photo) => {
    const saving = Boolean(queue.current);
    setIncidents((current) =>
      merge(
        current,
        added.map((incident) => ({ ...incident, live: true, state: saving ? "waiting" : null })),
      ),
    );
    if (!saving) return;
    for (const incident of added) {
      queue.current.add({ ...incident, cameraId: cameraId.current }, photo);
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

  async function saveZone(zone) {
    const exists = zones.some(({ id }) => id === zone.id);
    let saved = zone;
    if (userId) {
      if (!cameraId.current) {
        const { data } = await api.post("/cameras", { name: "My camera" });
        cameraId.current = data.camera.id;
      }
      const { data } = exists
        ? await api.put(`/zones/${zone.id}`, zone)
        : await api.post("/zones", { ...zone, cameraId: cameraId.current });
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
