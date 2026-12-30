// @vitest-environment node
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { createTracker } from "../src/vision/byteTrack.js";
import { createIncidentRules } from "../src/vision/incidentRules.js";

// Vitest loads packages with import(), which this one breaks. See src/vision/openCv.js.
const cvReady = createRequire(import.meta.url)("@techstark/opencv-js");
const frame = { width: 1000, height: 500 };
const FPS = 8;

let cv;
beforeAll(async () => {
  cv = await cvReady;
}, 60_000);

const zone = (values) => ({
  id: "door",
  name: "Door",
  type: "restricted",
  // The right half of the frame
  points: [
    { x: 0.5, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0.5, y: 1 },
  ],
  thresholdSeconds: 3,
  severity: "high",
  ...values,
});

// A person standing at x, y in pixels.
const person = (trackId, x, y = 400) => ({ trackId, x1: x - 40, y1: y - 200, x2: x + 40, y2: y });
const OUT = 200;
const IN = 700;

// scene(seconds) returns the tracks at that time. Returns [seconds, trackId, zoneId] per incident.
function run(scene, { seconds, zones = [zone()] }) {
  const rules = createIncidentRules({ cv });
  rules.setZones(zones);
  const found = [];
  for (let i = 0; i <= seconds * FPS; i++) {
    for (const incident of rules.update(scene(i / FPS), frame, (i * 1000) / FPS)) {
      found.push([i / FPS, incident.trackId, incident.zoneId]);
    }
  }
  return found;
}

describe("intrusion", () => {
  it("fires once, when the time is up, however long the person stays", () => {
    const found = run((s) => [person(1, s < 2 ? OUT : IN)], { seconds: 120 });
    expect(found).toEqual([[5, 1, "door"]]);
  });

  it("describes the incident", () => {
    const rules = createIncidentRules({ cv });
    rules.setZones([zone()]);
    rules.update([person(4, IN)], frame, 1000);
    rules.update([person(4, IN)], frame, 2500);
    expect(rules.update([person(4, IN)], frame, 4000)).toEqual([
      {
        type: "intrusion",
        zoneId: "door",
        zoneName: "Door",
        severity: "high",
        trackId: 4,
        timestamp: 4000,
      },
    ]);
  });

  it("ignores someone who walks through, or stays outside", () => {
    const scene = (s) => [person(1, s > 2 && s < 4.5 ? IN : OUT), person(2, OUT)];
    expect(run(scene, { seconds: 20 })).toEqual([]);
  });

  it("uses the feet, not the whole box, and counts the frame's edge as inside", () => {
    const lower = zone({ points: zone().points.map(({ x, y }) => ({ x, y: y || 0.9 })) });
    expect(run(() => [person(1, IN, 440)], { seconds: 5, zones: [lower] })).toEqual([]);
    expect(run(() => [person(1, IN, 500)], { seconds: 5, zones: [lower] })).toHaveLength(1);
  });

  it("handles a zone that is not convex", () => {
    const notch = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0.5, 0.2],
      [0, 1],
    ].map(([x, y]) => ({ x, y }));
    const zones = [zone({ points: notch })];
    expect(run(() => [person(1, 500, 400)], { seconds: 5, zones })).toEqual([]);
    expect(run(() => [person(1, 950, 400)], { seconds: 5, zones })).toHaveLength(1);
  });
});

describe("grace period", () => {
  it("keeps counting while someone is briefly undetected", () => {
    const scene = (s) => (s > 1 && s < 2.5 ? [] : [person(1, IN)]);
    expect(run(scene, { seconds: 10 })).toEqual([[3, 1, "door"]]);
  });

  it("does not count time seen outside", () => {
    const scene = (s) => [person(1, s > 1 && s < 3 ? OUT : IN)];
    const [[seconds]] = run(scene, { seconds: 10 });
    expect(seconds).toBeGreaterThanOrEqual(5);
  });

  it("starts again after a longer absence", () => {
    const scene = (s) => (s > 2 && s < 6 ? [] : [person(1, IN)]);
    expect(run(scene, { seconds: 12 })).toEqual([[9, 1, "door"]]);
  });
});

describe("changed track IDs", () => {
  it("carries the timer over to the new ID", () => {
    const scene = (s) => [person(s < 2 ? 1 : 2, IN)];
    expect(run(scene, { seconds: 60 })).toEqual([[3, 2, "door"]]);
  });

  it("does not report again after the ID changes, near or far", () => {
    const near = (s) => [person(1 + Math.floor(s / 5), IN)];
    const far = (s) => [person(1 + Math.floor(s / 5), s % 10 < 5 ? 550 : 950)];
    expect(run(near, { seconds: 60 })).toHaveLength(1);
    expect(run(far, { seconds: 60 })).toHaveLength(1);
  });

  it("does not give a known person someone else's timer", () => {
    // 1 vanishes at the moment 2 walks in from outside.
    const scene = (s) => (s < 2.5 ? [person(1, IN), person(2, OUT)] : [person(2, IN)]);
    const [[seconds]] = run(scene, { seconds: 10 });
    expect(seconds).toBeGreaterThanOrEqual(5.5);
  });
});

