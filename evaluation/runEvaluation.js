// Plays the labelled clips through the app's own detection, tracking and rules, and scores the
// alerts against labels.json. Run `npm install` here and in client/ first.
//   node runEvaluation.js [part of a clip's name]
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import path from "node:path";
import ffmpeg from "ffmpeg-static";
import { createTracker } from "../client/src/vision/byteTrack.js";
import { createDetector } from "../client/src/vision/detector.js";
import { createIncidentRules } from "../client/src/vision/incidentRules.js";
import { scoreZone, summarise } from "./scoring.js";

const HERE = import.meta.dirname;
// The app handles about 3 to 9 frames a second, depending on the computer. Each clip is read at
// the first rate, and played again with half of those frames.
const FAST = 6;
const RATES = [FAST, FAST / 2];
const CLIPS_AT_ONCE = Math.max(1, Math.floor(availableParallelism() / 4));

const fromClient = createRequire(path.join(HERE, "../client/package.json"));
const cv = await fromClient("@techstark/opencv-js");
const ort = fromClient("onnxruntime-node");

const { clips } = JSON.parse(await readFile(path.join(HERE, "labels.json")));
const chosen = clips.filter(({ file }) => file.includes(process.argv[2] ?? ""));

// Hands over one frame at a time, and waits for it to be handled before reading on.
async function readFrames(clip, onFrame) {
  const { width, height } = clip;
  const args = ["-v", "error", "-i", path.join(HERE, clip.file), "-vf", `fps=${FAST}`];
  const decoder = spawn(ffmpeg, [...args, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const closed = new Promise((resolve, reject) => {
    decoder.on("error", reject);
    decoder.on("close", resolve);
  });

  const frame = new Uint8ClampedArray(width * height * 4);
  let filled = 0;
  let count = 0;
  for await (const chunk of decoder.stdout) {
    for (let offset = 0; offset < chunk.length; ) {
      const part = chunk.subarray(offset, offset + frame.length - filled);
      frame.set(part, filled);
      filled += part.length;
      offset += part.length;
      if (filled < frame.length) continue;
      await onFrame({ data: frame, width, height }, count);
      count += 1;
      filled = 0;
    }
  }
  if ((await closed) !== 0 || filled || !count) throw new Error(`Could not read ${clip.file}`);
  return count;
}

function findAlerts(clip, frames, step) {
  const tracker = createTracker();
  const rules = createIncidentRules({ cv });
  rules.setZones(clip.zones.map(({ visits, ...zone }) => ({ ...zone, id: zone.name })));
  const alerts = [];
  for (let i = 0; i < frames.length; i += step) {
    const timestamp = (i / FAST) * 1000;
    alerts.push(...rules.update(tracker.update(frames[i], timestamp), clip, timestamp));
  }
  rules.setZones([]);
  return alerts;
}

// Without these settings, every clip would try to use the whole processor.
const createSession = (model, options) =>
  ort.InferenceSession.create(model, {
    ...options,
    intraOpNumThreads: 4,
    extra: { session: { intra_op: { allow_spinning: "0" } } },
  });

async function evaluate(clip) {
  const detector = await createDetector({
    cv,
    ort: { ...ort, InferenceSession: { create: createSession } },
    modelUrl: "yolo11n.onnx",
    labelsUrl: "yolo11n.labels.json",
    loadFile: (name) => readFile(path.join(HERE, "../client/public", name)),
    executionProviders: ["cpu"],
    // The same settings as useVisionWorker.js.
    classes: ["person"],
    scoreThreshold: 0.1,
  });
  const frames = [];
  const count = await readFrames(clip, async (frame, i) => {
    frames[i] = await detector.detect(frame);
  });
  await detector.release();

  return RATES.map((rate) => {
    const alerts = findAlerts(clip, frames, FAST / rate);
    const zones = clip.zones.map((zone) => ({
      zone,
      score: scoreZone(
        zone,
        alerts.filter(({ zoneId }) => zoneId === zone.name).map(({ timestamp }) => timestamp / 1000),
      ),
    }));
    return { clip, seconds: count / FAST, zones };
  });
}

const results = [];
const waiting = [...chosen.entries()];
await Promise.all(
  Array.from({ length: CLIPS_AT_ONCE }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      results[next[0]] = await evaluate(next[1]);
      console.error(`Finished ${next[1].file}`);
    }
  }),
);

const percent = (value) => (value === null ? "-" : `${(value * 100).toFixed(1)}%`);
const number = (value) => value?.toFixed(1) ?? "-";
const row = (name, seconds, zones) => {
  const s = summarise(zones.map(({ score }) => score), seconds / 3600);
  return {
    "": name,
    minutes: number(seconds / 60),
    incidents: s.incidents,
    correct: s.correct,
    missed: s.missed,
    "false alarms": s.falseAlarms,
    unsure: s.unsure,
    precision: percent(s.precision),
    recall: percent(s.recall),
    "false alarms/hour": number(s.falseAlarmsPerHour),
    "median delay (s)": number(s.medianDelay),
  };
};

RATES.forEach((rate, i) => {
  const runs = results.map((clipRuns) => clipRuns[i]);
  const seconds = runs.reduce((total, run) => total + run.seconds, 0);
  const zones = runs.flatMap((run) => run.zones);
  console.log(`\n${rate} frames a second`);
  console.table([
    ...runs.map((run) => row(path.basename(run.clip.file), run.seconds, run.zones)),
    ...["restricted", "monitored", "crowd"].map((type) =>
      row(`all ${type} zones`, seconds, zones.filter(({ zone }) => zone.type === type)),
    ),
    row("everything", seconds, zones),
  ]);
  for (const { clip, zones: scored } of runs) {
    for (const { zone, score } of scored) {
      const at = (times) => times.map((time) => `${time.toFixed(1)} s`).join(", ");
      const name = `${path.basename(clip.file)}, ${zone.name}`;
      if (score.missed.length) console.log(`Missed in ${name}: ${at(score.missed)}`);
      if (score.falseAlarms.length) console.log(`False in ${name}: ${at(score.falseAlarms)}`);
    }
  }
});
