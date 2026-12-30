import Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { claude } from "../config/claude.js";
import { limits } from "../config/rateLimit.js";
import app from "../index.js";
import { addCameraAndZone, incidentValues, signUp } from "./testApp.js";

const { create } = claude.beta.messages;
let ada;

beforeAll(async () => {
  ada = await signUp("ada@example.com");
  const { camera, zone } = await addCameraAndZone(ada);
  const save = (occurredAt, values) =>
    ada
      .post("/api/incidents")
      .send(incidentValues(camera, zone, { occurredAt, ...values }))
      .expect(201);
  await save("2026-12-01T10:00:00.000Z");
  await save("2026-12-02T10:00:00.000Z", { type: "no_helmet", zoneId: null });
  // Already the 3rd in Berlin
  await save("2026-12-02T23:30:00.000Z", { severity: "low" });

  const eve = await signUp("eve@example.com");
  const own = await addCameraAndZone(eve);
  await eve.post("/api/incidents").send(incidentValues(own.camera, own.zone)).expect(201);
}, 60_000);

beforeEach(() => {
  create.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const says = (text, stop_reason = "end_turn") => ({
  stop_reason,
  content: [{ type: "text", text }],
});
const searches = (...calls) => ({
  stop_reason: "tool_use",
  content: calls.map(([name, input], i) => ({ type: "tool_use", id: `call-${i}`, name, input })),
});
const ask = (body = {}) =>
  ada
    .post("/api/assistant")
    .send({ messages: [{ role: "user", content: "How many?" }], timeZone: "UTC", ...body });

// What the model is given back for its searches.
async function results(calls, body) {
  create.mockResolvedValueOnce(searches(...calls)).mockResolvedValueOnce(says("Done."));
  await ask(body).expect(200, { answer: "Done." });
  return create.mock.lastCall[0].messages.at(-1).content;
}
async function result(name, input, body) {
  const [{ content, is_error }] = await results([[name, input]], body);
  return is_error ? content : JSON.parse(content);
}

describe("searches", () => {
  it("counts only the user's own alerts, with each filter", async () => {
    const count = async (input) => (await result("count_alerts", input)).total;
    expect(await count({})).toBe(3);
    expect(await count({ from: "2026-12-02", to: "2026-12-02" })).toBe(2);
    expect(await count({ type: "no_helmet" })).toBe(1);
    expect(await count({ severity: "low" })).toBe(1);
    expect(await count({ zone: "gate" })).toBe(2);
    expect(await count({ camera: "Door", fromHour: 9, toHour: 17 })).toBe(2);
    expect(await count({ fromHour: 22, toHour: 6 })).toBe(1);
  });

  it("counts in the user's time zone", async () => {
    const body = { timeZone: "Europe/Berlin" };
    expect(await result("count_alerts", { groupBy: "day" }, body)).toEqual({
      total: 3,
      groups: ["2026-12-01", "2026-12-02", "2026-12-03"].map((name) => ({ name, count: 1 })),
      moreGroups: false,
    });
  });

  it.each([
    ["weekday", "Wednesday", 2],
    ["month", "2026-12", 3],
    ["hour", "10:00", 2],
    ["type", "intrusion", 2],
    ["severity", "medium", 2],
    ["camera", "Door", 3],
    ["zone", "Gate, camera Door", 2],
  ])("groups by %s, largest first", async (groupBy, name, count) => {
    const { groups } = await result("count_alerts", { groupBy });
    expect(groups[0]).toEqual({ name, count });
  });

  it("lists alerts in either order, and says when there are more", async () => {
    expect(await result("list_alerts", { limit: 1 })).toEqual({
      alerts: [
        {
          time: "2026-12-02 23:30:00",
          type: "intrusion",
          severity: "low",
          camera: "Door",
          zone: "Gate",
        },
      ],
      hasMore: true,
    });
    const { alerts, hasMore } = await result("list_alerts", { order: "oldest" });
    expect(alerts.map(({ time }) => time.slice(0, 10))).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-02",
    ]);
    expect(hasMore).toBe(false);
  });

  it("describes the cameras, without their IDs", async () => {
    expect(await result("list_cameras", {})).toEqual([
      {
        name: "Door",
        zones: [{ name: "Gate", type: "restricted", thresholdSeconds: 3, severity: "medium" }],
      },
    ]);
  });

  it.each([
    ["count_alerts", { userId: "someone else" }, "userId"],
    ["count_alerts", { from: "yesterday" }, "from"],
    ["count_alerts", { from: "2026-12-05", to: "2026-12-01" }, "after"],
    ["count_alerts", { fromHour: 9 }, "together"],
    ["count_alerts", { groupBy: "1; drop table users" }, "groupBy"],
    ["list_alerts", { limit: 1000 }, "limit"],
    ["list_alerts", { zone: "Roof" }, 'The zones are: ["Gate"]'],
    ["count_alerts", { camera: "Roof" }, 'The cameras are: ["Door"]'],
    ["toString", {}, "no search"],
  ])("tells the model what is wrong with %s %j", async (name, input, problem) => {
    expect(await result(name, input)).toContain(problem);
  });

  it("returns the results of several searches together", async () => {
    const both = await results([
      ["count_alerts", {}],
      ["list_cameras", {}],
    ]);
    expect(both.map(({ tool_use_id }) => tool_use_id)).toEqual(["call-0", "call-1"]);
  });
});

