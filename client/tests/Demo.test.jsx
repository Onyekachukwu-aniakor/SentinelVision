import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import api from "../src/api/axios.js";
import Demo from "../src/pages/Demo.jsx";

let workers;
let play;
let pause;

class FakeWorker extends EventTarget {
  constructor() {
    super();
    this.postMessage = vi.fn();
    this.terminate = vi.fn();
    workers.push(this);
  }

  async send(data) {
    await act(async () => {
      this.dispatchEvent(new MessageEvent("message", { data }));
    });
  }
}

const button = (name) => screen.getByRole("button", { name });
const video = () => screen.getByLabelText(/Demo video/);
const open = () => render(<Demo />, { wrapper: MemoryRouter });

beforeEach(() => {
  workers = [];
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ clearRect: vi.fn() });
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  delete navigator.connection;
  delete URL.createObjectURL;
  delete URL.revokeObjectURL;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("starts the video when the model is ready, and shows an alert without saving it", async () => {
  const requests = ["get", "post", "put"].map((method) => vi.spyOn(api, method));
  open();
  expect(play).not.toHaveBeenCalled();

  await workers[0].send({ type: "ready", backend: "webgpu" });
  expect(play).toHaveBeenCalledOnce();
  const { zones } = workers[0].postMessage.mock.lastCall[0];
  expect(zones.map(({ type }) => type)).toEqual(["restricted", "monitored"]);

  await workers[0].send({
    type: "result",
    tracks: [],
    incidents: [
      {
        type: "intrusion",
        zoneId: zones[0].id,
        zoneName: zones[0].name,
        severity: "high",
        trackId: 2,
        timestamp: performance.now(),
      },
    ],
    photo: new Blob(["jpeg"]),
    width: 960,
    height: 540,
    durationMs: 50,
  });
  expect(screen.getByRole("alert").textContent).toContain(`Intrusion in ${zones[0].name}`);
  expect(screen.getByAltText("The moment of the alert").src).toBe("blob:photo");
  expect(screen.queryByRole("button", { name: "Delete photo" })).toBeNull();
  for (const request of requests) expect(request).not.toHaveBeenCalled();

  cleanup();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:photo");
  expect(workers[0].terminate).toHaveBeenCalled();
});

it("pauses, and plays again after the end", async () => {
  open();
  await workers[0].send({ type: "ready", backend: "webgpu" });
  pause.mockClear();
  fireEvent.click(button("Pause"));
  expect(pause).toHaveBeenCalledOnce();
  fireEvent.click(button("Play"));
  expect(play).toHaveBeenCalledTimes(2);

  fireEvent.ended(video());
  fireEvent.click(button("Play again"));
  expect(play).toHaveBeenCalledTimes(3);
  expect(button("Pause")).toBeTruthy();
});

it("waits for a click when the browser blocks the video from starting", async () => {
  play.mockRejectedValueOnce(Object.assign(new Error(), { name: "NotAllowedError" }));
  open();
  await workers[0].send({ type: "ready", backend: "webgpu" });
  fireEvent.click(button("Play"));
  expect(play).toHaveBeenCalledTimes(2);
});

it("downloads nothing large until asked when the browser is saving data", () => {
  Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
  open();
  expect(workers).toHaveLength(0);
  fireEvent.click(button("Play"));
  expect(workers).toHaveLength(1);
});

it("says when the video cannot be loaded", () => {
  open();
  fireEvent.error(video());
  expect(screen.getByText("The demo video could not be loaded")).toBeTruthy();
  expect(button("Pause").disabled).toBe(true);
});
