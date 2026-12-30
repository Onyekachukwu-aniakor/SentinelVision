import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Monitor from "../src/pages/Monitor.jsx";
import { reportError } from "../src/utils/reportError.js";

vi.mock("../src/utils/reportError.js", () => ({ reportError: vi.fn() }));

let workers;

class FakeWorker extends EventTarget {
  constructor() {
    super();
    this.postMessage = vi.fn();
    this.terminate = vi.fn();
    workers.push(this);
  }

  send(data) {
    act(() => {
      this.dispatchEvent(new MessageEvent("message", { data }));
    });
  }
}

function fakeCamera() {
  const track = Object.assign(new EventTarget(), {
    stop: vi.fn(),
    getSettings: () => ({ deviceId: "d1" }),
  });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  return {
    track,
    getUserMedia: vi.fn().mockResolvedValue(stream),
    enumerateDevices: vi.fn().mockResolvedValue([
      { kind: "videoinput", deviceId: "d1", label: "Laptop camera" },
      { kind: "audioinput", deviceId: "m1", label: "Microphone" },
      { kind: "videoinput", deviceId: "d2", label: "USB camera" },
    ]),
  };
}

async function startMonitor(mediaDevices) {
  Object.defineProperty(navigator, "mediaDevices", { value: mediaDevices, configurable: true });
  render(<Monitor />, { wrapper: MemoryRouter });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
  });
}

