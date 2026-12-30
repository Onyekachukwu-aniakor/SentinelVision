import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.jsx";
import api from "../src/api/axios.js";
import { AuthProvider } from "../src/context/AuthContext.jsx";
import { ThemeProvider } from "../src/context/ThemeContext.jsx";
import { dropPending } from "../src/utils/pendingRecording.js";

const user = { id: "u1", name: "Ada", email: "ada@example.com", emailVerified: true };
const saved = { id: "r1", durationSeconds: 75, createdAt: "2026-12-01T10:00:00.000Z" };

let workers;
let recorders;
let answers;

class FakeWorker extends EventTarget {
  constructor() {
    super();
    this.postMessage = vi.fn();
    this.terminate = vi.fn();
    workers.push(this);
  }

  async send(data) {
    await act(async () => this.dispatchEvent(new MessageEvent("message", { data })));
  }
}

class FakeRecorder extends EventTarget {
  static isTypeSupported = (type) => type.startsWith("video/webm");

  constructor(stream, options) {
    super();
    this.mimeType = options.mimeType;
    this.state = "inactive";
    recorders.push(this);
  }

  start() {
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob(["video"]) }));
    this.dispatchEvent(new Event("stop"));
  }
}

function fakeCamera(facingMode) {
  const open = async ({ video }) => {
    const facing = facingMode && (video.facingMode?.ideal ?? facingMode);
    const track = Object.assign(new EventTarget(), {
      stop: vi.fn(),
      getSettings: () => ({ deviceId: facing ?? "d1", facingMode: facing }),
    });
    return { getTracks: () => [track], getVideoTracks: () => [track] };
  };
  const mediaDevices = {
    getUserMedia: vi.fn(open),
    enumerateDevices: async () =>
      ["user", "environment"].map((deviceId) => ({ kind: "videoinput", deviceId, label: deviceId })),
  };
  Object.defineProperty(navigator, "mediaDevices", { value: mediaDevices, configurable: true });
  return mediaDevices;
}

const button = (name) => screen.getByRole("button", { name });
const press = async (name) => act(async () => fireEvent.click(button(name)));

function open(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

async function record() {
  open("/monitor");
  await screen.findByRole("button", { name: "Start camera" });
  await press("Start camera");
  await press("Record");
}

const signedOut = () => {
  throw { response: { status: 401 } };
};

beforeEach(() => {
  workers = [];
  recorders = [];
  localStorage.setItem("camera notice seen", "yes");
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ clearRect: vi.fn() });
  URL.createObjectURL = vi.fn(() => "blob:recording");
  URL.revokeObjectURL = vi.fn();
  fakeCamera();
  answers = {
    "/auth/me": () => ({ user }),
    "/cameras": () => ({ cameras: [] }),
    "/zones": () => ({ zones: [] }),
    "/incidents": () => ({ incidents: [], hasMore: false }),
    "/recordings": () => ({ recordings: [saved] }),
    "/recordings/r1/video": () => ({ url: "https://videos.example/r1.mp4" }),
  };
  vi.spyOn(api, "get").mockImplementation(async (url) => ({ data: answers[url]() }));
  vi.spyOn(api, "post").mockImplementation(async (url) => ({
    data: url === "/recordings/signature" ? { url: "https://upload.example", fields: { a: "1" } } : { user },
  }));
  vi.spyOn(api, "delete").mockResolvedValue({});
  vi.spyOn(axios, "post").mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  dropPending();
  vi.useRealTimers();
  localStorage.clear();
  delete navigator.mediaDevices;
  delete URL.createObjectURL;
  delete URL.revokeObjectURL;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("recording on the monitor", () => {
  it("uploads nothing until Save is pressed, then adds it to the account", async () => {
    await record();
    expect(button("Stop recording")).toBeTruthy();
    await press("Stop recording");
    expect(screen.getByLabelText("Your recording").src).toBe("blob:recording");
    expect(button("Record").disabled).toBe(true);
    expect(api.post).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();

    await press("Save");
    const [url, form] = axios.post.mock.lastCall;
    expect(url).toBe("https://upload.example");
    expect(form.get("file").type).toBe("video/webm");
    const ids = api.post.mock.calls.map(([, body]) => body.id);
    expect(ids).toEqual([ids[0], ids[0]]);
    expect(screen.getByText(/Recording saved/)).toBeTruthy();
    expect(screen.queryByLabelText("Your recording")).toBeNull();
  });

  it("deletes a recording without sending anything", async () => {
    await record();
    await press("Stop recording");
    await press("Delete");
    expect(screen.queryByLabelText("Your recording")).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:recording");
    expect(api.post).not.toHaveBeenCalled();
    expect(button("Record").disabled).toBe(false);
  });

  it("stops by itself after 2 minutes", async () => {
    await record();
    await press("Stop recording");
    await press("Delete");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
    await press("Record");
    await act(async () => vi.advanceTimersByTime(119_000));
    expect(screen.getByText("Recording 1:59 of 2:00")).toBeTruthy();
    await act(async () => vi.advanceTimersByTime(1_250));
    expect(recorders[1].state).toBe("inactive");
    expect(screen.getByLabelText("Your recording")).toBeTruthy();
  });

  it("keeps the recording and its ID when saving fails", async () => {
    await record();
    await press("Stop recording");
    axios.post.mockRejectedValueOnce(new Error("Network Error"));
    await press("Save");
    expect(screen.getByRole("alert").textContent).toMatch(/could not be saved/);

    const message = "You can keep 5 recordings. Delete one, then save again.";
    api.post.mockRejectedValueOnce({ response: { status: 409, data: { message } } });
    await press("Save");
    expect(screen.getByRole("alert").textContent).toContain(message);

    await press("Save");
    expect(new Set(api.post.mock.calls.map(([, body]) => body.id)).size).toBe(1);
    expect(screen.getByText(/Recording saved/)).toBeTruthy();
  });

  it("waits while a visitor signs in", async () => {
    answers["/auth/me"] = signedOut;
    await record();
    await press("Stop recording");
    await press("Save");
    expect(axios.post).not.toHaveBeenCalled();
    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: user.email } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    await press("Sign in");
    expect(await screen.findByLabelText("Your recording")).toBeTruthy();
    await press("Save");
    expect(axios.post).toHaveBeenCalledOnce();
  });

  it("says when the browser cannot record", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    vi.stubGlobal("MediaRecorder", undefined);
    await record();
    expect(screen.getByRole("alert").textContent).toMatch(/did not work in this browser/);
    expect(button("Record")).toBeTruthy();
  });
});

