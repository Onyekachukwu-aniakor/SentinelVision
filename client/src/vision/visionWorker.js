import * as ort from "onnxruntime-web/webgpu";
import runtimeModuleUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url";
import runtimeWasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import { createTracker } from "./byteTrack.js";
import { createDetector } from "./detector.js";
import { createIncidentRules } from "./incidentRules.js";

// Approximate download sizes in bytes, used only for the loading bar. The server
// may compress files, and then the browser cannot tell us the real total.
const OPENCV_SIZE = 13_300_000;
const RUNTIME_SIZE = 28_700_000;
const MODEL_SIZE = 10_700_000;
const TOTAL_SIZE = OPENCV_SIZE + RUNTIME_SIZE + MODEL_SIZE;

let detector = null;
let rules = null;
const tracker = createTracker();
let canvas = null;
let context = null;

// The page sends errors to Sentry, because this worker has no connection to it.
// OpenCV and the runtime can throw plain numbers.
function describe(error, step) {
  return {
    step,
    error: error instanceof Error ? error : new Error(`${step} failed: ${error}`),
    debugIds: self._sentryDebugIds,
  };
}

// Downloads each file once, so falling back to WASM does not download the model again.
function createLoader(onBytes) {
  const files = new Map();

  async function download(url) {
    const response = await fetch(url);
    // A missing file can come back as the app's index.html with status 200.
    if (!response.ok || response.headers.get("content-type")?.includes("text/html")) {
      throw new Error(`Could not download ${url} (status ${response.status})`);
    }

    const chunks = [];
    let length = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      length += value.length;
      onBytes(value.length);
    }

    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }

  return (url) => {
    if (!files.has(url)) files.set(url, download(url));
    return files.get(url);
  };
}

async function loadOpenCv() {
  const openCv = await import("./openCv.js");
  return openCv.loadOpenCv();
}

async function hasWebGpu() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    // A fallback adapter emulates the GPU on the CPU, which is slower than WASM.
    return Boolean(adapter) && !adapter.info?.isFallbackAdapter;
  } catch {
    return false;
  }
}

async function init({ modelUrl, labelsUrl, classes, scoreThreshold }) {
  let loaded = 0;
  let lastPercent = -1;
  const onBytes = (count) => {
    loaded += count;
    const percent = Math.min(95, Math.floor((loaded / TOTAL_SIZE) * 95));
    if (percent === lastPercent) return;
    lastPercent = percent;
    postMessage({ type: "progress", percent });
  };
  const loadFile = createLoader(onBytes);

  const [cv, runtime, webGpu] = await Promise.all([
    loadOpenCv().then((module) => {
      onBytes(OPENCV_SIZE);
      return module;
    }),
    loadFile(runtimeWasmUrl),
    hasWebGpu(),
    loadFile(modelUrl),
  ]);
  postMessage({ type: "progress", percent: 95 });

  // A separate module file, so the runtime's threads do not load this worker again.
  ort.env.wasm.wasmPaths = { mjs: new URL(runtimeModuleUrl, self.location.origin).href };
  ort.env.wasm.wasmBinary = runtime;

  const start = async (backend) => {
    const next = await createDetector({
      cv,
      ort,
      modelUrl,
      labelsUrl,
      loadFile,
      classes,
      scoreThreshold,
      executionProviders: [backend],
    });
    // The first run compiles GPU shaders and shows whether the backend really works.
    await next.detect(new ImageData(640, 640));
    return next;
  };

  let backend = webGpu ? "webgpu" : "wasm";
  try {
    detector = await start(backend);
  } catch (error) {
    if (backend === "wasm") throw error;
    console.warn("WebGPU failed, using WASM instead:", error);
    postMessage({ type: "warning", ...describe(error, "webgpu") });
    backend = "wasm";
    detector = await start(backend);
  }
  rules = createIncidentRules({ cv });
  postMessage({ type: "ready", backend });
}

// A photo of the frame that raised an incident. The incident matters more, so this never throws.
async function takePhoto() {
  try {
    return await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  } catch (error) {
    console.error("Could not make the photo:", error);
    postMessage({ type: "warning", ...describe(error, "photo") });
    return null;
  }
}

async function processFrame({ bitmap, timestamp }) {
  const started = performance.now();
  const { width, height } = bitmap;
  if (canvas?.width !== width || canvas?.height !== height) {
    canvas = new OffscreenCanvas(width, height);
    context = canvas.getContext("2d", { willReadFrequently: true });
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();

  const detections = await detector.detect(context.getImageData(0, 0, width, height));
  const tracks = tracker.update(detections, timestamp);
  const incidents = rules.update(tracks, { width, height }, timestamp);
  postMessage({
    type: "result",
    tracks,
    incidents,
    photo: incidents.length ? await takePhoto() : null,
    width,
    height,
    timestamp,
    durationMs: performance.now() - started,
  });
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "init") await init(data);
    else if (data.type === "zones") rules.setZones(data.zones);
    else if (data.type === "frame") await processFrame(data);
  } catch (error) {
    console.error(error);
    const step = data.type === "init" ? "load" : "detect";
    postMessage({ type: "error", ...describe(error, step) });
  }
};
