import { useCallback, useEffect, useRef, useState } from "react";
import { reportError } from "../utils/reportError.js";

const MODEL = {
  modelUrl: "/yolo11n.onnx",
  labelsUrl: "/yolo11n.labels.json",
  classes: ["person"],
  // Low on purpose: ByteTrack uses weak boxes to follow people who are partly hidden.
  scoreThreshold: 0.1,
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

const IDLE_MODEL = { status: "idle", percent: 0, backend: null, error: null, worker: null };

// Runs the vision worker and gives it the zones. The download starts with the page, to be ready
// sooner, unless the browser is saving data. Then `early` is false, and it starts with `loadModel`.
export function useVisionWorker(zones) {
  const [early] = useState(() => !navigator.connection?.saveData);
  const [model, setModel] = useState({ ...IDLE_MODEL, status: early ? "loading" : "idle" });
  const workerRef = useRef(null);

  const startWorker = useCallback(() => {
    const worker = new Worker(new URL("../vision/visionWorker.js", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;

    const report = ({ error, step, debugIds }, level) =>
      reportError(error, { level, debugIds, tags: { vision: step } });
    const fail = (step) => {
      worker.terminate();
      workerRef.current = null;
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
  }, []);

  useEffect(() => {
    if (early) startWorker();
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [early, startWorker]);

  // `model.worker` is null until the worker is ready for messages.
  useEffect(() => {
    model.worker?.postMessage({ type: "zones", zones });
  }, [model.worker, zones]);

  function loadModel() {
    if (workerRef.current) return;
    setModel({ ...IDLE_MODEL, status: "loading" });
    startWorker();
  }

  return { model, early, loadModel };
}
