import { v2 as cloudinary } from "cloudinary";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteImages, findImagesOlderThan, snapshotPublicId } from "../config/cloudinary.js";
import { db } from "../config/db.js";
import { sendEmail } from "../config/email.js";
import { limits } from "../config/rateLimit.js";
import app from "../index.js";
import { incidents } from "../models/schema.js";
import { addCameraAndZone, confirmEmail, emailedToken, incidentValues, signUp } from "./testApp.js";

let ada;
let camera;
let zone;

beforeAll(async () => {
  ada = await signUp("ada@example.com");
  await confirmEmail(emailedToken()).expect(204);
  ({ camera, zone } = await addCameraAndZone(ada));
}, 60_000);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const post = (values) => ada.post("/api/incidents").send(incidentValues(camera, zone, values));
const list = async () => (await ada.get("/api/incidents")).body.incidents;

// What Cloudinary answers after a real upload.
function uploaded(clientId) {
  const version = 1_798_000_000;
  const params = { public_id: snapshotPublicId(ada.user.id, clientId), version };
  return { version, signature: cloudinary.utils.api_sign_request(params, "test-secret", null, 1) };
}

async function postWithPhoto(values) {
  const clientId = crypto.randomUUID();
  const { body } = await post({ clientId, snapshot: uploaded(clientId), ...values });
  return { ...body.incident, publicId: snapshotPublicId(ada.user.id, clientId) };
}

