import * as ort from "onnxruntime-web/webgpu";
import runtimeModuleUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url";
import runtimeWasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import { createTracker } from "../src/vision/byteTrack.js";
import { createDetector } from "../src/vision/detector.js";
import { createIncidentRules } from "../src/vision/incidentRules.js";
import { loadOpenCv } from "../src/vision/openCv.js";
import { DEMO_ZONES } from "../src/utils/demoZones.js";

const WARM_UP = 5;
const now = () => performance.now();
const loadFile = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());

// Notes when the model starts and stops, which is between the detector's own two steps.
let modelStarted = 0;
let modelEnded = 0;
const timedOrt = {
  Tensor: ort.Tensor,
  InferenceSession: {
    async create(...args) {
      const session = await ort.InferenceSession.create(...args);
      return {
        inputNames: session.inputNames,
        outputNames: session.outputNames,
        release: () => session.release(),
        async run(input) {
          modelStarted = now();
          const result = await session.run(input);
          modelEnded = now();
          return result;
        },
      };
    },
  },
};

async function describeHardware(backend) {
  if (backend === "wasm") {
    const threads = ort.env.wasm.numThreads;
    return `${threads} threads, ${self.crossOriginIsolated ? "isolated" : "not isolated"}`;
  }
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error("This browser has no WebGPU");
  if (adapter.info.isFallbackAdapter) throw new Error("WebGPU is only emulated here");
  return `${adapter.info.vendor} ${adapter.info.architecture}`;
}

async function measure({ backend, frames }) {
  // The same settings as visionWorker.js and useVisionWorker.js.
  ort.env.wasm.wasmPaths = { mjs: new URL(runtimeModuleUrl, self.location.origin).href };
  const [cv, runtime] = await Promise.all([loadOpenCv(), loadFile(runtimeWasmUrl)]);
  ort.env.wasm.wasmBinary = runtime;
  const model = await loadFile("/yolo11n.onnx");
  const labels = await loadFile("/yolo11n.labels.json");

  const startedAt = now();
  const detector = await createDetector({
    cv,
    ort: timedOrt,
    modelUrl: "model",
    labelsUrl: "labels",
    loadFile: async (name) => (name === "model" ? model : labels),
    classes: ["person"],
    scoreThreshold: 0.1,
    executionProviders: [backend],
  });
  await detector.detect(new ImageData(640, 640));
  const startMs = now() - startedAt;

  const { width, height } = frames[0].bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const read = ({ bitmap }) => {
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, width, height);
  };
  for (const frame of frames.slice(0, WARM_UP)) await detector.detect(read(frame));

  const tracker = createTracker();
  const rules = createIncidentRules({ cv });
  rules.setZones(DEMO_ZONES);
  const times = [];
  let people = 0;
  let alerts = 0;
  for (const frame of frames) {
    const start = now();
    const image = read(frame);
    const detecting = now();
    const detections = await detector.detect(image);
    const tracking = now();
    const tracks = tracker.update(detections, frame.timestamp);
    const checking = now();
    alerts += rules.update(tracks, { width, height }, frame.timestamp).length;
    const end = now();
    people += tracks.length;
    times.push({
      readFrame: detecting - start,
      prepare: modelStarted - detecting,
      yolo: modelEnded - modelStarted,
      readBoxes: tracking - modelEnded,
      byteTrack: checking - tracking,
      rules: end - checking,
      total: end - start,
    });
  }
  return { times, startMs, people, alerts, hardware: await describeHardware(backend) };
}

self.onmessage = async ({ data }) => {
  try {
    postMessage(await measure(data));
  } catch (error) {
    postMessage({ error: String(error?.message ?? error) });
  }
};
