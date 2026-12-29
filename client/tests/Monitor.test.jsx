import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Monitor from "../src/pages/Monitor.jsx";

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
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  return { track, getUserMedia: vi.fn().mockResolvedValue(stream) };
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
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  cleanup();
  delete navigator.mediaDevices;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Monitor", () => {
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

    workers[0].send({ type: "error", stage: "load" });
    expect(screen.getByText("The detection model could not be loaded")).toBeTruthy();
    expect(workers[0].terminate).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(workers).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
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
      width: 640,
      height: 480,
      durationMs: 100,
    });

    expect(screen.getByText(/People in view/).textContent).toContain("People in view: 2");
    const { fillText } = HTMLCanvasElement.prototype.getContext();
    expect(fillText.mock.calls.map(([label]) => label)).toEqual(["#4 90%", "#7 90%"]);
  });

  it("turns the camera off when stopped", async () => {
    const camera = fakeCamera();
    await startMonitor(camera);
    fireEvent.click(screen.getByRole("button", { name: "Stop camera" }));
    expect(camera.track.stop).toHaveBeenCalled();
  });
});
