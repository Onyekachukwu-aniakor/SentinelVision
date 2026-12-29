import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import CameraNotice from "../components/CameraNotice.jsx";
import CameraPicker from "../components/CameraPicker.jsx";
import EmailNotice from "../components/EmailNotice.jsx";
import ErrorState from "../components/ErrorState.jsx";
import IncidentCard from "../components/IncidentCard.jsx";
import PageHeader from "../components/PageHeader.jsx";
import VideoCanvas from "../components/VideoCanvas.jsx";
import ZoneEditor from "../components/ZoneEditor.jsx";
import ZoneOverlay from "../components/ZoneOverlay.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useMonitorData } from "../hooks/useMonitorData.js";
import { reportError } from "../utils/reportError.js";
import { readSaved, save } from "../utils/storage.js";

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

const QUEUE_PROBLEMS = {
  offline:
    "Some alerts could not be sent yet. They are kept on this device and are sent automatically when the connection works again.",
  signedOut:
    "You are signed out, so new alerts are kept on this device. Sign in again with the same account to save them.",
};

const NOTICE = "camera notice seen";
// The key that remembers which device on this computer shows a saved camera.
const deviceKey = (cameraId) => `video device ${cameraId ?? "visitor"}`;

const IDLE_MODEL = { status: "idle", percent: 0, backend: null, error: null, worker: null };

const stopStream = (stream) => stream?.getTracks().forEach((track) => track.stop());

// Opens the given device, or any camera when there is none or it is not connected.
async function getVideo(deviceId) {
  const video = { width: { ideal: 1280 }, height: { ideal: 720 } };
  if (deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        // "ideal" is not enough: Chrome may then open another device.
        video: { ...video, deviceId: { exact: deviceId } },
        audio: false,
      });
    } catch (error) {
      if (error.name !== "OverconstrainedError") throw error;
    }
  }
  return navigator.mediaDevices.getUserMedia({ video, audio: false });
}

