// @vitest-environment-options {"url": "https://globestudio.app/"}
// (analytics is off on localhost, jsdom's default host)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inject, track as vercelTrack } from "@vercel/analytics";
import { isReloadingForStaleChunk } from "../utils/preload-recovery.js";
import { render } from "@testing-library/react";
import { Analytics, countPluginInsert, track, trackClientError } from "./analytics.jsx";

// inject() stands up the window.va queue like the real one does.
vi.mock("@vercel/analytics", () => ({
  track: vi.fn(),
  inject: vi.fn(() => {
    window.va = () => {};
  }),
}));

vi.mock("../utils/preload-recovery.js", () => ({ isReloadingForStaleChunk: vi.fn(() => false) }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe("trackClientError", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete window.va;
    window.history.replaceState(null, "", "/");
  });

  it("sends a client_error event with where and a message capped at 200 characters", async () => {
    trackClientError("root", new Error("x".repeat(500)));
    await vi.waitFor(() => expect(vercelTrack).toHaveBeenCalledTimes(1));
    const [name, properties] = vercelTrack.mock.calls[0];
    expect(name).toBe("client_error");
    expect(Object.keys(properties)).toEqual(["where", "msg"]);
    expect(properties.where).toBe("root");
    expect(properties.msg).toBe("x".repeat(200));
  });

  it("injects the analytics script before tracking when <Analytics /> never mounted", async () => {
    // A first-render crash unmounts <Analytics /> before its effect runs: no
    // window.va yet, so a bare track() would drop the event.
    trackClientError("root", new Error("Failed to fetch dynamically imported module"));
    await vi.waitFor(() => expect(vercelTrack).toHaveBeenCalledTimes(1));
    expect(inject).toHaveBeenCalledTimes(1);
    expect(inject).toHaveBeenCalledWith({ framework: "react" });
    expect(inject.mock.invocationCallOrder[0]).toBeLessThan(vercelTrack.mock.invocationCallOrder[0]);
  });

  it("does not inject a second script when analytics is already loaded", async () => {
    window.va = vi.fn();
    trackClientError("globe", new Error("boom"));
    await vi.waitFor(() => expect(vercelTrack).toHaveBeenCalledTimes(1));
    expect(inject).not.toHaveBeenCalled();
  });

  it("sends nothing and injects nothing on /embed", async () => {
    window.history.replaceState(null, "", "/embed?look=halftone");
    trackClientError("webgl", "context lost");
    trackClientError("embed", new Error("boom"));
    await settle();
    expect(inject).not.toHaveBeenCalled();
    expect(vercelTrack).not.toHaveBeenCalled();
    expect(window.va).toBeUndefined();
  });

  it("does not report a stale chunk that already triggered a reload", async () => {
    isReloadingForStaleChunk.mockReturnValueOnce(true);
    trackClientError("root", new Error("Failed to fetch dynamically imported module"));
    await settle();
    expect(inject).not.toHaveBeenCalled();
    expect(vercelTrack).not.toHaveBeenCalled();
  });

  it("sends nothing and injects nothing in the Figma plugin, as /privacy promises", async () => {
    window.history.replaceState(null, "", "/?plugin=figma&app=1");
    trackClientError("globe", new Error("boom"));
    track("preset_applied", { look: "halftone" });
    await settle();
    expect(inject).not.toHaveBeenCalled();
    expect(vercelTrack).not.toHaveBeenCalled();
    const { container } = render(<Analytics />);
    await settle();
    expect(container.innerHTML).toBe("");
  });

  it("sends nothing when the visitor opted out", async () => {
    window.localStorage.setItem("gs_optout", "true");
    trackClientError("webgl", "context lost");
    await settle();
    expect(inject).not.toHaveBeenCalled();
    expect(vercelTrack).not.toHaveBeenCalled();
  });
});

// The Figma plugin loads no analytics; it counts inserts with one empty
// request each (api/plugin-insert.js), as /privacy says.
describe("countPluginInsert", () => {
  let beacon;
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.removeItem("gs_optout");
    window.history.replaceState(null, "", "/?plugin=figma&cb=1");
    beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: beacon });
  });
  afterEach(() => {
    delete navigator.sendBeacon;
    delete navigator.doNotTrack;
    delete navigator.globalPrivacyControl;
    vi.restoreAllMocks();
  });

  it("sends one empty request to /api/plugin-insert, and loads no analytics", async () => {
    countPluginInsert();
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(beacon).toHaveBeenCalledWith("/api/plugin-insert");
    await settle();
    expect(inject).not.toHaveBeenCalled();
    expect(vercelTrack).not.toHaveBeenCalled();
  });

  it("sends nothing with Do Not Track, Global Privacy Control or the opt-out key", () => {
    for (const [signal, value] of [["doNotTrack", "1"], ["globalPrivacyControl", true]]) {
      Object.defineProperty(navigator, signal, { configurable: true, value });
      countPluginInsert();
      delete navigator[signal];
    }
    window.localStorage.setItem("gs_optout", "true");
    countPluginInsert();
    expect(beacon).not.toHaveBeenCalled();
  });

  it("still counts when the plugin's frame can't read storage, which holds no opt-out then", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    countPluginInsert();
    expect(beacon).toHaveBeenCalledTimes(1);
  });
});
