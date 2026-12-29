import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import ErrorState from "../components/ErrorState.jsx";
import IncidentCard from "../components/IncidentCard.jsx";
import VideoCanvas from "../components/VideoCanvas.jsx";
import ZoneEditor from "../components/ZoneEditor.jsx";
import ZoneOverlay from "../components/ZoneOverlay.jsx";

const MODEL = {
  modelUrl: "/yolo11n.onnx",
  labelsUrl: "/yolo11n.labels.json",
  classes: ["person"],
  // Low on purpose: ByteTrack uses weak boxes to follow people who are partly hidden.
  scoreThreshold: 0.1,
};

const CAMERA_ERRORS = {
  NotAllowedError: {
    title: "Camera access was denied",
    message:
      "Allow the camera for this site in your browser's address bar or site settings, then try again.",
  },
  NotFoundError: {
    title: "No camera found",
    message: "Connect a camera, then try again.",
  },
  NotReadableError: {
    title: "The camera is not responding",
    message: "Another app may be using it. Close that app, then try again.",
  },
  Unsupported: {
    title: "This browser cannot open the camera",
    message: "Use an up-to-date browser and open the site over HTTPS.",
  },
  Ended: {
    title: "The camera stopped",
    message: "It may have been unplugged, or its permission was removed.",
  },
};
const UNKNOWN_CAMERA_ERROR = {
  title: "The camera could not be opened",
  message: "Check that it is connected and working, then try again.",
};

const MODEL_ERRORS = {
  load: {
    title: "The detection model could not be loaded",
    message: "Check your internet connection, then try again.",
  },
  detect: {
    title: "Detection stopped working",
    message: "The model hit a problem while processing video. Try again to restart it.",
  },
};

const MAX_INCIDENTS = 50;

const IDLE_MODEL = { status: "idle", percent: 0, backend: null, error: null, worker: null };

const stopStream = (stream) => stream?.getTracks().forEach((track) => track.stop());

export default function Monitor() {
  const [stream, setStream] = useState(null);
  const [opening, setOpening] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [model, setModel] = useState(IDLE_MODEL);
  const [stats, setStats] = useState(null);
  const [zones, setZones] = useState([]);
  const [draft, setDraft] = useState(null);
  const [incidents, setIncidents] = useState([]);

  const mounted = useRef(false);
  const streamRef = useRef(null);
  const workerRef = useRef(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopStream(streamRef.current);
      streamRef.current = null;
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  // `model.worker` is null until the worker is ready for messages.
  useEffect(() => {
    model.worker?.postMessage({ type: "zones", zones });
  }, [model.worker, zones]);

  function loadModel() {
    if (workerRef.current) return;

    const worker = new Worker(new URL("../vision/visionWorker.js", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;
    setModel({ ...IDLE_MODEL, status: "loading" });

    const fail = (stage) => {
      worker.terminate();
      workerRef.current = null;
      setStats(null);
      setModel({ ...IDLE_MODEL, status: "error", error: MODEL_ERRORS[stage] });
    };

    worker.addEventListener("message", ({ data }) => {
      if (data.type === "progress") setModel((m) => ({ ...m, percent: data.percent }));
      if (data.type === "ready") {
        setModel({ ...IDLE_MODEL, status: "ready", backend: data.backend, worker });
      }
      if (data.type === "error") fail(data.stage);
    });
    // Fires when the worker script itself cannot be downloaded or run.
    worker.addEventListener("error", () => fail("load"));
    worker.postMessage({ type: "init", ...MODEL });
  }

  function closeCamera() {
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    setStats(null);
  }

  async function openCamera() {
    setCameraError(null);
    setOpening(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw Object.assign(new Error("Camera API missing"), { name: "Unsupported" });
      }
      const next = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (!mounted.current) {
        stopStream(next);
        return;
      }

      next.getVideoTracks()[0].addEventListener("ended", () => {
        closeCamera();
        setCameraError(CAMERA_ERRORS.Ended);
      });
      streamRef.current = next;
      setStream(next);
    } catch (error) {
      setCameraError(CAMERA_ERRORS[error.name] ?? UNKNOWN_CAMERA_ERROR);
    } finally {
      setOpening(false);
    }
  }

  function start() {
    loadModel();
    openCamera();
  }

  const onResult = useCallback(({ tracks, incidents: started, durationMs }) => {
    setStats({ people: tracks.length, durationMs: Math.round(durationMs) });
    if (!started.length) return;
    const added = started.map(({ timestamp, ...incident }) => ({
      ...incident,
      clientId: crypto.randomUUID(),
      occurredAt: new Date(Date.now() - (performance.now() - timestamp)).toISOString(),
    }));
    setIncidents((current) => [...added, ...current].slice(0, MAX_INCIDENTS));
  }, []);

  const addPoint = (point) =>
    setDraft((current) => ({ ...current, points: [...current.points, point] }));

  function saveZone(zone) {
    setZones((current) =>
      current.some(({ id }) => id === zone.id)
        ? current.map((other) => (other.id === zone.id ? zone : other))
        : [...current, zone],
    );
    setDraft(null);
  }

  const deleteZone = (id) => setZones((current) => current.filter((zone) => zone.id !== id));
  const dismiss = (clientId) =>
    setIncidents((current) => current.filter((incident) => incident.clientId !== clientId));

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link to="/" className="text-sm text-content-muted hover:text-content">
            SentinelVision
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">Monitor</h1>
        </div>
        <button
          type="button"
          onClick={stream ? closeCamera : start}
          disabled={opening}
          className="cursor-pointer rounded-md bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90 disabled:cursor-default disabled:opacity-60"
        >
          {stream ? "Stop camera" : opening ? "Opening camera…" : "Start camera"}
        </button>
      </header>

      {cameraError && <ErrorState {...cameraError} onRetry={start} />}
      {model.error && <ErrorState {...model.error} onRetry={loadModel} />}

      {model.status === "loading" && (
        <div>
          <label htmlFor="model-progress" className="text-content-muted">
            {model.percent < 95 ? "Downloading the detection model…" : "Preparing the model…"}
          </label>
          <progress
            id="model-progress"
            max="100"
            value={model.percent}
            className="mt-2 block h-2 w-full accent-accent"
          />
        </div>
      )}

      {model.backend === "wasm" && (
        <p role="status" className="rounded-lg border border-edge bg-surface-raised px-4 py-3">
          WebGPU is not available, so detection is running on the processor. It works, but boxes
          update more slowly.
        </p>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-5">
          {stream ? (
            <VideoCanvas stream={stream} worker={model.worker} onResult={onResult}>
              <ZoneOverlay zones={zones} draft={draft} onAddPoint={addPoint} />
            </VideoCanvas>
          ) : (
            <p className="grid aspect-video place-items-center rounded-lg border border-dashed border-edge px-6 text-center text-content-muted">
              Start the camera to detect and track people. The video stays on this device.
            </p>
          )}

          {stream && stats && (
            <p className="text-content-muted tabular-nums">
              People in view: <strong className="text-content">{stats.people}</strong>
              {" · "}
              {stats.durationMs} ms per frame
              {" · "}
              {model.backend === "webgpu" ? "WebGPU" : "WASM"}
            </p>
          )}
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
                  onDismiss={() => dismiss(incident.clientId)}
                />
              ))}
            </div>
          </section>
          <ZoneEditor
            zones={zones}
            draft={draft}
            canDraw={Boolean(stream)}
            onDraftChange={setDraft}
            onSave={saveZone}
            onDelete={deleteZone}
          />
        </div>
      </div>
    </main>
  );
}
