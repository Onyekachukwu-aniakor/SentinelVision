// Asks the real model the questions in evaluation/assistantQuestions.json and checks the answers.
//   npm run evaluate
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { claude } from "../config/claude.js";
import { findAnswer } from "../controllers/assistantController.js";
import { createCamera } from "../models/cameraModel.js";
import { createIncident } from "../models/incidentModel.js";
import { createZone } from "../models/zoneModel.js";
import { signUp } from "./testApp.js";

const AT_ONCE = 3;
const { now, timeZone, cameras, alerts, questions } = JSON.parse(
  readFileSync("../evaluation/assistantQuestions.json"),
);

async function addAlerts(userId) {
  const zones = {};
  for (const camera of cameras) {
    const { id: cameraId } = await createCamera(userId, camera);
    for (const zone of camera.zones) {
      zones[zone.name] = await createZone(userId, { ...zone, cameraId, points: [] });
    }
  }
  for (const { at, zone, type, severity } of alerts) {
    await createIncident(userId, {
      clientId: crypto.randomUUID(),
      cameraId: zones[zone].cameraId,
      zoneId: zones[zone].id,
      type,
      severity,
      trackId: 1,
      occurredAt: new Date(at),
    });
  }
}

it("answers questions with known answers", async () => {
  const { user } = await signUp("ada@example.com");
  await addAlerts(user.id);

  // The tests' setup replaces Claude with a fake one, so the real one is put back here.
  const real = (await vi.importActual("../config/claude.js")).claude.beta.messages;
  const tokens = { input: 0, output: 0, requests: 0 };
  claude.beta.messages.create.mockImplementation(async (...args) => {
    const response = await real.create(...args);
    tokens.input += response.usage.input_tokens;
    tokens.output += response.usage.output_tokens;
    tokens.requests += 1;
    return response;
  });

  const results = [];
  const waiting = [...questions.entries()];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const [i, { question, before = [], expect: wanted, never = [] }] = next;
        const messages = [...before, { role: "user", content: question }];
        const started = performance.now();
        const answer = await findAnswer({
          userId: user.id,
          messages,
          timeZone,
          now: new Date(now),
        }).catch((error) => `FAILED: ${error.message}`);
        const found = (pattern) => new RegExp(pattern, "i").test(answer);
        const right =
          !answer.startsWith("FAILED") && wanted.every(found) && !never.some(found);
        results[i] = { question, answer, right, ms: performance.now() - started };
      }
    }),
  );

  for (const { question, answer, right } of results) {
    console.log(`${right ? "RIGHT" : "WRONG"}  ${question}\n       ${answer}`);
  }
  const times = results.map(({ ms }) => ms).sort((a, b) => a - b);
  const right = results.filter((result) => result.right).length;
  console.log(`${right} of ${results.length} right`);
  console.log(`Typical time: ${(times[Math.floor(times.length / 2)] / 1000).toFixed(1)} s`, tokens);
  expect(results).toHaveLength(questions.length);
});
