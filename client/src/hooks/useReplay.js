import { useCallback, useEffect, useState } from "react";
import { useMonitorData } from "./useMonitorData.js";
import { useVisionWorker } from "./useVisionWorker.js";

// Plays a video file through live detection. Its alerts are only shown, never saved or emailed,
// because they did not happen now.
export function useReplay(zones) {
  // No user, so nothing is saved, even when someone is signed in.
  const { incidents, addIncidents, hideIncident } = useMonitorData(null);
  const { model, early, loadModel } = useVisionWorker(zones);
  // The video waits for the model, so that nobody in it is missed.
  const [wanted, setWanted] = useState(early);
  const [ended, setEnded] = useState(false);
  const [stats, setStats] = useState(null);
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

  return {
    model,
    loadModel,
    stats,
    incidents,
    hideIncident,
    toggle,
    toggleLabel: ended ? "Play again" : wanted ? "Pause" : "Play",
    // For VideoCanvas.
    video: {
      playing: wanted && Boolean(model.worker),
      worker: model.worker,
      onEnded,
      onBlocked,
      onResult,
    },
  };
}