describe("front and back camera", () => {
  it("starts with a phone's back camera, switches, and remembers the choice", async () => {
    const { getUserMedia } = fakeCamera("environment");
    open("/monitor");
    await screen.findByRole("button", { name: "Start camera" });
    await press("Start camera");
    expect(getUserMedia.mock.lastCall[0].video.facingMode).toEqual({ ideal: "environment" });
    await press("Use front camera");
    expect(getUserMedia.mock.lastCall[0].video.facingMode).toEqual({ ideal: "user" });
    expect(localStorage.getItem("video device visitor")).toBe("user");
    expect(button("Use back camera")).toBeTruthy();
    await press("Record");
    expect(button("Use back camera").disabled).toBe(true);
  });

  it("has no switch button on a computer", async () => {
    open("/monitor");
    await screen.findByRole("button", { name: "Start camera" });
    await press("Start camera");
    expect(screen.queryByRole("button", { name: /Use (front|back) camera/ })).toBeNull();
  });
});

describe("saved recordings", () => {
  it("plays one through detection, and shows its alerts without saving them", async () => {
    open("/recordings");
    expect(await screen.findByText("(1:15)")).toBeTruthy();
    await press("Watch");
    const video = document.querySelector("video");
    expect(video.src).toBe("https://videos.example/r1.mp4");
    expect(video.crossOrigin).toBe("anonymous");
    await workers[0].send({ type: "ready", backend: "webgpu" });
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce();

    const incident = { type: "intrusion", zoneName: "Gate", severity: "high", trackId: 1 };
    await workers[0].send({
      type: "result",
      tracks: [],
      incidents: [{ ...incident, timestamp: performance.now() }],
      width: 640,
      height: 360,
      durationMs: 50,
    });
    expect(screen.getByRole("alert").textContent).toContain("Intrusion in Gate");
    expect(api.post).not.toHaveBeenCalled();
  });

  it("asks for a new link when the video stops working", async () => {
    open("/recordings");
    await screen.findByText("(1:15)");
    await press("Watch");
    fireEvent.error(document.querySelector("video"));
    await press("Try again");
    const links = api.get.mock.calls.filter(([url]) => url === "/recordings/r1/video");
    expect(links).toHaveLength(2);
    expect(document.querySelector("video")).toBeTruthy();
  });

  it("deletes one after asking", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    open("/recordings");
    await screen.findByText("(1:15)");
    await press("Delete");
    expect(confirm).toHaveBeenCalledOnce();
    expect(api.delete).not.toHaveBeenCalled();
    await press("Delete");
    expect(api.delete).toHaveBeenCalledWith("/recordings/r1");
    expect(await screen.findByText(/No recordings yet/)).toBeTruthy();
  });

  it("need an account", async () => {
    answers["/auth/me"] = signedOut;
    open("/recordings");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Sign in" })).toBeTruthy());
  });
});
