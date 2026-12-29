import request from "supertest";
import { sendEmail } from "../config/email.js";
import app from "../index.js";

export const PASSWORD = "correct horse";

// Returns a client that keeps its login cookie, like a browser.
export async function signUp(email) {
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ name: "Ada", email, password: PASSWORD });
  return Object.assign(agent, { user: res.body.user });
}

// The token in the link of the last email sent.
export const emailedToken = () => sendEmail.mock.lastCall[0].text.match(/#(\S+)/)[1];

export const confirmEmail = (token) =>
  request(app).post("/api/auth/confirm-email").send({ token });

export const zoneValues = {
  name: "Gate",
  type: "restricted",
  points: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ],
  thresholdSeconds: 3,
  severity: "medium",
};

export async function addCameraAndZone(agent) {
  const { camera } = (await agent.post("/api/cameras").send({ name: "Door" })).body;
  const { zone } = (await agent.post("/api/zones").send({ ...zoneValues, cameraId: camera.id }))
    .body;
  return { camera, zone };
}

export const incidentValues = (camera, zone, values) => ({
  clientId: crypto.randomUUID(),
  cameraId: camera.id,
  zoneId: zone.id,
  type: "intrusion",
  severity: "medium",
  trackId: 4,
  occurredAt: "2026-12-01T10:00:00.000Z",
  ...values,
});