beforeEach(() => {
  workers = [];
  localStorage.setItem("camera notice seen", "yes");
  reportError.mockClear();
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete navigator.mediaDevices;
  delete navigator.connection;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Monitor", () => {
  it("shows the camera notice once, before asking for the camera", async () => {
    localStorage.clear();
    const camera = fakeCamera();
    await startMonitor(camera);
    expect(screen.getByRole("heading", { name: "Before you start the camera" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(camera.getUserMedia).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /I understand/ })));
    expect(camera.getUserMedia).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Stop camera" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Start camera" })));
    expect(camera.getUserMedia).toHaveBeenCalledTimes(2);
  });

  it("downloads the model before the camera starts, unless the browser is saving data", () => {
    render(<Monitor />, { wrapper: MemoryRouter });
    expect(workers).toHaveLength(1);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    cleanup();

    Object.defineProperty(navigator, "connection", {
      value: { saveData: true },
      configurable: true,
    });
    render(<Monitor />, { wrapper: MemoryRouter });
    expect(workers).toHaveLength(1);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("switches to another video device and remembers it", async () => {
    const camera = fakeCamera();
    await startMonitor(camera);
    const select = screen.getByLabelText("Video from");
    expect([...select.options].map(({ text }) => text)).toEqual(["Laptop camera", "USB camera"]);

    await act(async () => fireEvent.change(select, { target: { value: "d2" } }));
    expect(camera.track.stop).toHaveBeenCalledOnce();
    expect(camera.getUserMedia.mock.lastCall[0].video.deviceId).toEqual({ exact: "d2" });
    expect(localStorage.getItem("video device visitor")).toBe("d2");
    expect(screen.queryByRole("button", { name: "Add camera" })).toBeNull();

    // Unplugged since: any other camera is better than an error.
    const missing = Object.assign(new Error(), { name: "OverconstrainedError" });
    camera.getUserMedia.mockRejectedValueOnce(missing);
    fireEvent.click(screen.getByRole("button", { name: "Stop camera" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Start camera" })));
    expect(camera.getUserMedia.mock.lastCall[0].video.deviceId).toBeUndefined();
    expect(screen.getByRole("button", { name: "Stop camera" })).toBeTruthy();
  });

  it("opens other pages in a new tab while the camera is on", async () => {
    await startMonitor(fakeCamera());
    expect(screen.getByRole("link", { name: "History" }).target).toBe("_blank");
    fireEvent.click(screen.getByRole("button", { name: "Stop camera" }));
    expect(screen.getByRole("link", { name: "History" }).target).toBe("");
  });

  it.each([
    ["NotAllowedError", "Camera access was denied"],
    ["NotFoundError", "No camera found"],
    ["SomethingElse", "The camera could not be opened"],
  ])("explains a %s from the camera", async (name, title) => {
    const error = Object.assign(new Error(), { name });
    await startMonitor({ getUserMedia: vi.fn().mockRejectedValue(error) });
    expect(screen.getByRole("alert").textContent).toContain(title);
  });

  it("explains a browser without camera support", async () => {
    await startMonitor(undefined);
    expect(screen.getByText("This browser cannot open the camera")).toBeTruthy();
  });

  it("shows loading progress, then says when WebGPU is missing", async () => {
    await startMonitor(fakeCamera());

    workers[0].send({ type: "progress", percent: 40 });
    expect(screen.getByRole("progressbar").value).toBe(40);

    workers[0].send({ type: "ready", backend: "wasm" });
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText(/WebGPU is not available/)).toBeTruthy();
  });

  it("starts a new worker when a failed model load is retried", async () => {
    await startMonitor(fakeCamera());

    workers[0].send({ type: "error", step: "load" });
    expect(screen.getByText("The detection model could not be loaded")).toBeTruthy();
    expect(workers[0].terminate).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(workers).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports a detection error to Sentry", async () => {
    await startMonitor(fakeCamera());
    const error = new Error("Out of memory");
    const debugIds = { stack: "id" };

    workers[0].send({ type: "error", step: "detect", error, debugIds });
    expect(screen.getByText("Detection stopped working")).toBeTruthy();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(error, {
      debugIds,
      tags: { vision: "detect" },
    });
  });

  it("reports a problem that detection survives as a warning, without a message", async () => {
    await startMonitor(fakeCamera());

    workers[0].send({ type: "warning", step: "webgpu", error: new Error("Device lost") });
    expect(reportError.mock.lastCall[1]).toMatchObject({ level: "warning" });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(workers[0].terminate).not.toHaveBeenCalled();
  });

  it("reports a worker that could not be downloaded, but not an uncaught error twice", async () => {
    await startMonitor(fakeCamera());
    act(() => workers[0].dispatchEvent(new Event("error")));
    expect(screen.getByText("The detection model could not be loaded")).toBeTruthy();
    expect(reportError).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    act(() => workers[1].dispatchEvent(new ErrorEvent("error", { message: "Broken" })));
    expect(reportError).toHaveBeenCalledOnce();
  });

  it("asks for weak boxes and counts tracked people", async () => {
    HTMLCanvasElement.prototype.getContext.mockReturnValue({
      clearRect: vi.fn(),
      strokeRect: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: () => ({ width: 50 }),
    });
    await startMonitor(fakeCamera());
    expect(workers[0].postMessage.mock.calls[0][0].scoreThreshold).toBeLessThanOrEqual(0.1);

    const person = { className: "person", score: 0.9, x1: 0, y1: 0, x2: 50, y2: 90 };
    workers[0].send({ type: "ready", backend: "webgpu" });
    workers[0].send({
      type: "result",
      tracks: [
        { ...person, trackId: 4 },
        { ...person, trackId: 7 },
      ],
      incidents: [],
      width: 640,
      height: 480,
      durationMs: 100,
    });

    expect(screen.getByText(/People in view/).textContent).toContain("People in view: 2");
    const { fillText } = HTMLCanvasElement.prototype.getContext();
    expect(fillText.mock.calls.map(([label]) => label)).toEqual(["#4 90%", "#7 90%"]);
  });

  it("sends a drawn zone to the worker and shows one alert for its incident", async () => {
    await startMonitor(fakeCamera());
    HTMLCanvasElement.prototype.getContext.mockReturnValue({ clearRect: vi.fn() });
    workers[0].send({ type: "ready", backend: "webgpu" });

    fireEvent.click(screen.getByRole("button", { name: "Add zone" }));
    const save = screen.getByRole("button", { name: "Save zone" });
    const overlay = screen.getByTestId("zone-overlay");
    overlay.getBoundingClientRect = () => ({ left: 100, top: 50, width: 200, height: 100 });
    fireEvent.click(overlay, { clientX: 150, clientY: 100 });
    fireEvent.click(overlay, { clientX: 299, clientY: 100 });
    expect(save.disabled).toBe(true);
    fireEvent.click(overlay, { clientX: 200, clientY: 149 });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " Door " } });
    await act(async () => fireEvent.click(save));

    const { type, zones } = workers[0].postMessage.mock.lastCall[0];
    expect(type).toBe("zones");
    expect(zones).toEqual([
      {
        id: expect.any(String),
        name: "Door",
        type: "restricted",
        // The last two corners were close to an edge, so they snapped to it.
        points: [
          { x: 0.25, y: 0.5 },
          { x: 1, y: 0.5 },
          { x: 0.5, y: 1 },
        ],
        thresholdSeconds: 3,
        maxPeople: null,
        severity: "medium",
      },
    ]);

    const result = { type: "result", tracks: [], width: 640, height: 480, durationMs: 100 };
    const incident = {
      type: "intrusion",
      zoneId: zones[0].id,
      zoneName: "Door",
      severity: "medium",
      trackId: 4,
      timestamp: 5000,
    };
    workers[0].send({ ...result, incidents: [incident] });
    workers[0].send({ ...result, incidents: [] });
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert").textContent).toContain("Intrusion in Door");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete Door" })));
    expect(workers[0].postMessage.mock.lastCall[0]).toEqual({ type: "zones", zones: [] });
  });

  it("uses the longer default time for a monitored zone", async () => {
    await startMonitor(fakeCamera());
    fireEvent.click(screen.getByRole("button", { name: "Add zone" }));
    fireEvent.click(screen.getByRole("button", { name: "Use whole view" }));
    fireEvent.change(screen.getByLabelText("Type"), { target: { value: "monitored" } });
    expect(screen.getByLabelText("Alert after (seconds)").value).toBe("60");
  });

  it("saves a crowd zone with its limit, and shows its alert without naming a person", async () => {
    await startMonitor(fakeCamera());
    workers[0].send({ type: "ready", backend: "webgpu" });
    fireEvent.click(screen.getByRole("button", { name: "Add zone" }));
    expect(screen.queryByLabelText("Most people allowed")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Use whole view" }));
    fireEvent.change(screen.getByLabelText("Type"), { target: { value: "crowd" } });
    expect(screen.getByLabelText("Alert after (seconds)").value).toBe("10");
    const limit = screen.getByLabelText("Most people allowed");
    expect(limit.value).toBe("5");
    fireEvent.change(limit, { target: { value: "2" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save zone" })));

    const { zones } = workers[0].postMessage.mock.lastCall[0];
    expect(zones).toMatchObject([{ type: "crowd", maxPeople: 2, thresholdSeconds: 10 }]);
    expect(screen.getByText("Crowd limit 2, 10 s, medium")).toBeTruthy();

    const incident = {
      type: "crowding",
      zoneId: zones[0].id,
      zoneName: "Zone 1",
      severity: "medium",
      trackId: 4,
      timestamp: 5000,
    };
    HTMLCanvasElement.prototype.getContext.mockReturnValue({ clearRect: vi.fn() });
    const result = { type: "result", tracks: [], width: 640, height: 480, durationMs: 100 };
    workers[0].send({ ...result, incidents: [incident] });
    const alert = screen.getByRole("alert").textContent;
    expect(alert).toContain("Too many people in Zone 1");
    expect(alert).not.toContain("Person");
  });

  it("turns the camera off when stopped", async () => {
    const camera = fakeCamera();
    await startMonitor(camera);
    fireEvent.click(screen.getByRole("button", { name: "Stop camera" }));
    expect(camera.track.stop).toHaveBeenCalled();
  });
});
