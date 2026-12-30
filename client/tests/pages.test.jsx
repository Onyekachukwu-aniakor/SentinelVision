import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.jsx";
import api from "../src/api/axios.js";
import { AuthProvider } from "../src/context/AuthContext.jsx";
import { ThemeProvider } from "../src/context/ThemeContext.jsx";

const user = { id: "u1", name: "Ada", email: "ada@example.com", emailVerified: true };
const cameras = [
  { id: "c1", name: "Yard" },
  { id: "c2", name: "Shop" },
];
const zone = (id, cameraId, name) => ({
  id,
  cameraId,
  name,
  type: "restricted",
  points: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ],
  thresholdSeconds: 3,
  severity: "high",
});
const incident = (id, change) => ({
  id,
  clientId: `client-${id}`,
  cameraId: "c1",
  cameraName: "Yard",
  type: "intrusion",
  zoneName: `Zone ${id}`,
  severity: "high",
  trackId: 4,
  snapshotUrl: null,
  occurredAt: "2026-12-01T10:00:00.000Z",
  ...change,
});
const day = (number, change) => ({
  day: `2026-12-0${number}`,
  intrusion: 0,
  loitering: 0,
  crowding: 0,
  ...change,
});
const summary = {
  total: 8,
  previousTotal: 2,
  days: [
    day(1),
    day(2, { intrusion: 3, loitering: 1, crowding: 2 }),
    ...[3, 4, 5, 6].map((number) => day(number)),
    day(7, { intrusion: 2 }),
  ],
  hours: Array.from({ length: 24 }, (_, hour) => (hour === 14 ? 8 : 0)),
  severities: { low: 1, medium: 3, high: 4 },
  zones: [{ id: "z1", name: "Gate", cameraName: "Yard", count: 5 }],
};

class FakeWorker extends EventTarget {
  postMessage() {}
  terminate() {}
}

let answers;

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

const press = (name) => fireEvent.click(screen.getByRole("button", { name }));
const choose = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const lastParams = (url) => api.get.mock.calls.findLast(([called]) => called === url)[1].params;

beforeEach(() => {
  vi.stubGlobal("Worker", FakeWorker);
  answers = {
    "/auth/me": () => ({ user }),
    "/cameras": () => ({ cameras }),
    "/zones": () => ({ zones: [zone("z1", "c1", "Gate"), zone("z2", "c2", "Till")] }),
    "/incidents": () => ({ incidents: [incident("i1")], hasMore: false }),
    "/incidents/summary": () => summary,
  };
  vi.spyOn(api, "get").mockImplementation(async (url, config) => ({
    data: answers[url](config?.params),
  }));
  vi.spyOn(api, "delete").mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("assistant", () => {
  const box = () => screen.getByLabelText("Your question");
  async function ask(question) {
    fireEvent.change(await screen.findByLabelText("Your question"), {
      target: { value: question },
    });
    press("Ask");
  }

  it("asks, remembers the conversation, and can start again", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { answer: "There were 7." } });
    open("/assistant");
    fireEvent.click(await screen.findByRole("button", { name: /last week/ }));
    expect(screen.getByText("Checking your alerts…")).toBeTruthy();
    await screen.findByText("There were 7.");

    await ask("And before that?");
    await waitFor(() => expect(screen.getAllByText("There were 7.")).toHaveLength(2));
    const [url, body] = post.mock.lastCall;
    expect(url).toBe("/assistant");
    expect(body.timeZone).toBeTruthy();
    expect(body.messages).toEqual([
      { role: "user", content: "How many alerts were there last week?" },
      { role: "assistant", content: "There were 7." },
      { role: "user", content: "And before that?" },
    ]);

    press("Start again");
    expect(screen.queryByText("There were 7.")).toBeNull();
    expect(screen.getByRole("button", { name: /last week/ })).toBeTruthy();
  });

  it("says what went wrong and keeps the question", async () => {
    const message = "The assistant has not been set up yet.";
    vi.spyOn(api, "post").mockRejectedValue({ response: { status: 503, data: { message } } });
    open("/assistant");
    await ask("How many?");
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(box().value).toBe("How many?");
  });

  it("needs an account", async () => {
    answers["/auth/me"] = () => {
      throw { response: { status: 401 } };
    };
    open("/assistant");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
  });
});