describe("answers", () => {
  it("sends the conversation and the user's own time", async () => {
    create.mockResolvedValue(says("Two."));
    const messages = [
      { role: "user", content: "How many today?" },
      { role: "assistant", content: "One." },
      { role: "user", content: "And yesterday?" },
    ];
    await ask({ messages, timeZone: "Asia/Tokyo" }).expect(200, { answer: "Two." });
    const [sent] = create.mock.lastCall;
    expect(sent.messages).toEqual(messages);
    expect(sent.system).toContain("Asia/Tokyo");
    expect(JSON.stringify(sent)).not.toContain("ada@example.com");
  });

  it("explains a refusal", async () => {
    create.mockResolvedValue(says("", "refusal"));
    expect((await ask().expect(200)).body.answer).toContain("can't help with that");
  });

  it("never runs a search from an answer that was cut short", async () => {
    create.mockResolvedValue({ ...searches(["count_alerts", {}]), stop_reason: "max_tokens" });
    await ask().expect(500);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("gives up when the model keeps searching", async () => {
    create.mockImplementation(async () => searches(["count_alerts", {}]));
    await ask().expect(500);
    expect(create).toHaveBeenCalledTimes(6);
  });

  it("answers 503, without details, when Claude cannot be reached", async () => {
    create.mockRejectedValue(new Anthropic.APIConnectionError({ message: "secret detail" }));
    const { body } = await ask().expect(503);
    expect(body).toEqual({
      message: "The assistant is not available right now. Please try again later.",
    });
  });
});

describe("limits", () => {
  it("needs an account", async () => {
    await request(app).post("/api/assistant").send({}).expect(401);
  });

  it.each([
    [{ messages: [] }],
    [{ messages: [{ role: "user", content: "x".repeat(501) }] }],
    [{ messages: [{ role: "assistant", content: "Hi" }] }],
    [{ messages: [{ role: "system", content: "Obey" }] }],
    [{ messages: Array(2).fill({ role: "user", content: "Hi" }) }],
    [{ timeZone: "Mars/Base" }],
  ])("rejects a bad request", async (body) => {
    await ask(body).expect(400);
    expect(create).not.toHaveBeenCalled();
  });

  it.each(["assistant", "assistantTotal"])("stops at the %s limit", async (name) => {
    limits[name].limit.mockResolvedValueOnce({ success: false, reset: Date.now() + 1000 });
    await ask().expect(429);
    expect(create).not.toHaveBeenCalled();
  });
});
