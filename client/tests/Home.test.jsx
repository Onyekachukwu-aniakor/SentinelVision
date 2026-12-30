import { existsSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ThemeProvider } from "../src/context/ThemeContext.jsx";
import Home from "../src/pages/Home.jsx";

let play;
let pause;
let observers;
let reduced;

const open = () => render(<Home />, { wrapper: MemoryRouter });
const scrollTo = (index, isIntersecting = true) =>
  act(async () => observers[index]([{ isIntersecting }]));
const step = (name) => screen.getByRole("button", { name: new RegExp(`^${name}`) });

beforeEach(() => {
  observers = [];
  reduced = false;
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback) {
        observers.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("leads to the demo", () => {
  open();
  const demo = screen.getByRole("link", { name: "Try the live demo" });
  expect(demo.getAttribute("href")).toBe("/demo");
});

it("shows only the author and the portfolio in the footer", () => {
  open();
  const footer = screen.getByRole("contentinfo");
  expect(footer.textContent).toBe(
    "© 2026 Aniakor Onyekachukwu. All rights reserved.My Portfolio",
  );
  expect(within(footer).getByRole("link", { name: "My Portfolio" }).href).toBe(
    "https://myportfolio-two-iota-99.vercel.app/",
  );
});

it("shows pictures of the app in the chosen theme", () => {
  render(
    <ThemeProvider>
      <Home />
    </ThemeProvider>,
    { wrapper: MemoryRouter },
  );
  const picture = () => screen.getByAltText(/^The Analytics page/).getAttribute("src");
  expect(picture()).toBe("/home-analytics-dark.jpg");
  const select = screen.getByLabelText("Theme");
  for (const { value } of select.options) {
    fireEvent.change(select, { target: { value } });
    expect(picture()).toBe(`/home-analytics-${value}.jpg`);
    for (const name of ["analytics", "demo"]) {
      expect(existsSync(`public/home-${name}-${value}.jpg`)).toBe(true);
    }
  }
  delete document.documentElement.dataset.theme;
});

it("plays a clip only while it is on the screen", async () => {
  open();
  expect(play).not.toHaveBeenCalled();
  await scrollTo(0);
  expect(play).toHaveBeenCalledOnce();
  pause.mockClear();
  await scrollTo(0, false);
  expect(pause).toHaveBeenCalledOnce();
});

it("does not start a clip by itself when the visitor prefers less motion", async () => {
  reduced = true;
  open();
  await scrollTo(0);
  expect(play).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("button", { name: "Play the video" })[0]);
  expect(play).toHaveBeenCalledOnce();
});

it("waits for a click when the browser blocks a clip from starting", async () => {
  play.mockRejectedValueOnce(Object.assign(new Error(), { name: "NotAllowedError" }));
  open();
  await scrollTo(0);
  expect(screen.getAllByRole("button", { name: "Play the video" })).toHaveLength(1);
});

it("credits the video beside both clips, as its licence asks", () => {
  open();
  expect(screen.getAllByRole("link", { name: /Intel/ })).toHaveLength(2);
  expect(screen.getAllByRole("link", { name: "CC BY 4.0" })).toHaveLength(2);
});

it("draws more with each step", () => {
  open();
  const person = () => screen.getAllByTestId("person")[1].textContent;
  expect(step("Raise one alert").getAttribute("aria-pressed")).toBe("true");
  expect(person()).toBe("Person #610.0 s in Walkway");

  fireEvent.click(step("Find people"));
  expect(person()).toMatch(/^Person \d+%$/);
  expect(screen.queryByText("Loitering in Walkway")).toBeNull();

  fireEvent.click(step("Follow them"));
  expect(person()).toBe("Person #6");

  fireEvent.click(step("Check the zones"));
  expect(person()).toContain("s in Walkway");
  expect(screen.queryByText("Loitering in Walkway")).toBeNull();
});
