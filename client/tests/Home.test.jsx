import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../src/api/axios.js";
import Home from "../src/pages/Home.jsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Home", () => {
  it("shows the API as connected", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: { status: "ok" } });
    render(<Home />, { wrapper: MemoryRouter });
    expect(await screen.findByText("API and database connected")).toBeTruthy();
  });

  it("separates a database failure from an unreachable API", async () => {
    vi.spyOn(api, "get").mockRejectedValue({ response: { data: { status: "degraded" } } });
    render(<Home />, { wrapper: MemoryRouter });
    expect(await screen.findByText(/database is unavailable/)).toBeTruthy();
  });

  it("does not report success when /api returns the HTML page", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: "<!doctype html>" });
    render(<Home />, { wrapper: MemoryRouter });
    expect(await screen.findByText("Could not reach the API")).toBeTruthy();
  });
});
