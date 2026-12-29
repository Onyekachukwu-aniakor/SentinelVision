import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import ErrorState from "../components/ErrorState.jsx";
import FrameStats from "../components/FrameStats.jsx";
import IncidentCard from "../components/IncidentCard.jsx";
import ModelStatus from "../components/ModelStatus.jsx";
import PageHeader from "../components/PageHeader.jsx";
import VideoCanvas from "../components/VideoCanvas.jsx";
import ZoneEditor from "../components/ZoneEditor.jsx";
import ZoneOverlay from "../components/ZoneOverlay.jsx";
import { useMonitorData } from "../hooks/useMonitorData.js";
import { useVisionWorker } from "../hooks/useVisionWorker.js";

// The floor on each side of the striped tape in demo.mp4.
const ZONES = [
  {
    id: "demo-restricted",
    name: "Storage",
    type: "restricted",
    points: [
      { x: 0, y: 0.25 },
      { x: 0.28, y: 0.3 },
      { x: 0.49, y: 0.47 },
      { x: 0.21, y: 1 },
      { x: 0, y: 1 },
    ],
    thresholdSeconds: 3,
    severity: "high",
  },
  {
    id: "demo-monitored",
    name: "Walkway",
    type: "monitored",
    points: [
      { x: 0.52, y: 0.47 },
      { x: 1, y: 0.35 },
      { x: 1, y: 1 },
      { x: 0.23, y: 1 },
    ],
    // Shorter than usual, because the video is only 76 seconds long.
    thresholdSeconds: 10,
    severity: "medium",
  },
];

const linkStyle = "text-accent underline";

export default function Demo() {
  // No user, so nothing in the demo is ever saved, even when someone is signed in.
  const data = useMonitorData(null, ZONES);
  const { zones, incidents, addIncidents } = data;
  const { model, early, loadModel } = useVisionWorker(zones);
  // The video waits for the model, so that nobody in it is missed.
  const [wanted, setWanted] = useState(early);
  const [ended, setEnded] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [stats, setStats] = useState(null);
  const [draft, setDraft] = useState(null);
  const [photos] = useState(() => new Set());

  useEffect(() => () => photos.forEach((url) => URL.revokeObjectURL(url)), [photos]);

  const onResult = useCallback(
    ({ tracks, incidents: started, photo, durationMs }) => {
      setStats({ people: tracks.length, durationMs });
      if (!started.length) return;
      const snapshotUrl = photo && URL.createObjectURL(photo);
      if (snapshotUrl) photos.add(snapshotUrl);
      addIncidents(started.map((incident) => ({ ...incident, snapshotUrl })));
    },
    [addIncidents, photos],
  );
  const onBlocked = useCallback(() => setWanted(false), []);

  function toggle() {
    loadModel();
    setEnded(false);
    setWanted(ended || !wanted);
  }

  function onEnded() {
    setEnded(true);
    setWanted(false);
  }

  const addPoint = (point) =>
    setDraft((current) => ({ ...current, points: [...current.points, point] }));

  async function saveZone(zone) {
    await data.saveZone(zone);
    setDraft(null);
  }

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5 px-6 py-8">
      <PageHeader title="Demo">
        <button
          type="button"
          onClick={toggle}
          disabled={videoFailed}
          className="cursor-pointer rounded-md bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90 disabled:cursor-default disabled:opacity-60"
        >
          {ended ? "Play again" : wanted ? "Pause" : "Play"}
        </button>
      </PageHeader>
      <p className="max-w-3xl text-content-muted">
        This is a recorded video, but the detection is live, in your browser. An alert appears when
        someone stays in the storage area, behind the striped tape, for 3 seconds, or on the walkway for 10. Change the
        zones or add your own. Nothing here is saved. To use your own camera,{" "}
        <Link to="/monitor" className={linkStyle}>
          open the monitor
        </Link>
        .
      </p>

      {videoFailed && (
        <ErrorState
          title="The demo video could not be loaded"
          message="Check your internet connection, then reload the page."
          onRetry={() => window.location.reload()}
        />
      )}
      <ModelStatus model={model} onRetry={loadModel} />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-3">
          <VideoCanvas
            src="/demo.mp4"
            label="Demo video: people in safety vests walk through a warehouse"
            playing={wanted && Boolean(model.worker)}
            onEnded={onEnded}
            onBlocked={onBlocked}
            onError={() => setVideoFailed(true)}
            worker={model.worker}
            onResult={onResult}
          >
            <ZoneOverlay zones={zones} draft={draft} onAddPoint={addPoint} />
          </VideoCanvas>
          <div className="text-content-muted tabular-nums">
            {model.worker && stats && <FrameStats stats={stats} backend={model.backend} />}
          </div>
          <p className="text-sm text-content-muted">
            Video:{" "}
            <a
              href="https://github.com/intel-iot-devkit/sample-videos"
              target="_blank"
              rel="noreferrer"
              className={linkStyle}
            >
              Intel IoT DevKit sample videos
            </a>
            , made smaller, under{" "}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
              className={linkStyle}
            >
              CC BY 4.0
            </a>
            .
          </p>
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
                  onDismiss={() => data.hideIncident(incident.clientId)}
                />
              ))}
            </div>
          </section>
          <ZoneEditor
            zones={zones}
            draft={draft}
            canDraw
            onDraftChange={setDraft}
            onSave={saveZone}
            onDelete={data.deleteZone}
          />
        </div>
      </div>
    </main>
  );
}
