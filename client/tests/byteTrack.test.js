// @vitest-environment node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assign, createTracker } from "../src/vision/byteTrack.js";

const person = (name, x, { score = 0.9, y = 200, width = 80, height = 200 } = {}) => ({
  name,
  score,
  x1: x,
  y1: y,
  x2: x + width,
  y2: y + height,
});

// Runs scene(ms) at a steady rate and returns every ID each named person was given.
function track(scene, { seconds, fps, options }) {
  const tracker = createTracker(options);
  const ids = {};
  for (let i = 0; i <= seconds * fps; i++) {
    const ms = (i * 1000) / fps;
    for (const { name, trackId } of tracker.update(scene(ms), ms)) {
      (ids[name] ??= new Set()).add(trackId);
    }
  }
  return Object.fromEntries(Object.entries(ids).map(([name, set]) => [name, [...set]]));
}

describe("assign", () => {
  it("finds the cheapest total, not the cheapest first pair", () => {
    expect(assign([[1, 2], [1, 9]])).toEqual(expect.arrayContaining([[0, 1], [1, 0]]));
  });

  it("copes with more rows than columns, and with nothing to pair", () => {
    expect(assign([[5], [1], [3]])).toEqual([[1, 0]]);
    expect(assign([])).toEqual([]);
    expect(assign([[], []])).toEqual([]);
  });
});

describe("tracker compared with Ultralytics in Python", () => {
  it("gives every box the same identity", async () => {
    const file = path.join(import.meta.dirname, "fixtures/tracks.json");
    const frames = JSON.parse(await readFile(file, "utf8"));
    // Ultralytics keeps lost tracks for 30 frames after the one that lost them.
    const tracker = createTracker({ maxLostMs: 1050, predictNewTracks: false });
    const toPython = new Map();

    frames.forEach((frame, i) => {
      const boxes = frame.map(([x1, y1, x2, y2, score, id]) => ({ x1, y1, x2, y2, score, id }));
      const tracked = tracker.update(boxes, (i * 1000) / 30);

      expect(tracked).toHaveLength(boxes.filter(({ id }) => id !== null).length);
      for (const { trackId, id } of tracked) {
        // Python also uses up numbers on rejected tracks, so the numbers differ, not the people.
        if (!toPython.has(trackId)) toPython.set(trackId, id);
        expect(id, `frame ${i}`).toBe(toPython.get(trackId));
      }
    });
    expect(new Set(toPython.values()).size).toBe(toPython.size);
  });
});

// WebGPU handles roughly 8 frames a second on the development PC, and WASM roughly 3.
describe.each([30, 8, 3])("tracker at %i frames per second", (fps) => {
  it("keeps IDs when two people cross and one is partly hidden", () => {
    const scene = (ms) => {
      const front = 100 + ms * 0.08;
      const back = 580 - ms * 0.08;
      const hidden = Math.abs(front - back) < 60;
      const people = [person("front", front, { y: 220 })];
      people.push(person("back", back, { score: hidden ? 0.2 : 0.8 }));
      return people;
    };
    expect(track(scene, { seconds: 6, fps })).toEqual({ front: [1], back: [2] });
  });

  it("keeps the ID of someone hidden for a second while walking", () => {
    const scene = (ms) => (ms > 2000 && ms < 3000 ? [] : [person("walker", 50 + ms * 0.08)]);
    expect(track(scene, { seconds: 5, fps })).toEqual({ walker: [1] });
  });

  it("gives a new ID after a long absence", () => {
    const scene = (ms) => (ms > 1500 && ms < 5000 ? [] : [person("visitor", 100)]);
    expect(track(scene, { seconds: 7, fps })).toEqual({ visitor: [1, 2] });
  });
});

describe("tracker", () => {
  it("ignores a box that appears once, without using up an ID", () => {
    const tracker = createTracker();
    tracker.update([person("a", 100)], 0);
    expect(tracker.update([person("a", 100), person("ghost", 500)], 100)).toHaveLength(1);
    tracker.update([person("a", 100)], 200);
    tracker.update([person("a", 100), person("b", 800)], 300);

    const result = tracker.update([person("a", 100), person("b", 800)], 400);
    expect(result.map(({ name, trackId }) => [name, trackId])).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
  });

  it("never starts a track from weak boxes", () => {
    const scene = () => [person("shadow", 100, { score: 0.3 })];
    expect(track(scene, { seconds: 2, fps: 8 })).toEqual({});
  });

  it("copes with empty frames, empty boxes and repeated timestamps", () => {
    const tracker = createTracker();
    expect(tracker.update([], 0)).toEqual([]);
    expect(tracker.update([person("flat", 10, { height: 0 })], 0)).toEqual([]);
    tracker.update([person("a", 100)], 100);
    expect(tracker.update([person("a", 100)], 100)).toHaveLength(1);
  });
});