export default function Monitor() {
  const { user, status: authStatus, reload: reloadUser } = useAuth();
  const data = useMonitorData(user);
  const { zones, incidents, addIncidents } = data;
  const [stream, setStream] = useState(null);
  const [opening, setOpening] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [devices, setDevices] = useState([]);
  const [deviceId, setDeviceId] = useState("");
  // The download starts with the page, to be ready sooner, unless the browser is saving data.
  const [early] = useState(() => !navigator.connection?.saveData);
  const [model, setModel] = useState({ ...IDLE_MODEL, status: early ? "loading" : "idle" });
  const [stats, setStats] = useState(null);
  const [draft, setDraft] = useState(null);
  const [savingZone, setSavingZone] = useState(false);
  const [zoneError, setZoneError] = useState(null);
  const [incidentError, setIncidentError] = useState(null);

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

  function startWorker() {
    const worker = new Worker(new URL("../vision/visionWorker.js", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;

    const report = ({ error, step, debugIds }, level) =>
      reportError(error, { level, debugIds, tags: { vision: step } });
    const fail = (step) => {
      worker.terminate();
      workerRef.current = null;
      setStats(null);
      setModel({ ...IDLE_MODEL, status: "error", error: MODEL_ERRORS[step] });
    };

    worker.addEventListener("message", ({ data }) => {
      if (data.type === "progress") setModel((m) => ({ ...m, percent: data.percent }));
      if (data.type === "ready") {
        setModel({ ...IDLE_MODEL, status: "ready", backend: data.backend, worker });
      }
      if (data.type === "warning") report(data, "warning");
      if (data.type === "error") {
        report(data);
        fail(data.step);
      }
    });
    // Fires when the worker script itself cannot be downloaded or run.
    worker.addEventListener("error", (event) => {
      // With a message, it is an uncaught error, which Sentry picks up by itself.
      if (!event.message) {
        report({ error: new Error("The vision worker could not be loaded"), step: "load" });
      }
      fail("load");
    });
    worker.postMessage({ type: "init", ...MODEL });
  }

  useEffect(() => {
    if (early) startWorker();
  }, [early]);

  function loadModel() {
    if (workerRef.current) return;
    setModel({ ...IDLE_MODEL, status: "loading" });
    startWorker();
  }

  function closeCamera() {
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    setStats(null);
  }

  async function openCamera(cameraId = data.cameraId) {
    setCameraError(null);
    setOpening(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw Object.assign(new Error("Camera API missing"), { name: "Unsupported" });
      }
      const next = await getVideo(readSaved(deviceKey(cameraId)));
      if (!mounted.current) {
        stopStream(next);
        return;
      }

      const [track] = next.getVideoTracks();
      track.addEventListener("ended", () => {
        closeCamera();
        setCameraError(CAMERA_ERRORS.Ended);
      });
      stopStream(streamRef.current);
      streamRef.current = next;
      setStream(next);
      setDeviceId(track.getSettings().deviceId ?? "");
      // Browsers only name the devices once the camera is allowed.
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter(({ kind }) => kind === "videoinput"));
    } catch (error) {
      setCameraError(CAMERA_ERRORS[error.name] ?? UNKNOWN_CAMERA_ERROR);
    } finally {
      setOpening(false);
    }
  }

  function start() {
    loadModel();
    if (readSaved(NOTICE)) openCamera();
    else setNoticeOpen(true);
  }

  function acceptNotice() {
    save(NOTICE, "yes");
    setNoticeOpen(false);
    openCamera();
  }

  function selectDevice(id) {
    save(deviceKey(data.cameraId), id);
    openCamera();
  }

  function selectCamera(id) {
    data.selectCamera(id);
    const device = readSaved(deviceKey(id));
    if (stream && device && device !== deviceId) openCamera(id);
  }

  const onResult = useCallback(
    ({ tracks, incidents: started, photo, durationMs }) => {
      setStats({ people: tracks.length, durationMs: Math.round(durationMs) });
      if (!started.length) return;
      const added = started.map(({ timestamp, ...incident }) => ({
        ...incident,
        clientId: crypto.randomUUID(),
        occurredAt: new Date(Date.now() - (performance.now() - timestamp)).toISOString(),
      }));
      addIncidents(added, photo);
    },
    [addIncidents],
  );

  const addPoint = (point) =>
    setDraft((current) => ({ ...current, points: [...current.points, point] }));

  function changeDraft(next) {
    setZoneError(null);
    setDraft(next);
  }

  async function saveZone(zone) {
    setZoneError(null);
    setSavingZone(true);
    try {
      await data.saveZone(zone);
      setDraft(null);
    } catch {
      setZoneError("The zone could not be saved. Check your connection and try again.");
    } finally {
      setSavingZone(false);
    }
  }

  async function deleteZone(id) {
    setZoneError(null);
    try {
      await data.deleteZone(id);
    } catch {
      setZoneError("The zone could not be deleted. Check your connection and try again.");
    }
  }

  async function changeIncident(change) {
    setIncidentError(null);
    try {
      await change();
    } catch {
      setIncidentError("That could not be deleted. Check your connection and try again.");
    }
  }

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5 px-6 py-8">
      <PageHeader title="Monitor" keepOpen={Boolean(stream)}>
        <button
          type="button"
          onClick={stream ? closeCamera : start}
          disabled={opening || noticeOpen}
          className="cursor-pointer rounded-md bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90 disabled:cursor-default disabled:opacity-60"
        >
          {stream ? "Stop camera" : opening ? "Opening camera…" : "Start camera"}
        </button>
      </PageHeader>

      {authStatus === "error" && (
        <ErrorState
          title="Your account could not be loaded"
          message="You can still use the monitor, but zones and alerts will not be saved."
          onRetry={reloadUser}
        />
      )}
      {data.status === "error" && (
        <ErrorState
          title="Your zones and alerts could not be loaded"
          message="Check your internet connection, then try again."
          onRetry={data.reload}
        />
      )}
      <EmailNotice />
      {data.problem && (
        <p role="status" className="rounded-lg border border-edge bg-surface-raised px-4 py-3">
          {QUEUE_PROBLEMS[data.problem]}{" "}
          {data.problem === "signedOut" && (
            // In a new tab, so monitoring carries on here.
            <Link to="/login" target="_blank" className="text-accent underline">
              Sign in
            </Link>
          )}
        </p>
      )}
      {noticeOpen && (
        <CameraNotice
          signedIn={Boolean(user)}
          onAccept={acceptNotice}
          onCancel={() => setNoticeOpen(false)}
        />
      )}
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
            className="mt-2 block h-2 w-full appearance-none overflow-hidden rounded bg-edge [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-edge [&::-webkit-progress-value]:bg-accent"
          />
        </div>
      )}

      {model.backend === "wasm" && (
        <p role="status" className="rounded-lg border border-edge bg-surface-raised px-4 py-3">
          WebGPU is not available, so detection is running on the processor. It works, but boxes
          update more slowly.
        </p>
      )}

      {data.status === "ready" && (user || (stream && devices.length > 1)) && (
        <CameraPicker
          cameras={data.cameras}
          cameraId={data.cameraId}
          canSave={Boolean(user)}
          devices={stream ? devices : []}
          deviceId={deviceId}
          disabled={Boolean(draft) || opening}
          onSelect={selectCamera}
          onSave={data.saveCamera}
          onDelete={data.deleteCamera}
          onSelectDevice={selectDevice}
        />
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-5">
          {stream ? (
            <VideoCanvas stream={stream} worker={model.worker} onResult={onResult}>
              <ZoneOverlay zones={zones} draft={draft} onAddPoint={addPoint} />
            </VideoCanvas>
          ) : (
            <p className="grid aspect-video place-items-center rounded-lg border border-dashed border-edge px-6 text-center text-content-muted">
              Start the camera to detect and track people. The video stays on this device.{" "}
              {user
                ? "A photo of each alert is saved to your account for 30 days, unless you delete it."
                : "Sign in to save your zones and alerts."}
            </p>
          )}

          {stream && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-content-muted tabular-nums">
              <p className="flex items-center gap-2 text-content">
                <span aria-hidden="true" className="size-2.5 rounded-full bg-danger" />
                Camera on
              </p>
              {stats && (
                <p>
                  People in view: <strong className="text-content">{stats.people}</strong>
                  {" · "}
                  {stats.durationMs} ms per frame
                  {" · "}
                  {model.backend === "webgpu" ? "WebGPU" : "WASM"}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-5">
          <section aria-labelledby="alerts-title" className="rounded-lg border border-edge p-4">
            <h2 id="alerts-title" className="font-semibold">
              Alerts
            </h2>
            <div className="mt-3 flex max-h-96 flex-col gap-3 overflow-y-auto">
              {incidentError && (
                <p role="alert" className="text-sm text-danger">
                  {incidentError}
                </p>
              )}
              {incidents.length === 0 && (
                <p className="text-sm text-content-muted">
                  {data.status === "loading" ? "Loading…" : "No alerts yet."}
                </p>
              )}
              {incidents.map((incident) => (
                <IncidentCard
                  key={incident.clientId}
                  incident={incident}
                  onDismiss={() => data.hideIncident(incident.clientId)}
                  onDelete={() => changeIncident(() => data.deleteIncident(incident))}
                  onDeletePhoto={() => changeIncident(() => data.deletePhoto(incident))}
                />
              ))}
            </div>
          </section>
          <ZoneEditor
            zones={zones}
            draft={draft}
            canDraw={Boolean(stream) && data.status === "ready"}
            saving={savingZone}
            error={zoneError}
            onDraftChange={changeDraft}
            onSave={saveZone}
            onDelete={deleteZone}
          />
        </div>
      </div>
    </main>
  );
}