describe("getting around", () => {
  it("returns to the page a visitor asked for, with its filters, after signing in", async () => {
    answers["/auth/me"] = () => {
      throw Object.assign(new Error(), { response: { status: 401, data: {} } });
    };
    vi.spyOn(api, "post").mockResolvedValue({ data: { user } });
    open("/incidents?severity=high");
    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: user.email } });
    choose("Password", "secret");
    press("Sign in");
    expect(await screen.findByRole("heading", { name: "History" })).toBeTruthy();
    await screen.findByText("Intrusion in Zone i1");
    expect(lastParams("/incidents").severity).toBe("high");
  });

  it("opens the pages from the menu icon, and closes it again", async () => {
    open("/incidents");
    await screen.findByText("Intrusion in Zone i1");
    const menu = () => screen.queryByRole("navigation", { name: "Menu" });
    press("Menu");
    const links = within(menu()).getAllByRole("link");
    expect(links.slice(0, 6).map((link) => link.textContent)).toEqual([
      "Demo",
      "Monitor",
      "Recordings",
      "History",
      "Analytics",
      "Assistant",
    ]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(menu()).toBeNull();
    press("Menu");
    fireEvent.pointerDown(document.body);
    expect(menu()).toBeNull();
    press("Menu");
    fireEvent.click(within(menu()).getByRole("link", { name: "Analytics" }));
    expect(await screen.findByRole("heading", { name: "Analytics" })).toBeTruthy();
    expect(menu()).toBeNull();
  });

  it("applies a theme and remembers it", async () => {
    open("/incidents");
    fireEvent.change(await screen.findByLabelText("Theme"), { target: { value: "sunset" } });
    expect(document.documentElement.dataset.theme).toBe("sunset");
    expect(localStorage.getItem("theme")).toBe("sunset");
  });

  it("explains an address that does not exist", async () => {
    open("/nowhere");
    expect(await screen.findByRole("heading", { name: /not found/i })).toBeTruthy();
  });
});

describe("history", () => {
  it("filters by whole days where the user is, and clears the filters", async () => {
    open("/incidents");
    await screen.findByText("Intrusion in Zone i1");
    await screen.findByRole("option", { name: "Shop" });
    choose("From", "2026-12-01");
    choose("To", "2026-12-02");
    choose("Camera", "c2");
    choose("Type", "loitering");
    await waitFor(() =>
      expect(lastParams("/incidents")).toMatchObject({
        from: new Date(2026, 11, 1).toISOString(),
        to: new Date(2026, 11, 3).toISOString(),
        cameraId: "c2",
        type: "loitering",
      }),
    );

    answers["/incidents"] = () => ({ incidents: [], hasMore: false });
    choose("Severity", "low");
    expect(await screen.findByText("No alerts match these filters.")).toBeTruthy();
    press("Clear filters");
    expect(await screen.findByText(/No alerts yet/)).toBeTruthy();
  });

  it("loads older alerts from where the list ends", async () => {
    answers["/incidents"] = ({ beforeId }) =>
      beforeId
        ? { incidents: [incident("i2")], hasMore: false }
        : { incidents: [incident("i1")], hasMore: true };
    open("/incidents");
    fireEvent.click(await screen.findByRole("button", { name: "Show older alerts" }));
    expect(await screen.findByText("Intrusion in Zone i2")).toBeTruthy();
    expect(screen.getByText("Intrusion in Zone i1")).toBeTruthy();
    expect(lastParams("/incidents")).toMatchObject({
      before: "2026-12-01T10:00:00.000Z",
      beforeId: "i1",
    });
    expect(screen.queryByRole("button", { name: "Show older alerts" })).toBeNull();
  });

  it("deletes a photo and an alert, and keeps the alert when that fails", async () => {
    answers["/incidents"] = () => ({
      incidents: [incident("i1", { snapshotUrl: "https://images.example/1.jpg" })],
      hasMore: false,
    });
    open("/incidents");
    fireEvent.click(await screen.findByRole("button", { name: "Delete photo" }));
    await waitFor(() => expect(screen.queryByRole("img")).toBeNull());

    api.delete.mockRejectedValueOnce(new Error("Network Error"));
    press("Delete");
    expect((await screen.findByRole("alert")).textContent).toMatch(/could not be deleted/);
    press("Delete");
    await waitFor(() => expect(screen.queryByText("Intrusion in Zone i1")).toBeNull());
    expect(api.delete).toHaveBeenLastCalledWith("/incidents/i1");
  });

  it("offers to load again after a failure", async () => {
    const working = answers["/incidents"];
    answers["/incidents"] = () => {
      throw new Error("Network Error");
    };
    open("/incidents");
    await screen.findByText("Your alerts could not be loaded");
    answers["/incidents"] = working;
    press("Try again");
    expect(await screen.findByText("Intrusion in Zone i1")).toBeTruthy();
  });
});

