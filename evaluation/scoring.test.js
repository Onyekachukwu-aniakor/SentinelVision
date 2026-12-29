import assert from "node:assert/strict";
import { test } from "node:test";
import { expectedIncidents, scoreZone, summarise } from "./scoring.js";

const zone = (...visits) => ({
  thresholdSeconds: 3,
  visits: visits.map(([enter, leave, unsure]) => ({ enter, leave, unsure })),
});

test("expects an incident once someone has stayed long enough", () => {
  assert.deepEqual(expectedIncidents(zone([10, 20], [40, 41])), [
    { start: 13, at: 13, until: 20, unsure: false },
  ]);
});

test("joins people who overlap or follow within the cooldown", () => {
  assert.equal(expectedIncidents(zone([0, 10], [5, 15], [20, 30])).length, 1);
  assert.equal(expectedIncidents(zone([0, 10], [30, 40])).length, 2);
});

test("leaves visits close to the limit out of the score, with or without an alert", () => {
  for (const alerts of [[], [13]]) {
    const score = scoreZone(zone([10, 13.5]), alerts);
    assert.deepEqual([score.correct, score.missed, score.falseAlarms], [0, [], []]);
    assert.equal(score.unsure, 1);
  }
});

test("an unsure visit does not hide a certain one that follows it", () => {
  const score = scoreZone(zone([0, 20, true], [10, 20]), []);
  assert.deepEqual(score.missed, [13]);
});

test("counts missed incidents, false alarms and repeated alerts", () => {
  const score = scoreZone(zone([10, 30], [60, 70]), [13.4, 25, 50]);
  assert.equal(score.correct, 1);
  assert.deepEqual(score.missed, [63]);
  assert.deepEqual(score.falseAlarms, [25, 50]);

  const total = summarise([score], 0.5);
  assert.equal(total.precision, 1 / 3);
  assert.equal(total.recall, 1 / 2);
  assert.equal(total.falseAlarmsPerHour, 4);
  assert.ok(Math.abs(total.medianDelay - 0.4) < 1e-9);
});

test("has no precision or recall when there is nothing to measure", () => {
  const total = summarise([scoreZone(zone([0, 1]), [])], 1);
  assert.equal(total.precision, null);
  assert.equal(total.recall, null);
});
