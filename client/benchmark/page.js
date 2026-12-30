// Takes frames from the demo video, has the worker time them on each backend, and shows a table.
// Only for development: `npm run dev`, then open /benchmark/. It is not part of the built site.
const FRAMES = 50;
const FIRST_SECOND = 10;
const STEP_SECONDS = 0.25;
// Each backend goes first once, so a computer that slows down as it warms up treats both alike.
const ROUNDS = ["webgpu", "wasm", "wasm", "webgpu"];

const button = document.querySelector("button");
const output = document.querySelector("pre");
const show = (text) => (output.textContent = text);

async function readFrames() {
  const video = document.createElement("video");
  video.muted = true;
  video.src = "/demo.mp4";
  await new Promise((resolve, reject) => {
    video.onloadeddata = resolve;
    video.onerror = () => reject(new Error("Could not load the demo video"));
  });
  const frames = [];
  for (let i = 0; i < FRAMES; i++) {
    const seconds = FIRST_SECOND + i * STEP_SECONDS;
    await new Promise((resolve) => {
      video.onseeked = resolve;
      video.currentTime = seconds;
    });
    frames.push({ bitmap: await createImageBitmap(video), timestamp: seconds * 1000 });
  }
  return frames;
}

// A new worker each time, so no round is helped or slowed by the one before.
function timeRound(backend, frames) {
  const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.error ? reject(new Error(data.error)) : resolve(data));
    worker.onerror = (event) => reject(new Error(event.message || "The worker could not start"));
    worker.postMessage({ backend, frames });
  }).finally(() => worker.terminate());
}

function percentile(values, share) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.round((sorted.length - 1) * share)];
}

async function run() {
  show("Reading frames...");
  const frames = await readFrames();
  const rounds = [];
  for (const [i, backend] of ROUNDS.entries()) {
    show(`Round ${i + 1} of ${ROUNDS.length}: ${backend}...`);
    rounds.push({ backend, ...(await timeRound(backend, frames)) });
  }

  const summary = { frames: FRAMES, size: `${frames[0].bitmap.width}x${frames[0].bitmap.height}` };
  for (const backend of new Set(ROUNDS)) {
    const own = rounds.filter((round) => round.backend === backend);
    const times = own.flatMap((round) => round.times);
    const median = Object.fromEntries(
      Object.keys(times[0]).map((stage) => [
        stage,
        Number(percentile(times.map((time) => time[stage]), 0.5).toFixed(2)),
      ]),
    );
    summary[backend] = {
      hardware: own[0].hardware,
      medianMs: median,
      slowestTwentiethMs: Math.round(percentile(times.map(({ total }) => total), 0.95)),
      framesPerSecond: Number((1000 / median.total).toFixed(1)),
      roundMediansMs: own.map((round) =>
        Math.round(percentile(round.times.map(({ total }) => total), 0.5)),
      ),
      startSeconds: own.map((round) => Number((round.startMs / 1000).toFixed(1))),
      peopleFound: own.map((round) => round.people),
      alerts: own.map((round) => round.alerts),
    };
  }
  return summary;
}

button.onclick = async () => {
  button.disabled = true;
  try {
    show(JSON.stringify(await run(), null, 2));
    output.dataset.done = "yes";
  } catch (error) {
    show(`Failed: ${error.message}`);
    output.dataset.done = "failed";
  }
  button.disabled = false;
};
