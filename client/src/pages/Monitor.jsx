import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import CameraNotice from "../components/CameraNotice.jsx";
import CameraPicker from "../components/CameraPicker.jsx";
import EmailNotice from "../components/EmailNotice.jsx";
import ErrorState from "../components/ErrorState.jsx";
import FrameStats from "../components/FrameStats.jsx";
import IncidentCard from "../components/IncidentCard.jsx";
import ModelStatus from "../components/ModelStatus.jsx";
import PageHeader from "../components/PageHeader.jsx";
import RecordingReview from "../components/RecordingReview.jsx";
import VideoCanvas from "../components/VideoCanvas.jsx";
import ZoneEditor from "../components/ZoneEditor.jsx";
import ZoneOverlay from "../components/ZoneOverlay.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useMonitorData } from "../hooks/useMonitorData.js";
import { MAX_SECONDS, useRecorder } from "../hooks/useRecorder.js";
import { useVisionWorker } from "../hooks/useVisionWorker.js";
import { formatSeconds } from "../utils/formatSeconds.js";
import { getPending, subscribe } from "../utils/pendingRecording.js";
import { readSaved, save } from "../utils/storage.js";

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

const QUEUE_PROBLEMS = {
  offline:
    "Some alerts could not be sent yet. They are kept on this device and are sent automatically when the connection works again.",
  signedOut:
    "You are signed out, so new alerts are kept on this device. Sign in again with the same account to save them.",
};

const NOTICE = "camera notice seen";
// The key that remembers which device on this computer shows a saved camera.
const deviceKey = (cameraId) => `video device ${cameraId ?? "visitor"}`;

const videoButton =
  "cursor-pointer rounded-md border border-edge px-4 py-2 font-medium hover:border-content-muted disabled:cursor-default disabled:opacity-50";

const stopStream = (stream) => stream?.getTracks().forEach((track) => track.stop());

// Opens the given device. When there is none, or it is not connected, opens the camera that faces
// `facing`: "user" is a phone's front camera, and "environment" its back camera.
async function getVideo(deviceId, facing = "environment") {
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
  // Computers ignore the direction and open the camera they have.
  return navigator.mediaDevices.getUserMedia({
    video: { ...video, facingMode: { ideal: facing } },
    audio: false,
  });
}

export default function Monitor() {
  const { user, status: authStatus, reload: reloadUser } = useAuth();
  const data = useMonitorData(user);
  const { zones, incidents, addIncidents } = data;
  const { model, loadModel } = useVisionWorker(zones);
  const [stream, setStream] = useState(null);
  const [opening, setOpening] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [devices, setDevices] = useState([]);
  const [deviceId, setDeviceId] = useState("");
  // Only known on phones and tablets.
  const [facing, setFacing] = useState(null);
  const [stats, setStats] = useState(null);
  const [draft, setDraft] = useState(null);
  const [savingZone, setSavingZone] = useState(false);
  const [zoneError, setZoneError] = useState(null);
  const [incidentError, setIncidentError] = useState(null);
  const [recordingSaved, setRecordingSaved] = useState(false);
  const recorder = useRecorder();
  const pending = useSyncExternalStore(subscribe, getPending);

  const mounted = useRef(false);
  const streamRef = useRef(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  function closeCamera() {
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    setStats(null);
  }

  async function openCamera(cameraId = data.cameraId, nextFacing) {
    setCameraError(null);
    setOpening(true);
    // First, because most phones can only open one camera at a time.
    stopStream(streamRef.current);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw Object.assign(new Error("Camera API missing"), { name: "Unsupported" });
      }
      const next = await getVideo(
        nextFacing ? null : readSaved(deviceKey(cameraId)),
        nextFacing,
      );
      if (!mounted.current) {
        stopStream(next);
        return;
      }

      const [track] = next.getVideoTracks();
      track.addEventListener("ended", () => {
        closeCamera();
        setCameraError(CAMERA_ERRORS.Ended);
      });
      const settings = track.getSettings();
      streamRef.current = next;
      setStream(next);
      setDeviceId(settings.deviceId ?? "");
      setFacing(settings.facingMode ?? null);
      if (nextFacing && settings.deviceId) save(deviceKey(cameraId), settings.deviceId);
      // Browsers only name the devices once the camera is allowed.
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter(({ kind }) => kind === "videoinput"));
    } catch (error) {
      closeCamera();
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

  function startRecording() {
    setRecordingSaved(false);
    recorder.start(stream);
  }

  function selectCamera(id) {
    data.selectCamera(id);
    const device = readSaved(deviceKey(id));
    if (stream && device && device !== deviceId) openCamera(id);
  }

  const onResult = useCallback(
    ({ tracks, incidents: started, photo, durationMs }) => {
      setStats({ people: tracks.length, durationMs });
      addIncidents(started, photo);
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
    <main className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6">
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
      <ModelStatus model={model} onRetry={loadModel} />

      {data.status === "ready" && (user || (stream && devices.length > 1)) && (
        <CameraPicker
          cameras={data.cameras}
          cameraId={data.cameraId}
          canSave={Boolean(user)}
          devices={stream ? devices : []}
          deviceId={deviceId}
          disabled={Boolean(draft) || opening || recorder.recording}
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
              Start the camera to detect and track people. The video stays on this device unless you
              record it and press Save.{" "}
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
              {model.worker && stats && <FrameStats stats={stats} backend={model.backend} />}
            </div>
          )}

          {stream && (
            <div className="flex flex-wrap items-center gap-3">
              {recorder.recording ? (
                <button type="button" onClick={recorder.stop} className={videoButton}>
                  Stop recording
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecording}
                  disabled={opening || Boolean(pending)}
                  className={videoButton}
                >
                  Record
                </button>
              )}
              {facing && devices.length > 1 && (
                <button
                  type="button"
                  onClick={() => openCamera(undefined, facing === "user" ? "environment" : "user")}
                  disabled={Boolean(draft) || opening || recorder.recording}
                  className={videoButton}
                >
                  {facing === "user" ? "Use back camera" : "Use front camera"}
                </button>
              )}
              <p className="text-content-muted tabular-nums">
                {recorder.recording
                  ? `Recording ${formatSeconds(recorder.seconds)} of ${formatSeconds(MAX_SECONDS)}`
                  : pending
                    ? "Save or delete your recording to make another."
                    : "Records up to 2 minutes, without sound."}
              </p>
            </div>
          )}
          {recorder.failed && (
            <p role="alert" className="text-danger">
              The recording did not work in this browser. Try again, or use another browser.
            </p>
          )}
          {pending && (
            <RecordingReview
              key={pending.id}
              recording={pending}
              signedIn={Boolean(user)}
              onSaved={() => setRecordingSaved(true)}
            />
          )}
          {recordingSaved && (
            <p role="status">
              Recording saved.{" "}
              <Link
                to="/recordings"
                target={stream ? "_blank" : undefined}
                className="text-accent underline"
              >
                Open your recordings
              </Link>
            </p>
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
