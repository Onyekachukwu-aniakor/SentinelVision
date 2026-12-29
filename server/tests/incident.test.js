import { v2 as cloudinary } from "cloudinary";
import { eq } from "drizzle-orm";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
