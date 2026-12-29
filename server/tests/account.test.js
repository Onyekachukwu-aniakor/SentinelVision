import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteUserImages } from "../config/cloudinary.js";
import { sendEmail } from "../config/email.js";
import app from "../index.js";
import { addCameraAndZone, confirmEmail, emailedToken, PASSWORD, signUp } from "./testApp.js";

const NEW_PASSWORD = "battery staple";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const post = (path, body) => request(app).post(`/api/auth${path}`).send(body);
const login = (email, password) => post("/login", { email, password });
const me = async (agent) => (await agent.get("/api/auth/me")).body.user;

async function signInAgain(email) {
  const agent = request.agent(app);
  await agent.post("/api/auth/login").send({ email, password: PASSWORD }).expect(200);
  return agent;
}

describe("confirming an email", () => {
  it("emails a link to the new address, and the link confirms it", async () => {
    const agent = await signUp("new@example.com");
    expect((await me(agent)).emailVerified).toBe(false);
    const email = sendEmail.mock.lastCall[0];
    expect(email.to).toBe("new@example.com");
    expect(email.text).toContain("http://localhost:5173/confirm-email#");
    // A name is free text from a stranger, so it must not reach someone else's inbox.
    expect(email.text).not.toContain("Ada");

    await confirmEmail(emailedToken()).expect(204);
    expect((await me(agent)).emailVerified).toBe(true);
  });

  it("creates the account even when the email cannot be sent, and sends another on request", async () => {
    sendEmail.mockRejectedValueOnce(new Error("Resend is down"));
    const agent = await signUp("retry@example.com");
    expect(agent.user.emailVerified).toBe(false);

    await agent.post("/api/auth/confirm-email/resend").expect(204);
    await confirmEmail(emailedToken()).expect(204);
    await agent.post("/api/auth/confirm-email/resend").expect(204);
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });

  it("refuses a made-up link, and a link or login made for something else", async () => {
    const agent = await signUp("mixed@example.com");
    const confirmToken = emailedToken();
    const { headers } = await login("mixed@example.com", PASSWORD);
    const sessionToken = headers["set-cookie"][0].match(/^token=([^;]+)/)[1];

    await confirmEmail("a.b.c").expect(400);
    await confirmEmail(sessionToken).expect(400);
    await post("/reset-password", { token: confirmToken, password: NEW_PASSWORD }).expect(400);
    await request(app).get("/api/auth/me").set("Cookie", `token=${confirmToken}`).expect(401);
    expect((await me(agent)).emailVerified).toBe(false);
  });
});

describe("a forgotten password", () => {
  it("is replaced through a link that works once and signs out every browser", async () => {
    const email = "forgot@example.com";
    const agent = await signUp(email);
    await post("/forgot-password", { email: "Forgot@Example.com" }).expect(204);
    const token = emailedToken();

    await post("/reset-password", { token, password: "short" }).expect(400);
    const reset = () => post("/reset-password", { token, password: NEW_PASSWORD });
    const statuses = (await Promise.all([reset(), reset()])).map((res) => res.status);
    expect(statuses.sort()).toEqual([204, 400]);
    await reset().expect(400);

    await agent.get("/api/auth/me").expect(401);
    await login(email, PASSWORD).expect(401);
    const res = await login(email, NEW_PASSWORD).expect(200);
    expect(res.body.user.emailVerified).toBe(true);
  });

  it("does not reveal that an email has no account", async () => {
    await post("/forgot-password", { email: "nobody@example.com" }).expect(204);
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe("sessions", () => {
  it("end when signing out, even for a copy of the cookie", async () => {
    const agent = await signUp("copy@example.com");
    const { headers } = await login("copy@example.com", PASSWORD);
    const copy = headers["set-cookie"][0].split(";")[0];
    const withCopy = (method, path) => request(app)[method](`/api/auth${path}`).set("Cookie", copy);

    await withCopy("get", "/me").expect(200);
    await withCopy("post", "/logout").expect(204);
    await withCopy("get", "/me").expect(401);
    // The other browser stays signed in.
    await agent.get("/api/auth/me").expect(200);
  });

  it("end everywhere else when the password changes", async () => {
    const agent = await signUp("change@example.com");
    const other = await signInAgain("change@example.com");
    const change = (currentPassword) =>
      agent.put("/api/auth/me/password").send({ currentPassword, password: NEW_PASSWORD });

    expect((await change("wrong").expect(403)).body.field).toBe("currentPassword");
    await change(PASSWORD).expect(204);
    await agent.get("/api/auth/me").expect(200);
    await other.get("/api/auth/me").expect(401);
    await login("change@example.com", NEW_PASSWORD).expect(200);
  });
});

describe("deleting an account", () => {
  const remove = (agent, currentPassword) =>
    agent.delete("/api/auth/me").send({ currentPassword });

  it("needs the password, then removes everything", async () => {
    const agent = await signUp("leave@example.com");
    const other = await signInAgain("leave@example.com");
    await addCameraAndZone(agent);

    await remove(agent, "wrong").expect(403);
    expect(deleteUserImages).not.toHaveBeenCalled();
    await remove(agent, PASSWORD).expect(204);

    expect(deleteUserImages).toHaveBeenCalledWith(agent.user.id);
    await other.get("/api/auth/me").expect(401);
    await login("leave@example.com", PASSWORD).expect(401);
    expect(await me(await signUp("leave@example.com"))).toBeTruthy();
  });

  it("keeps the account when the photos cannot be deleted", async () => {
    const agent = await signUp("stay@example.com");
    deleteUserImages.mockRejectedValueOnce(new Error("Cloudinary is down"));
    await remove(agent, PASSWORD).expect(500);
    await agent.get("/api/auth/me").expect(200);
  });
});