describe("incidents", () => {
  it("saves a retried incident once and sends one email", async () => {
    const values = incidentValues(camera, zone, { severity: "high" });
    const first = await ada.post("/api/incidents").send(values).expect(201);
    const again = await ada.post("/api/incidents").send(values).expect(200);

    expect(again.body).toEqual(first.body);
    expect(first.body.incident).toMatchObject({ zoneName: "Gate", occurredAt: values.occurredAt });
    expect((await list()).filter((i) => i.clientId === values.clientId)).toHaveLength(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0]).toMatchObject({
      to: "ada@example.com",
      subject: "SentinelVision alert: Intrusion in Gate",
    });
  });

  it("saves one record when the same request arrives twice at once", async () => {
    const values = incidentValues(camera, zone);
    const send = () => ada.post("/api/incidents").send(values);
    const statuses = (await Promise.all([send(), send()])).map((res) => res.status);

    expect(statuses.sort()).toEqual([200, 201]);
  });

  it("only emails about high severity", async () => {
    await post({ severity: "medium" }).expect(201);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("does not email an address that was never confirmed", async () => {
    const eve = await signUp("eve@example.com");
    const own = await addCameraAndZone(eve);
    sendEmail.mockClear();
    const values = incidentValues(own.camera, own.zone, { severity: "high" });
    await eve.post("/api/incidents").send(values).expect(201);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("still saves when the email fails or the email limit is reached", async () => {
    sendEmail.mockRejectedValueOnce(new Error("Resend is down"));
    await post({ severity: "high" }).expect(201);

    limits.emails.limit.mockResolvedValueOnce({ success: false });
    await post({ severity: "high" }).expect(201);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("lists the newest first, up to the limit", async () => {
    const { incident } = (await post({ occurredAt: "2026-12-20T10:00:00.000Z" })).body;
    const res = await ada.get("/api/incidents?limit=1").expect(200);
    expect(res.body.incidents).toEqual([incident]);
    await ada.get("/api/incidents?limit=1000").expect(400);
  });
});

describe("history", () => {
  const ids = async (query) =>
    (await ada.get(`/api/incidents?${query}`).expect(200)).body.incidents.map((i) => i.id);

  it("filters by camera, type, severity and time", async () => {
    const own = await addCameraAndZone(ada);
    const save = async (values) =>
      (
        await ada
          .post("/api/incidents")
          .send(incidentValues(own.camera, own.zone, { severity: "low", ...values }))
      ).body.incident.id;
    const first = await save({ occurredAt: "2026-11-01T10:00:00.000Z" });
    const second = await save({ occurredAt: "2026-11-02T10:00:00.000Z", type: "loitering" });

    const mine = `cameraId=${own.camera.id}`;
    expect(await ids(mine)).toEqual([second, first]);
    expect(await ids(`${mine}&type=loitering`)).toEqual([second]);
    expect(await ids(`${mine}&severity=high`)).toEqual([]);
    // The start of a period is part of it, and the end is not.
    expect(await ids(`${mine}&from=2026-11-02T10:00:00.000Z`)).toEqual([second]);
    expect(await ids(`${mine}&to=2026-11-02T10:00:00.000Z`)).toEqual([first]);
    await ada.get("/api/incidents?type=other").expect(400);
  });

  it("pages through incidents from the same moment without losing or repeating any", async () => {
    const own = await addCameraAndZone(ada);
    for (let i = 0; i < 5; i++) {
      await ada.post("/api/incidents").send(incidentValues(own.camera, own.zone)).expect(201);
    }
    const seen = [];
    let next = "";
    let body;
    do {
      ({ body } = await ada.get(`/api/incidents?cameraId=${own.camera.id}&limit=2${next}`));
      seen.push(...body.incidents.map((i) => i.id));
      const last = body.incidents.at(-1);
      next = `&before=${last.occurredAt}&beforeId=${last.id}`;
    } while (body.hasMore);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    await ada.get("/api/incidents?before=2026-11-02T10:00:00.000Z").expect(400);
  });
});

describe("summary", () => {
  afterEach(() => vi.useRealTimers());

  it("counts in the user's days and hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T12:00:00.000Z") });
    const bob = await signUp("bob@example.com");
    const own = await addCameraAndZone(bob);
    const save = (occurredAt, values) =>
      bob
        .post("/api/incidents")
        .send(incidentValues(own.camera, own.zone, { occurredAt, ...values }))
        .expect(201);
    // In New York, which is 5 hours behind, this is still the 19th.
    await save("2026-12-20T03:30:00.000Z", { severity: "high" });
    await save("2026-12-20T11:00:00.000Z", { type: "loitering", zoneId: null });
    // The last moment before the period, and its first one.
    await save("2026-12-14T04:59:59.000Z");
    await save("2026-12-14T05:00:00.000Z");

    const summary = async (query) =>
      (await bob.get(`/api/incidents/summary?${query}`).expect(200)).body;
    const body = await summary("days=7&timeZone=America/New_York");
    expect(body).toMatchObject({
      total: 3,
      previousTotal: 1,
      severities: { low: 0, medium: 2, high: 1 },
      zones: [{ name: "Gate", cameraName: "Door", count: 2 }],
    });
    expect(body.days).toHaveLength(7);
    expect(body.days[0]).toEqual({
      day: "2026-12-14",
      intrusion: 1,
      loitering: 0,
      crowding: 0,
    });
    expect(body.days[5]).toMatchObject({ day: "2026-12-19", intrusion: 1 });
    expect(body.days[6]).toMatchObject({ day: "2026-12-20", loitering: 1, intrusion: 0 });
    expect([body.hours[22], body.hours[6], body.hours[0]]).toEqual([1, 1, 1]);

    expect((await summary("days=7")).days[6]).toMatchObject({ intrusion: 1, loitering: 1 });
    expect((await summary(`cameraId=${crypto.randomUUID()}`)).total).toBe(0);
  });

  it.each(["days=8", "timeZone=Mars/Base", "timeZone=%2B01:00"])("refuses %s", async (query) => {
    await ada.get(`/api/incidents/summary?${query}`).expect(400);
  });
});

describe("photos", () => {
  it("signs an upload that only fits this user and incident", async () => {
    const clientId = crypto.randomUUID();
    const { body } = await ada.post("/api/uploads/signature").send({ clientId }).expect(200);

    const { signature, api_key, ...params } = body.fields;
    expect(params.public_id).toBe(`sentinelvision/${ada.user.id}/${clientId}`);
    expect(api_key).toBe("test-key");
    expect(signature).toBe(cloudinary.utils.api_sign_request(params, "test-secret"));
    expect(JSON.stringify(body)).not.toContain("test-secret");
  });

  it("accepts a genuine upload and refuses a made-up one", async () => {
    const { id, snapshotUrl } = await postWithPhoto();
    expect(snapshotUrl).toBe(`/api/incidents/${id}/photo`);

    await post({ snapshot: { version: 1, signature: "made-up" } }).expect(400);
    await post({ snapshot: uploaded(crypto.randomUUID()) }).expect(400);
  });

  it("shows a photo only to its owner, through a link that expires", async () => {
    const { snapshotUrl, publicId } = await postWithPhoto();
    const { headers } = await ada.get(snapshotUrl).expect(302);
    const { searchParams } = new URL(headers.location);
    expect(searchParams.get("public_id")).toBe(publicId);
    expect(searchParams.get("type")).toBe("authenticated");
    expect(searchParams.get("expires_at") - Date.now() / 1000).toBeLessThanOrEqual(60);

    await request(app).get(snapshotUrl).expect(401);
    await (await signUp("nosy@example.com")).get(snapshotUrl).expect(404);
    const { incident } = (await post()).body;
    await ada.get(`/api/incidents/${incident.id}/photo`).expect(404);
  });

  it("deletes a photo and keeps the incident", async () => {
    const { id, publicId } = await postWithPhoto();
    await ada.delete(`/api/incidents/${id}/snapshot`).expect(204);

    expect(deleteImages).toHaveBeenCalledWith([publicId]);
    expect((await list()).find((i) => i.id === id).snapshotUrl).toBeNull();
  });

  it("keeps the record when Cloudinary cannot delete the photo", async () => {
    const { id } = await postWithPhoto();
    deleteImages.mockRejectedValueOnce(new Error("Cloudinary is down"));
    await ada.delete(`/api/incidents/${id}`).expect(500);
    expect((await list()).some((i) => i.id === id)).toBe(true);

    await ada.delete(`/api/incidents/${id}`).expect(204);
    expect((await list()).some((i) => i.id === id)).toBe(false);
  });

  it("deletes the photos of a deleted camera", async () => {
    const own = await addCameraAndZone(ada);
    const { publicId } = await postWithPhoto({ cameraId: own.camera.id, zoneId: own.zone.id });
    await ada.delete(`/api/cameras/${own.camera.id}`).expect(204);
    expect(deleteImages).toHaveBeenCalledWith([publicId]);
  });
});

describe("daily cleanup", () => {
  const cleanUp = (secret) =>
    request(app).get("/api/cron/cleanup").set("Authorization", `Bearer ${secret}`);

  it("needs the cron secret", async () => {
    await cleanUp("wrong").expect(401);
    expect(deleteImages).not.toHaveBeenCalled();
  });

  it("removes photos after 30 days, including ones without an incident", async () => {
    const day = 24 * 60 * 60 * 1000;
    const old = await postWithPhoto();
    const recent = await postWithPhoto();
    const age = (id, days) =>
      db
        .update(incidents)
        .set({ createdAt: new Date(Date.now() - days * day) })
        .where(eq(incidents.id, id));
    await age(old.id, 31);
    await age(recent.id, 29);
    findImagesOlderThan.mockResolvedValueOnce(["sentinelvision/unused"]);

    const res = await cleanUp("test-cron-secret").expect(200);

    expect(res.body).toEqual({ deleted: 2 });
    expect(deleteImages.mock.calls).toEqual([[[old.publicId]], [["sentinelvision/unused"]]]);
    const saved = await list();
    expect(saved.find((i) => i.id === old.id).snapshotUrl).toBeNull();
    expect(saved.find((i) => i.id === recent.id).snapshotUrl).toBe(recent.snapshotUrl);
  });
});
