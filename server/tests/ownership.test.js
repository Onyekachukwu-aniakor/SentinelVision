import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { deleteImages } from "../config/cloudinary.js";
import app from "../index.js";
import { addCameraAndZone, incidentValues, signUp, zoneValues } from "./testApp.js";

let owner;
let other;
let camera;
let zone;
let incident;

beforeAll(async () => {
  owner = await signUp("owner@example.com");
  other = await signUp("other@example.com");
  ({ camera, zone } = await addCameraAndZone(owner));
  ({ incident } = (
    await owner.post("/api/incidents").send(incidentValues(camera, zone, { severity: "low" }))
  ).body);
}, 60_000);

describe("another user's records", () => {
  it("are not listed", async () => {
    expect((await other.get("/api/cameras")).body).toEqual({ cameras: [] });
    expect((await other.get("/api/zones")).body).toEqual({ zones: [] });
    expect((await other.get(`/api/zones?cameraId=${camera.id}`)).body).toEqual({ zones: [] });
    expect((await other.get("/api/incidents")).body).toEqual({ incidents: [], hasMore: false });
    const summary = (await other.get("/api/incidents/summary?days=90")).body;
    expect(summary).toMatchObject({ total: 0, previousTotal: 0, zones: [] });
  });

  it("answer 404 to changes and deletions, and stay as they were", async () => {
    await other.put(`/api/cameras/${camera.id}`).send({ name: "Mine" }).expect(404);
    await other.delete(`/api/cameras/${camera.id}`).expect(404);
    await other.put(`/api/zones/${zone.id}`).send(zoneValues).expect(404);
    await other.delete(`/api/zones/${zone.id}`).expect(404);
    await other.delete(`/api/incidents/${incident.id}/snapshot`).expect(404);
    await other.delete(`/api/incidents/${incident.id}`).expect(404);

    expect((await owner.get("/api/cameras")).body.cameras).toEqual([camera]);
    expect((await owner.get("/api/zones")).body.zones).toEqual([zone]);
    expect((await owner.get("/api/incidents")).body.incidents).toEqual([incident]);
    expect(deleteImages.mock.calls.flat(2)).toEqual([]);
  });

  it("cannot be used as a parent", async () => {
    const mine = await addCameraAndZone(other);

    await other.post("/api/zones").send({ ...zoneValues, cameraId: camera.id }).expect(404);
    await other.post("/api/incidents").send(incidentValues(camera, mine.zone)).expect(404);
    await other.post("/api/incidents").send(incidentValues(mine.camera, zone)).expect(404);
  });
});

describe("requests without a login", () => {
  it.each([
    ["get", "/api/cameras"],
    ["post", "/api/cameras"],
    ["get", "/api/zones"],
    ["post", "/api/zones"],
    ["get", "/api/incidents"],
    ["get", "/api/incidents/summary"],
    ["post", "/api/incidents"],
    ["delete", `/api/incidents/${crypto.randomUUID()}`],
    ["post", "/api/uploads/signature"],
    ["get", "/api/cron/cleanup"],
  ])("%s %s answers 401", async (method, path) => {
    await request(app)[method](path).expect(401);
  });
});

describe("the owner", () => {
  it("can edit a zone, and gets a 404 for an ID that is not a UUID", async () => {
    const res = await owner.put(`/api/zones/${zone.id}`).send({ ...zoneValues, name: "Yard" });
    expect(res.body.zone).toEqual({ ...zone, name: "Yard" });
    await owner.put("/api/zones/1").send(zoneValues).expect(404);
  });

  it("keeps the limit on people for crowd zones only", async () => {
    const crowd = { ...zoneValues, cameraId: camera.id, type: "crowd", maxPeople: 5 };
    const { body } = await owner.post("/api/zones").send(crowd).expect(201);
    expect(body.zone).toMatchObject({ type: "crowd", maxPeople: 5 });
    const url = `/api/zones/${body.zone.id}`;
    const changed = await owner.put(url).send({ ...crowd, type: "monitored" }).expect(200);
    expect(changed.body.zone.maxPeople).toBeNull();
    await owner.delete(url).expect(204);
  });

  it.each([
    ["two corners", { points: zoneValues.points.slice(1) }],
    ["a corner in pixels", { points: [...zoneValues.points, { x: 640, y: 0 }] }],
    ["no waiting time", { thresholdSeconds: 0 }],
    ["an unknown type", { type: "secret" }],
    ["a crowd without a limit", { type: "crowd" }],
    ["a limit of nobody", { type: "crowd", maxPeople: 0 }],
  ])("cannot save a zone with %s", async (_, values) => {
    const body = { ...zoneValues, cameraId: camera.id, ...values };
    await owner.post("/api/zones").send(body).expect(400);
  });
});
