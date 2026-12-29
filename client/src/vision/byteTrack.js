// ByteTrack: links each frame's boxes to the previous ones, so a person keeps one ID.
// Follows the Ultralytics version, but works in milliseconds instead of frames,
// because the app's frame rate changes with the device.
import { iou } from "./detector.js";

// The motion model's noise values were tuned for video at 30 frames per second.
const FRAME_MS = 1000 / 30;
const POSITION_NOISE = 1 / 20;
const VELOCITY_NOISE = 1 / 160;

const LOW_SCORE_MATCH = 0.5;
const NEW_TRACK_MATCH = 0.7;
const DUPLICATE_IOU = 0.85;

/**
 * Kalman filter for a box's centre, aspect ratio and height, moving at a steady speed.
 * The four values never affect each other, so each has its own small filter:
 * value, speed, and the covariance (varValue, covariance, varSpeed).
 */
function measure({ x1, y1, x2, y2 }) {
  return [(x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1) / (y2 - y1), y2 - y1];
}

// Noise grows with the size of the box, except for the aspect ratio (index 2).
const positionNoise = (height, i, aspect) => (i === 2 ? aspect : POSITION_NOISE * height) ** 2;
const velocityNoise = (height, i) => (i === 2 ? 1e-5 : VELOCITY_NOISE * height) ** 2;

function startMotion(box) {
  const values = measure(box);
  const height = values[3];
  return values.map((value, i) => ({
    value,
    speed: 0,
    varValue: positionNoise(height, i, 1e-2) * (i === 2 ? 1 : 4),
    covariance: 0,
    varSpeed: velocityNoise(height, i) * (i === 2 ? 1 : 100),
  }));
}

function predictMotion(motion, frames) {
  const height = motion[3].value;
  motion.forEach((m, i) => {
    m.value += m.speed * frames;
    m.varValue +=
      2 * frames * m.covariance +
      frames ** 2 * m.varSpeed +
      frames * positionNoise(height, i, 1e-2);
    m.covariance += frames * m.varSpeed;
    m.varSpeed += frames * velocityNoise(height, i);
  });
}

function correctMotion(motion, box) {
  const height = motion[3].value;
  const measured = measure(box);
  motion.forEach((m, i) => {
    const total = m.varValue + positionNoise(height, i, 1e-1);
    const valueGain = m.varValue / total;
    const speedGain = m.covariance / total;
    const error = measured[i] - m.value;

    m.value += valueGain * error;
    m.speed += speedGain * error;
    m.varSpeed -= speedGain * m.covariance;
    m.covariance -= valueGain * m.covariance;
    m.varValue -= valueGain * m.varValue;
  });
}

function motionBox([x, y, aspect, height]) {
  const halfWidth = (aspect.value * height.value) / 2;
  const halfHeight = height.value / 2;
  return {
    x1: x.value - halfWidth,
    y1: y.value - halfHeight,
    x2: x.value + halfWidth,
    y2: y.value + halfHeight,
  };
}

// Hungarian algorithm: the cheapest one-to-one pairing. Returns [row, column] pairs.
export function assign(costs) {
  const rows = costs.length;
  const columns = costs[0]?.length ?? 0;
  if (!rows || !columns) return [];
  if (rows > columns) {
    const flipped = Array.from({ length: columns }, (_, c) => costs.map((row) => row[c]));
    return assign(flipped).map(([c, r]) => [r, c]);
  }

  // Index 0 is a placeholder, so rows and columns count from 1 here.
  const rowPrice = new Array(rows + 1).fill(0);
  const columnPrice = new Array(columns + 1).fill(0);
  const rowOf = new Array(columns + 1).fill(0);

  for (let row = 1; row <= rows; row++) {
    const cheapest = new Array(columns + 1).fill(Infinity);
    const previous = new Array(columns + 1).fill(0);
    const visited = new Array(columns + 1).fill(false);
    let column = 0;
    rowOf[0] = row;

    do {
      visited[column] = true;
      const current = rowOf[column];
      let step = Infinity;
      let next = 0;
      for (let c = 1; c <= columns; c++) {
        if (visited[c]) continue;
        const cost = costs[current - 1][c - 1] - rowPrice[current] - columnPrice[c];
        if (cost < cheapest[c]) {
          cheapest[c] = cost;
          previous[c] = column;
        }
        if (cheapest[c] < step) {
          step = cheapest[c];
          next = c;
        }
      }
      for (let c = 0; c <= columns; c++) {
        if (visited[c]) {
          rowPrice[rowOf[c]] += step;
          columnPrice[c] -= step;
        } else {
          cheapest[c] -= step;
        }
      }
      column = next;
    } while (rowOf[column] !== 0);

    while (column) {
      rowOf[column] = rowOf[previous[column]];
      column = previous[column];
    }
  }

  return rowOf.flatMap((row, c) => (c && row ? [[row - 1, c - 1]] : []));
}

