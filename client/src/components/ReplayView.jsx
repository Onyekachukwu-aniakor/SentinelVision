import { useState } from "react";
import FrameStats from "./FrameStats.jsx";
import IncidentCard from "./IncidentCard.jsx";
import VideoCanvas from "./VideoCanvas.jsx";
import ZoneEditor from "./ZoneEditor.jsx";
import ZoneOverlay from "./ZoneOverlay.jsx";

// A video file with its zones and alerts. `replay` comes from useReplay, and `zoneData` from
// useMonitorData. `children` go under the video.
export default function ReplayView({ replay, zoneData, src, label, onError, children }) {
  const { zones } = zoneData;
  const { model, stats, incidents } = replay;
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const addPoint = (point) =>
    setDraft((current) => ({ ...current, points: [...current.points, point] }));

  function changeDraft(next) {
    setError(null);
    setDraft(next);
  }

  async function saveZone(zone) {
    setError(null);
    setSaving(true);
    try {
      await zoneData.saveZone(zone);
      setDraft(null);
    } catch {
      setError("The zone could not be saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteZone(id) {
    setError(null);
    try {
      await zoneData.deleteZone(id);
    } catch {
      setError("The zone could not be deleted. Check your connection and try again.");
    }
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-3">
        <VideoCanvas src={src} label={label} onError={onError} {...replay.video}>
          <ZoneOverlay zones={zones} draft={draft} onAddPoint={addPoint} />
        </VideoCanvas>
        <div className="text-content-muted tabular-nums">
          {model.worker && stats && <FrameStats stats={stats} backend={model.backend} />}
        </div>
        {children}
      </div>

      <div className="flex flex-col gap-5">
        <section aria-labelledby="alerts-title" className="rounded-lg border border-edge p-4">
          <h2 id="alerts-title" className="font-semibold">
            Alerts
          </h2>
          <div className="mt-3 flex max-h-96 flex-col gap-3 overflow-y-auto">
            {incidents.length === 0 && (
              <p className="text-sm text-content-muted">No alerts yet.</p>
            )}
            {incidents.map((incident) => (
              <IncidentCard
                key={incident.clientId}
                incident={incident}
                onDismiss={() => replay.hideIncident(incident.clientId)}
              />
            ))}
          </div>
        </section>
        <ZoneEditor
          zones={zones}
          draft={draft}
          canDraw={zoneData.status === "ready"}
          saving={saving}
          error={error}
          onDraftChange={changeDraft}
          onSave={saveZone}
          onDelete={deleteZone}
        />
      </div>
    </div>
  );
}
