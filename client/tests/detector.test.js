// @vitest-environment node
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import * as ort from "onnxruntime-node";
import { PNG } from "pngjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDetector, letterboxGeometry, nonMaxSuppression } from "../src/vision/detector.js";

// Vitest loads packages with import(), which this one breaks. See src/vision/openCv.js.
const cvReady = createRequire(import.meta.url)("@techstark/opencv-js");

const read = (file) => readFile(path.join(import.meta.dirname, file));
const fixtureFrame = async (name) => {
  const { data, width, height } = PNG.sync.read(await read(`fixtures/${name}.png`));
  return { data: new Uint8ClampedArray(data), width, height };
};
const modelOptions = {
  ort,
  modelUrl: "../public/yolo11n.onnx",
  labelsUrl: "../public/yolo11n.labels.json",
  loadFile: read,
  executionProviders: ["cpu"],
};

describe("letterboxGeometry", () => {
  it("pads a wide frame above and below", () => {
    expect(letterboxGeometry(1280, 720)).toEqual({
      scale: 0.5,
      newWidth: 640,
      newHeight: 360,
      left: 0,
      right: 0,
      top: 140,
      bottom: 140,
    });
  });

  it.each([
    [1279, 719],
    [333, 777],
    [641, 480],
    [1, 1000],
  ])("fills the model's input size exactly for %i×%i", (width, height) => {
    const g = letterboxGeometry(width, height);
    expect(g.left + g.newWidth + g.right).toBe(640);
    expect(g.top + g.newHeight + g.bottom).toBe(640);
  });
});

describe("nonMaxSuppression", () => {
  const box = (score, x1, classId = 0) => ({ score, classId, x1, y1: 0, x2: x1 + 100, y2: 100 });

  it("keeps the best of two overlapping boxes", () => {
    expect(nonMaxSuppression([box(0.5, 2), box(0.9, 0)], 0.7)).toEqual([box(0.9, 0)]);
  });

  it("keeps separate people, and overlapping boxes of different classes", () => {
    expect(nonMaxSuppression([box(0.9, 0), box(0.8, 80), box(0.7, 0, 1)], 0.7)).toHaveLength(3);
  });
});

describe("detector compared with Ultralytics in Python", () => {
  let cv;
  let detector;
  let expected;

  beforeAll(async () => {
    cv = await cvReady;
    detector = await createDetector({ cv, ...modelOptions });
    expected = JSON.parse(await read("fixtures/expected.json"));
  }, 60_000);

  afterAll(() => detector?.release());

  it.each(["tall", "wide"])("finds the same objects in %s.png", async (name) => {
    const actual = await detector.detect(await fixtureFrame(name));

    expect(expected[name].length).toBeGreaterThan(0);
    expect(actual.map((d) => d.className)).toEqual(expected[name].map((d) => d.className));
    actual.forEach((detection, i) => {
      const { score, box } = expected[name][i];
      expect(Math.abs(detection.score - score)).toBeLessThan(0.02);
      [detection.x1, detection.y1, detection.x2, detection.y2].forEach((value, side) => {
        expect(Math.abs(value - box[side])).toBeLessThan(2);
      });
    });
  }, 30_000);

  it("returns only the requested classes", async () => {
    const people = await createDetector({ cv, ...modelOptions, classes: ["person"] });
    const found = await people.detect(await fixtureFrame("tall"));
    await people.release();

    expect(new Set(found.map((d) => d.className))).toEqual(new Set(["person"]));
    expect(found).toHaveLength(expected.tall.filter((d) => d.className === "person").length);
  }, 30_000);

  it("finds nothing in an empty frame", async () => {
    const frame = { data: new Uint8ClampedArray(320 * 240 * 4), width: 320, height: 240 };
    expect(await detector.detect(frame)).toEqual([]);
  }, 30_000);
});
