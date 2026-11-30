import { useEffect, useState } from "react";
import { Analytics as VercelAnalytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { isReloadingForStaleChunk } from "../utils/preload-recovery.js";

// Privacy-respecting analytics layer. Loads Vercel Web Analytics +
// Speed Insights ONLY when:
//   1. The user hasn't set Do-Not-Track / Global Privacy Control, and
//   2. The user hasn't toggled the localStorage opt-out
//
// Both signals are checked on mount and cached. The localStorage key
// matches what /privacy documents so users can paste it into DevTools
// to opt out without finding a UI toggle.
//
// Vercel's analytics is cookieless — the visitor identity is a hash
// derived from the daily-rotating salt + user-agent. No PII, no
// fingerprinting, no third-party trackers.
//
// <Analytics /> is mounted once, in main.jsx, for every path except /embed,
// and stays off in the Figma plugin (see isOptedOut).
const OPT_OUT_KEY = "gs_optout";

// The Figma plugin loads the studio at /?plugin=figma. /privacy promises a
// globe in the plugin loads neither Vercel Analytics nor Speed Insights, so
// plugin mode counts as opted out. Read once at startup too, in case the
// studio later rewrites the address without the parameter.
const pluginParam = () => new URLSearchParams(window.location.search).get("plugin") === "figma";
const STARTED_IN_FIGMA_PLUGIN = typeof window !== "undefined" && pluginParam();

const isOptedOut = () => {
  if (typeof window === "undefined") return true;
  if (STARTED_IN_FIGMA_PLUGIN || pluginParam()) return true;
  if (["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)) return true;
  if (window.navigator.doNotTrack === "1") return true;
  // GPC is the W3C-standard signal modern privacy-conscious browsers use.
  if (window.navigator.globalPrivacyControl === true) return true;
  try {
    if (window.localStorage?.getItem(OPT_OUT_KEY) === "true") return true;
  } catch {
    // Storage blocked — treat as opt-out for safety.
    return true;
  }
  return false;
};

export const Analytics = () => {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    setEnabled(!isOptedOut());
  }, []);

  if (!enabled) return null;

  return (
    <>
      <VercelAnalytics />
      <SpeedInsights />
    </>
  );
};

// Programmatic event tracking — guarded by the same opt-out signals.
// Called from the action sites, always AFTER the action succeeds:
// applyLook fires preset_applied, opening the export dialog fires
// export_opened (from: button, shortcut or palette), the App.jsx export
// and copy handlers fire export_completed (format + active look, no PII),
// the export modal's Share, MCP and Skill tabs fire share_clicked on copy,
// and Open in CodePen fires it once the pen is posted, since CodePen's
// answer can't be read. Two properties at most, the Pro plan's per-event
// limit. The event names here must stay in sync with what /privacy
// discloses (privacy-page.jsx).
export const track = (name, properties) => {
  if (isOptedOut()) return;
  // Lazy-load the track helper so importing it doesn't pull the
  // analytics bundle until the first event fires.
  import("@vercel/analytics")
    .then((mod) => mod.track(name, properties))
    .catch(() => {});
};

// The Figma plugin loads no analytics (see isOptedOut). It sends one empty
// request per insert instead, counted by route in Vercel's request metrics
// (api/plugin-insert.js), so we know how many designs land in Figma files.
// Do Not Track, Global Privacy Control and the gs_optout key stop it. Storage
// the plugin's frame can't read isn't an opt-out here: the request carries
// nothing to protect.
export const countPluginInsert = () => {
  if (typeof window === "undefined" || typeof navigator.sendBeacon !== "function") return;
  if (["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)) return;
  if (navigator.doNotTrack === "1" || navigator.globalPrivacyControl === true) return;
  try {
    if (window.localStorage?.getItem(OPT_OUT_KEY) === "true") return;
  } catch {
    // Unreadable storage holds no opt-out to honor.
  }
  try {
    navigator.sendBeacon("/api/plugin-insert");
  } catch {
    // A count is never worth an error.
  }
};

// Client errors (a render crash an ErrorBoundary caught, a lost WebGL
// context, a failed export) as a custom event, so launch-week failures
// aren't invisible.
// Two properties, the Pro plan's per-event limit; msg is cut to 200
// characters (Vercel caps values at 255). Unlike track(), this can't wait
// for <Analytics />: the root boundary catches first-render crashes, which
// unmount it before its effect runs. Without window.va, @vercel/analytics'
// track() is a no-op, so inject the script (it queues the event until it
// loads; inject() skips a script that is already in the page, so a later
// <Analytics /> mount adds no second one). Never on /embed, the one path
// main.jsx doesn't mount <Analytics /> on: a customer's iframe gets no
// analytics script, so its errors stay local. A stale chunk that already
// triggered a reload isn't reported: the reload recovers it.
export const trackClientError = (where, error) => {
  if (isOptedOut() || window.location.pathname.startsWith("/embed")) return;
  if (isReloadingForStaleChunk()) return;
  const msg = String(error?.message || error || "unknown").slice(0, 200);
  import("@vercel/analytics")
    .then((mod) => {
      if (!window.va) mod.inject({ framework: "react" });
      mod.track("client_error", { where, msg });
    })
    .catch(() => {});
};