describe("analytics", () => {
  const figure = (label) => screen.getByText(label, { selector: "p" }).parentElement.textContent;

  it("shows the figures, the change and a table of the chart", async () => {
    open("/analytics?days=7");
    await screen.findByText("Alerts per day");
    expect(figure("Alerts")).toBe("Alerts86 more than the 7 days before");
    expect(figure("High severity")).toContain("4");
    expect(figure("Busiest zone")).toContain("Gate");
    expect(figure("Busiest hour")).toContain("Alerts: 8");
    expect(lastParams("/incidents/summary")).toMatchObject({
      days: "7",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });

    const table = screen.getAllByRole("table", { hidden: true })[0];
    const rows = within(table).getAllByRole("row", { hidden: true });
    expect([...rows[0].cells].map((cell) => cell.textContent)).toEqual([
      "Day",
      "Intrusion",
      "Loitering",
      "Too many people",
    ]);
    expect(rows).toHaveLength(8);
    expect([...rows[2].cells].slice(1).map((cell) => cell.textContent)).toEqual(["3", "1", "2"]);
  });

  it("moves through the chart with the arrow keys", async () => {
    open("/analytics?days=7");
    const chart = await screen.findByRole("img", { name: /Alerts per day/ });
    const section = chart.closest("section");
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(within(section).getAllByText("3", { selector: "strong" })).toHaveLength(1);
    fireEvent.blur(chart);
    expect(section.querySelector("strong")).toBeNull();
  });

  it("filters by period and camera, and says when there is nothing to show", async () => {
    open("/analytics");
    await screen.findByText("Alerts per day");
    expect(lastParams("/incidents/summary").days).toBe("30");
    await screen.findByRole("option", { name: "Shop" });
    answers["/incidents/summary"] = () => ({
      ...summary,
      total: 0,
      days: summary.days.map(({ day: date }) => ({ day: date, intrusion: 0, loitering: 0 })),
      zones: [],
    });
    choose("Camera", "c2");
    choose("Period", "90");
    expect(await screen.findByText("No alerts in this period.")).toBeTruthy();
    expect(lastParams("/incidents/summary")).toMatchObject({ days: "90", cameraId: "c2" });
  });
});

describe("cameras on the monitor", () => {
  it("shows the zones of the chosen camera, and remembers the choice", async () => {
    open("/monitor");
    expect(await screen.findByRole("button", { name: "Delete Gate" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete Till" })).toBeNull();
    choose("Camera", "c2");
    expect(screen.getByRole("button", { name: "Delete Till" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete Gate" })).toBeNull();

    cleanup();
    open("/monitor");
    expect(await screen.findByRole("button", { name: "Delete Till" })).toBeTruthy();
  });

  it("adds, renames and deletes a camera", async () => {
    vi.spyOn(api, "post").mockResolvedValue({ data: { camera: { id: "c3", name: "Gym" } } });
    vi.spyOn(api, "put").mockResolvedValue({ data: { camera: { id: "c3", name: "Hall" } } });
    open("/monitor");
    fireEvent.click(await screen.findByRole("button", { name: "Add camera" }));
    choose("Camera name", " Gym ");
    press("Save camera");
    await waitFor(() => expect(screen.getByLabelText("Camera").value).toBe("c3"));
    expect(api.post).toHaveBeenCalledWith("/cameras", { name: "Gym" });

    press("Rename camera");
    choose("Camera name", "Hall");
    press("Save camera");
    expect(await screen.findByRole("option", { name: "Hall" })).toBeTruthy();

    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    press("Delete camera");
    expect(confirm).toHaveBeenCalledOnce();
    expect(api.delete).not.toHaveBeenCalled();
    press("Delete camera");
    await waitFor(() => expect(screen.getByLabelText("Camera").value).toBe("c1"));
    expect(api.delete).toHaveBeenCalledWith("/cameras/c3");
  });
});
