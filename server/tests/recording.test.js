import { eq } from "drizzle-orm";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteVideos,
  findFilesOlderThan,
  findRecording,
  recordingPublicId,
} from "../config/cloudinary.js";
import { db } from "../config/db.js";
import app from "../index.js";
import { recordings } from "../models/schema.js";
import { signUp } from "./testApp.js";

let ada;
let count = 0;

beforeEach(async () => {
  vi.clearAllMocks();
  findRecording.mockResolvedValue({ format: "mp4", bytes: 9_000_000, duration: 30.4 });
  count += 1;
  ada = await signUp(`recorder${count}@example.com`);
}, 60_000);

const save = (agent, id = crypto.randomUUID()) => agent.post("/api/recordings").send({ id });
const list = async (agent) => (await agent.get("/api/recordings")).body.recordings;

describe("recordings", () => {
  it("signs a private video upload that cannot replace another", async () => {
    const id = crypto.randomUUID();
    const { body } = await ada.post("/api/recordings/signature").send({ id }).expect(200);
    expect(body.url).toMatch(/\/video\/upload$/);
    expect(body.fields).toMatchObject({
      public_id: recordingPublicId(ada.user.id, id),
      type: "authenticated",
      overwrite: "false",
      signature: expect.any(String),
    });
  });

  it("saves an upload once, lists it and gives a link that expires", async () => {
    const id = crypto.randomUUID();
    const { recording } = (await save(ada, id).expect(201)).body;
    expect(recording).toEqual({ id, durationSeconds: 30, createdAt: expect.any(String) });
    expect((await save(ada, id).expect(200)).body.recording).toEqual(recording);
    expect(await list(ada)).toEqual([recording]);

    const { url } = (await ada.get(`/api/recordings/${id}/video`).expect(200)).body;
    const query = new URL(url).searchParams;
    expect(query.get("public_id")).toBe(recordingPublicId(ada.user.id, id));
    expect(Number(query.get("expires_at"))).toBeLessThanOrEqual(Date.now() / 1000 + 600);
  });

  it("refuses one that was never uploaded", async () => {
    findRecording.mockResolvedValue(null);
    await save(ada).expect(400);
    expect(await list(ada)).toEqual([]);
  });

  it.each([
    ["too long", { duration: 180, bytes: 1000 }],
    ["too large", { duration: 60, bytes: 90_000_000 }],
    ["of unknown length", { bytes: 1000 }],
  ])("deletes one that is %s", async (_, file) => {
    findRecording.mockResolvedValue({ format: "mp4", ...file });
    const id = crypto.randomUUID();
    await save(ada, id).expect(400);
    expect(deleteVideos).toHaveBeenCalledWith([recordingPublicId(ada.user.id, id)]);
    expect(await list(ada)).toEqual([]);
  });

  it("keeps up to 5 for each user", async () => {
    for (let i = 0; i < 5; i += 1) await save(ada).expect(201);
    await ada.post("/api/recordings/signature").send({ id: crypto.randomUUID() }).expect(409);
    const id = crypto.randomUUID();
    expect((await save(ada, id).expect(409)).body.message).toMatch(/Delete one/);
    expect(deleteVideos).toHaveBeenCalledWith([recordingPublicId(ada.user.id, id)]);
    expect(await list(ada)).toHaveLength(5);
  });

  it("deletes the video before the record, and keeps the record when that fails", async () => {
    const id = crypto.randomUUID();
    await save(ada, id).expect(201);
    vi.spyOn(console, "error").mockImplementation(() => {});
    deleteVideos.mockRejectedValueOnce(new Error("Cloudinary is down"));
    await ada.delete(`/api/recordings/${id}`).expect(500);
    expect(await list(ada)).toHaveLength(1);
    await ada.delete(`/api/recordings/${id}`).expect(204);
    expect(await list(ada)).toEqual([]);
  });

  it("belong to one user, and need a login", async () => {
    const id = crypto.randomUUID();
    await save(ada, id).expect(201);
    const other = await signUp(`other${count}@example.com`);
    expect(await list(other)).toEqual([]);
    await other.get(`/api/recordings/${id}/video`).expect(404);
    await other.delete(`/api/recordings/${id}`).expect(404);
    await save(other, id).expect(404);
    expect(deleteVideos).not.toHaveBeenCalled();
    expect(await list(ada)).toHaveLength(1);

    await request(app).get("/api/recordings").expect(401);
    await request(app).post("/api/recordings/signature").expect(401);
    await request(app).get(`/api/recordings/${id}/video`).expect(401);
  });

  it("are deleted after 30 days, with uploads that were never saved", async () => {
    const [old, recent] = [crypto.randomUUID(), crypto.randomUUID()];
    await save(ada, old).expect(201);
    await save(ada, recent).expect(201);
    await db
      .update(recordings)
      .set({ createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) })
      .where(eq(recordings.id, old));
    findFilesOlderThan.mockImplementation(async (kind) => (kind === "video" ? ["unused"] : []));

    await request(app)
      .get("/api/cron/cleanup")
      .set("Authorization", "Bearer test-cron-secret")
      .expect(200, { deleted: 2 });
    findFilesOlderThan.mockResolvedValue([]);

    expect(deleteVideos.mock.calls).toEqual([
      [[recordingPublicId(ada.user.id, old)]],
      [["unused"]],
    ]);
    expect((await list(ada)).map(({ id }) => id)).toEqual([recent]);
  });
});