// Pairs tracks with detections, ignoring pairs that cost more than maxCost.
function match(tracks, detections, maxCost, cost) {
  // Every pair over the limit costs the same, so none of them can sway the result.
  const limit = maxCost + 1e-9;
  const costs = tracks.map((track) => {
    const box = motionBox(track.motion);
    return detections.map((detection) => Math.min(cost(iou(box, detection), detection), limit));
  });
  const pairs = assign(costs).filter(([t, d]) => costs[t][d] <= maxCost);
  const usedTracks = new Set(pairs.map(([t]) => t));
  const usedDetections = new Set(pairs.map(([, d]) => d));

  return {
    pairs: pairs.map(([t, d]) => [tracks[t], detections[d]]),
    tracks: tracks.filter((_, t) => !usedTracks.has(t)),
    detections: detections.filter((_, d) => !usedDetections.has(d)),
  };
}

const overlapCost = (overlap) => 1 - overlap;
const overlapAndScoreCost = (overlap, { score }) => 1 - overlap * score;

/**
 * update(detections, timestamp) takes one frame's boxes and its time in milliseconds, and
 * returns the boxes that belong to a confirmed track, each with a trackId.
 *
 * predictNewTracks lets a new track learn its speed from its second sighting. The original
 * waits for the third, which loses walking people when only a few frames arrive per second.
 */
export function createTracker({
  highThreshold = 0.4,
  lowThreshold = 0.1,
  newTrackThreshold = 0.4,
  matchCost = 0.8,
  maxLostMs = 2000,
  predictNewTracks = true,
} = {}) {
  let tracks = [];
  let lastId = 0;
  let lastTimestamp = null;

  function update(detections, timestamp) {
    const firstFrame = lastTimestamp === null;
    const frames = firstFrame ? 0 : Math.max(0, timestamp - lastTimestamp) / FRAME_MS;
    lastTimestamp = timestamp;

    const boxes = detections.filter((d) => d.x2 > d.x1 && d.y2 > d.y1);
    const high = boxes.filter((d) => d.score >= highThreshold);
    const low = boxes.filter((d) => d.score > lowThreshold && d.score < highThreshold);

    tracks = tracks.filter((track) => timestamp - track.lastSeen <= maxLostMs);
    const known = tracks.filter((track) => track.state !== "new");
    const unconfirmed = tracks.filter((track) => track.state === "new");
    for (const track of predictNewTracks ? tracks : known) {
      // Someone out of sight should not keep growing or shrinking.
      if (track.state === "lost") track.motion[3].speed = 0;
      predictMotion(track.motion, frames);
    }

    const follow = ([track, detection]) => {
      correctMotion(track.motion, detection);
      track.id ??= ++lastId;
      track.state = "tracked";
      track.lastSeen = timestamp;
      track.detection = detection;
    };

    // 1. Confident boxes, against everyone known, including people out of sight.
    const first = match(known, high, matchCost, overlapAndScoreCost);
    first.pairs.forEach(follow);

    // 2. Weak boxes, often people partly hidden, against those visible a moment ago.
    const visible = first.tracks.filter((track) => track.state === "tracked");
    const second = match(visible, low, LOW_SCORE_MATCH, overlapCost);
    second.pairs.forEach(follow);
    for (const track of second.tracks) track.state = "lost";

    // 3. A new person needs a second sighting, which filters out one-frame mistakes.
    const third = match(unconfirmed, first.detections, NEW_TRACK_MATCH, overlapAndScoreCost);
    third.pairs.forEach(follow);
    const rejected = new Set(third.tracks);
    tracks = tracks.filter((track) => !rejected.has(track));

    for (const detection of third.detections) {
      if (detection.score < newTrackThreshold) continue;
      tracks.push({
        id: firstFrame ? ++lastId : null,
        state: firstFrame ? "tracked" : "new",
        motion: startMotion(detection),
        firstSeen: timestamp,
        lastSeen: timestamp,
        detection,
      });
    }

    removeDuplicates();
    return tracks
      .filter((track) => track.state === "tracked")
      .map((track) => ({ ...track.detection, trackId: track.id }));
  }

  // When a visible and a lost track cover the same place, only the older one stays.
  function removeDuplicates() {
    const duplicates = new Set();
    const lost = tracks.filter((track) => track.state === "lost");
    for (const track of tracks) {
      if (track.state === "lost") continue;
      for (const other of lost) {
        if (iou(motionBox(track.motion), motionBox(other.motion)) <= DUPLICATE_IOU) continue;
        const age = track.lastSeen - track.firstSeen;
        const otherAge = other.lastSeen - other.firstSeen;
        duplicates.add(age > otherAge ? other : track);
      }
    }
    tracks = tracks.filter((track) => !duplicates.has(track));
  }

  return { update };
}
