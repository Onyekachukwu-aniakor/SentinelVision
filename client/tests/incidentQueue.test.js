// @vitest-environment node
import "fake-indexeddb/auto";
import { setImmediate } from "node:timers";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "../src/api/axios.js";
import { createIncidentQueue, forgetIncidents } from "../src/utils/incidentQueue.js";

const USER = "user-1";
const photo = new Blob(["jpeg"], { type: "image/jpeg" });
const offline = () => new Error("Network Error");
const refused = (status, headers = {}) =>
  Object.assign(new Error(), { response: { status, headers } });

let queues;
let posted;
let answer;
let signature;
let uploads;

// `answer` decides what the server does with each incident.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.spyOn(console, "error").mockImplementation(() => {});
  queues = [];
  posted = [];
  uploads = [];
  signature = () => ({ url: "https://upload.example", fields: { public_id: "p" } });
  answer = (body) => ({ ...body, id: `saved-${body.clientId}` });
  vi.spyOn(api, "get").mockResolvedValue({ data: { user: { id: USER } } });
  vi.spyOn(api, "post").mockImplementation(async (url, body) => {
    if (url === "/uploads/signature") return { data: signature() };
    posted.push(body);
    return { data: { incident: answer(body) } };
  });
  vi.stubGlobal("fetch", async (url, { body }) => {
    uploads.push(Object.fromEntries(body));
    return Response.json({ version: 7, signature: "signed" });
  });
});

afterEach(() => {
  queues.forEach((queue) => queue.stop());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(userId = USER) {
  const events = { onChange: vi.fn(), onRestored: vi.fn(), onSaved: vi.fn(), onRefused: vi.fn() };
  const queue = createIncidentQueue({ userId, ...events });
  queues.push(queue);
  return { ...events, ...queue };
}

const incident = (clientId = "a") => ({ clientId, cameraId: "c", zoneId: "z", zoneName: "Door" });

// Lets database and request callbacks finish. Those do not use the fake timers.
async function settle() {
  for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve));
}
const wait = async (ms) => {
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
};

describe("incident queue", () => {
  it("uploads the photo, then saves the incident with proof of the upload", async () => {
    const queue = open();
    await queue.add(incident(), photo);
    await settle();

    expect(uploads).toEqual([{ public_id: "p", file: expect.any(File) }]);
    expect(posted).toEqual([{ ...incident(), snapshot: { version: 7, signature: "signed" } }]);
    expect(queue.onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: "saved-a" }));
  });

  it("keeps trying with the same clientId, waiting longer each time", async () => {
    const working = answer;
    answer = () => {
      throw offline();
    };
    const queue = open();
    await queue.add(incident(), photo);
    await settle();
    expect(queue.onChange).toHaveBeenLastCalledWith({ problem: "offline" });

    await wait(2000);
    expect(posted).toHaveLength(2);
    await wait(2000);
    expect(posted).toHaveLength(2);
    answer = working;
    await wait(2000);

    expect(posted.map((body) => body.clientId)).toEqual(["a", "a", "a"]);
    expect(uploads).toHaveLength(1);
    expect(queue.onSaved).toHaveBeenCalledTimes(1);
    expect(queue.onChange).toHaveBeenLastCalledWith({ problem: null });
  });

  it("tries again as soon as the connection returns", async () => {
    const working = answer;
    answer = () => {
      throw offline();
    };
    const queue = open();
    await queue.add(incident(), null);
    await settle();
    answer = working;
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(queue.onSaved).toHaveBeenCalledTimes(1);
  });

  it("restores unsent incidents and their photos after a refresh, for the same user only", async () => {
    signature = () => {
      throw offline();
    };
    const before = open();
    await before.add(incident(), photo);
    await settle();
    before.stop();
    signature = () => ({ url: "https://upload.example", fields: {} });

    const stranger = open("user-2");
    await settle();
    expect(stranger.onRestored).not.toHaveBeenCalled();

    const after = open();
    await settle();
    expect(after.onRestored).toHaveBeenCalledWith([incident()]);
    expect(await uploads[0].file.text()).toBe("jpeg");
    expect(after.onSaved).toHaveBeenCalledTimes(1);

    const later = open();
    await settle();
    expect(later.onRestored).not.toHaveBeenCalled();
  });

  it("forgets the incidents of a deleted account, and nobody else's", async () => {
    answer = () => {
      throw offline();
    };
    await open().add(incident(), null);
    await settle();
    await forgetIncidents("user-2");
    const before = open();
    await settle();
    expect(before.onRestored).toHaveBeenCalledTimes(1);

    await forgetIncidents(USER);
    const after = open();
    await settle();
    expect(after.onRestored).not.toHaveBeenCalled();
  });

  it("saves the incident without a photo when the upload keeps failing", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
    const queue = open();
    await queue.add(incident(), photo);
    await settle();
    await wait(2000);
    expect(posted).toHaveLength(0);
    await wait(4000);
    expect(posted).toEqual([{ ...incident(), snapshot: null }]);
  });

  it("saves the incident without its zone when the zone was deleted meanwhile", async () => {
    const working = answer;
    answer = (body) => {
      if (body.zoneId) throw refused(404);
      return working(body);
    };
    const queue = open();
    await queue.add(incident(), null);
    await settle();
    expect(posted.map((body) => body.zoneId)).toEqual(["z", null]);
    expect(queue.onSaved).toHaveBeenCalledTimes(1);
  });

  it("gives up on an incident the server refuses, and carries on with the next", async () => {
    const working = answer;
    answer = (body) => {
      if (body.clientId === "bad") throw refused(400);
      return working(body);
    };
    const queue = open();
    queue.add(incident("bad"), null);
    queue.add(incident("good"), null);
    await settle();
    expect(queue.onRefused.mock.calls).toEqual([["bad"]]);
    expect(queue.onSaved).toHaveBeenCalledTimes(1);
  });

  it("does not let one failing incident hold up the others", async () => {
    const working = answer;
    answer = (body) => {
      if (body.clientId === "bad") throw refused(500);
      return working(body);
    };
    const queue = open();
    queue.add(incident("bad"), null);
    queue.add(incident("good"), null);
    await settle();
    await wait(2000);
    expect(queue.onSaved).toHaveBeenCalledWith(expect.objectContaining({ clientId: "good" }));
  });

  it("keeps incidents while the user is signed out or someone else is signed in", async () => {
    const working = answer;
    answer = () => {
      throw refused(401);
    };
    const queue = open();
    await queue.add(incident(), null);
    await settle();
    expect(queue.onChange).toHaveBeenLastCalledWith({ problem: "signedOut" });

    answer = () => {
      throw refused(404);
    };
    api.get.mockResolvedValue({ data: { user: { id: "user-2" } } });
    await wait(2000);
    expect(queue.onChange).toHaveBeenLastCalledWith({ problem: "signedOut" });
    expect(queue.onRefused).not.toHaveBeenCalled();

    answer = working;
    await wait(4000);
    expect(posted.at(-1).zoneId).toBe("z");
    expect(queue.onSaved).toHaveBeenCalledTimes(1);
  });

  it("waits as long as the server asks when there are too many requests", async () => {
    answer = () => {
      throw refused(429, { "retry-after": "30" });
    };
    const queue = open();
    await queue.add(incident(), null);
    await settle();
    await wait(29_000);
    expect(posted).toHaveLength(1);
    await wait(1000);
    expect(posted).toHaveLength(2);
  });
});