describe("cooldown", () => {
  it("groups people who are in the zone together into one incident", () => {
    const scene = (s) => [person(1, IN), person(2, s < 20 ? OUT : 900)];
    expect(run(scene, { seconds: 60 })).toHaveLength(1);
  });

  it("reports a return only after the zone has been clear", () => {
    const visitAgainAt = (start) => (s) => [person(1, s < 5 || s >= start ? IN : OUT)];
    expect(run(visitAgainAt(9), { seconds: 30 })).toHaveLength(1);
    expect(run(visitAgainAt(20), { seconds: 40 })).toEqual([
      [3, 1, "door"],
      [23, 1, "door"],
    ]);
  });

  it("is separate for each zone", () => {
    const zones = [zone(), zone({ id: "safe" })];
    expect(run(() => [person(1, IN)], { seconds: 10, zones })).toEqual([
      [3, 1, "door"],
      [3, 1, "safe"],
    ]);
  });
});

describe("loitering", () => {
  const zones = [zone({ type: "monitored", thresholdSeconds: 60 })];

  it("fires once after a minute", () => {
    expect(run(() => [person(1, IN)], { seconds: 200, zones })).toEqual([[60, 1, "door"]]);
  });

  it("ignores someone who leaves in time", () => {
    expect(run((s) => [person(1, s < 55 ? IN : OUT)], { seconds: 120, zones })).toEqual([]);
  });
});

describe("setZones", () => {
  it("keeps timers when another zone changes, and restarts them when this one does", () => {
    const rules = createIncidentRules({ cv });
    const stand = (ms) => rules.update([person(1, IN)], frame, ms);
    rules.setZones([zone()]);
    stand(0);
    stand(2000);
    rules.setZones([zone(), zone({ id: "other", thresholdSeconds: 100 })]);
    expect(stand(3000)).toHaveLength(1);

    rules.setZones([zone({ thresholdSeconds: 1 })]);
    expect(stand(4000)).toEqual([]);
    expect(stand(5000)).toHaveLength(1);

    rules.setZones([]);
    expect(stand(6000)).toEqual([]);
  });
});

describe("crowding", () => {
  const crowd = zone({ type: "crowd", maxPeople: 2, thresholdSeconds: 10 });
  const people = (count, firstId = 1) =>
    Array.from({ length: count }, (_, i) => person(firstId + i, IN + i * 60));
  const times = (scene, seconds, zones = [crowd]) => run(scene, { seconds, zones }).map(([s]) => s);

  it("fires once, when there have been too many people for long enough", () => {
    const found = run((s) => people(s < 2 ? 2 : 3), { seconds: 120, zones: [crowd] });
    expect(found).toEqual([[12, 3, "door"]]);
  });

  it("allows as many people as the limit, and does not count anyone outside", () => {
    expect(times(() => [...people(2), person(8, OUT), person(9, OUT + 60)], 60)).toEqual([]);
  });

  it("describes the incident", () => {
    const rules = createIncidentRules({ cv });
    rules.setZones([crowd]);
    for (let ms = 0; ms < 10_000; ms += 500) rules.update(people(3), frame, ms);
    expect(rules.update(people(3), frame, 10_000)).toEqual([
      {
        type: "crowding",
        zoneId: "door",
        zoneName: "Door",
        severity: "high",
        trackId: 3,
        timestamp: 10_000,
      },
    ]);
  });

  it("ignores a short crowd, but not someone who is briefly undetected", () => {
    expect(times((s) => people(s < 9 ? 3 : 2), 60)).toEqual([]);
    expect(times((s) => people(s > 4 && s < 6.5 ? 2 : 3), 60)).toEqual([10]);
    const [first] = times((s) => people(s > 4 && s < 8 ? 2 : 3), 60);
    expect(first).toBe(18);
  });

  it("does not count someone twice when their ID changes", () => {
    // Two people, one of them with a new ID every second.
    expect(times((s) => [person(1, IN), person(2 + Math.floor(s), IN + 60)], 60)).toEqual([]);
  });

  it("reports again only after the zone has been clear for 10 seconds", () => {
    // It takes another 10 seconds for a new crowd to count, so use a short limit here.
    const quick = [zone({ type: "crowd", maxPeople: 2, thresholdSeconds: 1 })];
    expect(times((s) => people(s > 5 && s < 10 ? 2 : 3), 30, quick)).toEqual([1]);
    expect(times((s) => people(s > 5 && s < 16 ? 2 : 3), 30, quick)).toEqual([1, 17]);
  });

  it("works beside the other zones", () => {
    const zones = [zone({ id: "restricted" }), { ...crowd, id: "crowd" }];
    const found = run(() => people(3), { seconds: 30, zones }).map(([s, , id]) => [s, id]);
    expect(found).toEqual([
      [3, "restricted"],
      [10, "crowd"],
    ]);
  });
});

describe("with ByteTrack", () => {
  it("creates one alert for one intrusion with flickering detections", () => {
    const tracker = createTracker();
    const rules = createIncidentRules({ cv });
    rules.setZones([zone()]);
    let incidents = 0;
    for (let i = 0; i < 60 * FPS; i++) {
      const hidden = i % 40 > 34 || (i > 200 && i < 225);
      const { x1, y1, x2, y2 } = person(0, Math.min(200 + i * 12, 700) + Math.sin(i) * 5);
      const boxes = hidden ? [] : [{ x1, y1, x2, y2, score: i % 7 ? 0.8 : 0.3 }];
      const ms = (i * 1000) / FPS;
      incidents += rules.update(tracker.update(boxes, ms), frame, ms).length;
    }
    expect(incidents).toBe(1);
  });
});
