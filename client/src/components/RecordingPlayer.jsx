import { useEffect, useState } from "react";
import api from "../api/axios.js";
import { useMonitorData } from "../hooks/useMonitorData.js";
import { useReplay } from "../hooks/useReplay.js";
import ErrorState from "./ErrorState.jsx";
import ModelStatus from "./ModelStatus.jsx";
import ReplayView from "./ReplayView.jsx";
import SelectField from "./SelectField.jsx";

const buttonStyle = "cursor-pointer rounded-md px-4 py-2 font-medium";

// Plays a saved recording with the zones of one of the user's cameras. Give it a key, so that
// each recording starts with a fresh tracker.
export default function RecordingPlayer({ user, recording, name, onClose }) {
  const zoneData = useMonitorData(user);
  const replay = useReplay(zoneData.zones);
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/recordings/${recording.id}/video`)
      .then(({ data }) => !cancelled && setUrl(data.url))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [recording.id, attempt]);

  // The link only works for a few minutes, so ask for a new one.
  function retry() {
    setFailed(false);
    setUrl(null);
    setAttempt((n) => n + 1);
  }

  return (
    <section aria-labelledby="player-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="player-title" className="text-lg font-semibold">
          {name}
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          {zoneData.cameras.length > 1 && (
            <SelectField
              label="Zones from"
              value={zoneData.cameraId}
              options={Object.fromEntries(
                zoneData.cameras.map((camera) => [camera.id, camera.name]),
              )}
              onChange={zoneData.selectCamera}
            />
          )}
          <button
            type="button"
            onClick={replay.toggle}
            disabled={!url || failed}
            className={`${buttonStyle} bg-accent text-on-accent hover:opacity-90 disabled:cursor-default disabled:opacity-60`}
          >
            {replay.toggleLabel}
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`${buttonStyle} border border-edge hover:border-content-muted`}
          >
            Close
          </button>
        </div>
      </div>
      {failed && (
        <ErrorState
          title="The recording could not be played"
          message="Check your internet connection, then try again."
          onRetry={retry}
        />
      )}
      {zoneData.status === "error" && (
        <ErrorState
          title="Your zones could not be loaded"
          message="Check your internet connection, then try again."
          onRetry={zoneData.reload}
        />
      )}
      <ModelStatus model={replay.model} onRetry={replay.loadModel} />
      {url && !failed && (
        <ReplayView
          replay={replay}
          zoneData={zoneData}
          src={url}
          label={name}
          onError={() => setFailed(true)}
        />
      )}
    </section>
  );
}
