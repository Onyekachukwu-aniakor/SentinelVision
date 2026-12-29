import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.jsx";
import api from "../src/api/axios.js";
import { AuthProvider } from "../src/context/AuthContext.jsx";

const user = { id: "u1", name: "Ada", email: "ada@example.com", emailVerified: true };
const zone = {
  id: "z1",
  cameraId: "c1",
  name: "Gate",
  type: "restricted",
  points: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ],
  thresholdSeconds: 3,
  severity: "high",
};
const incident = {
  id: "i1",
  clientId: "k1",
  type: "intrusion",
  zoneName: "Gate",
  severity: "high",
  trackId: 4,
  snapshotUrl: "https://images.example/1.jpg",
  occurredAt: "2026-12-01T10:00:00.000Z",
};

class FakeWorker extends EventTarget {
  postMessage() {}
  terminate() {}
}

let answers;
const status = (code, message) => {
  throw Object.assign(new Error(), { response: { status: code, data: { message } } });
};

function open(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("Worker", FakeWorker);
  answers = {
    "/auth/me": () => ({ user }),
    "/cameras": () => ({ cameras: [{ id: "c1", name: "Yard" }] }),
    "/zones": () => ({ zones: [zone] }),
    "/incidents": () => ({ incidents: [incident] }),
  };
  vi.spyOn(api, "get").mockImplementation(async (url) => ({ data: answers[url]() }));
  vi.spyOn(api, "delete").mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("signing in", () => {
  it("explains a wrong password, then opens the monitor", async () => {
    answers["/auth/me"] = () => status(401);
    vi.spyOn(api, "post").mockImplementationOnce(async () => status(401, "Wrong email or password"));
    open("/login");
    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: user.email } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Wrong email or password");

    api.post.mockResolvedValueOnce({ data: { user } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByTitle("Signed in as Ada")).toBeTruthy();
    expect(api.post).toHaveBeenLastCalledWith("/auth/login", {
      email: user.email,
      password: "secret",
    });
  });

  it("offers visitors both account pages in the navbar", async () => {
    answers["/auth/me"] = () => status(401);
    open("/demo");
    expect((await screen.findByRole("link", { name: "Sign in" })).getAttribute("href")).toBe("/login");
    expect(screen.getByRole("link", { name: "Create account" }).getAttribute("href")).toBe(
      "/register",
    );
  });

  it("signs out from the navbar, and says so when it cannot", async () => {
    vi.spyOn(api, "post").mockRejectedValueOnce(new Error("Network Error"));
    open("/demo");
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Try again/);
    api.post.mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("link", { name: "Sign in" })).toBeTruthy();
  });

  it("says that nothing is saved when the server cannot be reached", async () => {
    answers["/auth/me"] = () => {
      throw new Error("Network Error");
    };
    open("/monitor");
    expect(await screen.findByText(/zones and alerts will not be saved/)).toBeTruthy();
  });
});

describe("managing the account", () => {
  const type = (label, value) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const press = (name) => fireEvent.click(screen.getByRole("button", { name }));

  it("confirms an email only after a click, using the token in the link", async () => {
    vi.spyOn(api, "post").mockResolvedValue({});
    open("/confirm-email#the-token");
    const button = await screen.findByRole("button", { name: "Confirm my email" });
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByText(/Your email is confirmed/)).toBeTruthy();
    expect(api.post).toHaveBeenCalledWith("/auth/confirm-email", { token: "the-token" });
  });

  it("explains a used reset link, then changes the password", async () => {
    vi.spyOn(api, "post").mockImplementationOnce(async () => status(400, "This link has expired"));
    open("/reset-password#the-token");
    type(/New password/, "battery staple");
    press("Change password");
    expect((await screen.findByRole("alert")).textContent).toBe("This link has expired");

    api.post.mockResolvedValueOnce({});
    press("Change password");
    expect(await screen.findByText(/Your password is changed/)).toBeTruthy();
    expect(api.post).toHaveBeenLastCalledWith("/auth/reset-password", {
      token: "the-token",
      password: "battery staple",
    });
  });

  it("asks for confirmation on the monitor until the user comes back from the link", async () => {
    answers["/auth/me"] = () => ({ user: { ...user, emailVerified: false } });
    vi.spyOn(api, "post").mockResolvedValue({});
    open("/monitor");
    fireEvent.click(await screen.findByRole("button", { name: "Send it again" }));
    expect(await screen.findByText(/Sent\./)).toBeTruthy();

    // A lost connection must not sign the user out of the page.
    answers["/auth/me"] = () => {
      throw new Error("Network Error");
    };
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setTimeout(resolve));
    expect(screen.getByRole("button", { name: "Send it again" })).toBeTruthy();

    answers["/auth/me"] = () => ({ user });
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Send it again" })).toBeNull());
  });

  it("keeps the account after a wrong password, and deletes it after the right one", async () => {
    api.delete.mockImplementationOnce(async () => status(403, "That is not your current password"));
    open("/account");
    const form = (await screen.findByRole("button", { name: "Delete my account" })).form;
    const input = form.elements.currentPassword;
    fireEvent.change(input, { target: { value: "secret" } });
    press("Delete my account");
    expect((await screen.findByRole("alert")).textContent).toMatch(/not your current password/);

    press("Delete my account");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(api.delete).toHaveBeenLastCalledWith("/auth/me", {
      data: { currentPassword: "secret" },
    });
  });
});

describe("saved data on the monitor", () => {
  it("shows saved zones and incidents, without announcing them as new alerts", async () => {
    open("/monitor");
    expect(await screen.findByText("Intrusion in Gate")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete Gate" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("deletes a photo, then the incident", async () => {
    open("/monitor");
    fireEvent.click(await screen.findByRole("button", { name: "Delete photo" }));
    await waitFor(() => expect(screen.queryByRole("img")).toBeNull());
    expect(api.delete).toHaveBeenLastCalledWith("/incidents/i1/snapshot");

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByText("Intrusion in Gate")).toBeNull());
    expect(api.delete).toHaveBeenLastCalledWith("/incidents/i1");
  });

  it("keeps a zone on screen when deleting it fails", async () => {
    api.delete.mockRejectedValue(new Error("Network Error"));
    open("/monitor");
    fireEvent.click(await screen.findByRole("button", { name: "Delete Gate" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/could not be deleted/);
    expect(screen.getByRole("button", { name: "Delete Gate" })).toBeTruthy();
  });

  it("offers to load again after a failure", async () => {
    answers["/zones"] = () => status(500);
    open("/monitor");
    await screen.findByText("Your zones and alerts could not be loaded");
    answers["/zones"] = () => ({ zones: [zone] });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Delete Gate" })).toBeTruthy();
  });
});
