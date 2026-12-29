import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { limits } from "../config/rateLimit.js";
import app from "../index.js";
import { PASSWORD, signUp } from "./testApp.js";

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

const login = (body) => request(app).post("/api/auth/login").send(body);

describe("accounts", () => {
  it("signs up, stays signed in, and signs out", async () => {
    const agent = await signUp(" Ada@Example.com ");
    expect(agent.user).toEqual({
      id: expect.any(String),
      name: "Ada",
      email: "ada@example.com",
      emailVerified: false,
    });

    expect((await agent.get("/api/auth/me")).body.user).toEqual(agent.user);
    await agent.post("/api/auth/logout").expect(204);
    await agent.get("/api/auth/me").expect(401);
  });

  it("keeps the token out of reach of scripts and other sites", async () => {
    await signUp("cookie@example.com");
    const res = await login({ email: "COOKIE@example.com", password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.headers["set-cookie"][0]).toMatch(/^token=.+HttpOnly; SameSite=Lax/);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|token/i);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await signUp("real@example.com");
    const wrong = await login({ email: "real@example.com", password: "nope" });
    const unknown = await login({ email: "nobody@example.com", password: "nope" });

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it("rejects an email that is taken, a short password and a bad email", async () => {
    await signUp("taken@example.com");
    const register = (body) =>
      request(app)
        .post("/api/auth/register")
        .send({ name: "B", email: "b@example.com", password: PASSWORD, ...body });

    expect((await register({ email: "TAKEN@example.com" })).status).toBe(409);
    expect((await register({ password: "short" })).body.field).toBe("password");
    expect((await register({ email: "nope" })).body.message).toBe("Enter a valid email address");
  });

  it("rejects a token that was not signed by this server", async () => {
    await request(app).get("/api/auth/me").set("Cookie", "token=a.b.c").expect(401);
  });
});

describe("rate limits", () => {
  it("answers 429 and says when to try again", async () => {
    limits.loginEmail.limit.mockResolvedValueOnce({ success: false, reset: Date.now() + 30_000 });
    const res = await login({ email: "Slow@example.com", password: "x" });

    expect(res.status).toBe(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(25);
    expect(limits.loginEmail.limit).toHaveBeenLastCalledWith("slow@example.com");
  });

  it("lets requests through when Redis is down", async () => {
    limits.loginIp.limit.mockRejectedValueOnce(new Error("Redis is down"));
    await login({ email: "nobody@example.com", password: "x" }).expect(401);
  });
});
