import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PHONE_LAYOUT_QUERY, US_COUNTRY_ID, defaultMapZoom } from "./config/constants.js";
import {
  DEFAULT_FLOW_SETTINGS,
  DEFAULT_SPACE_SETTINGS,
  FLOW_BACKGROUND_BASE,
  SPACE_BACKGROUND_BASE,
} from "./config/backgrounds.js";
import { DEFAULT_SHADER_SETTINGS } from "./config/shader-effects.js";
import {
  DEFAULT_GLOBE_SETTINGS,
  GLOBE_MORPH_DURATION,
} from "./config/globe-settings.js";
import { areaOptionByValue, areaOptions } from "./data/geography.js";
import { lookPresets } from "./data/look-presets.js";
import { PRODUCT_CARD_ALT, shareCardUrl } from "./data/share-cards.js";
import { pageHeading } from "./data/preset-seo.js";
import { presetTags } from "./data/preset-tags.js";
import { useUsStatesLoader } from "./hooks/use-us-states-loader.js";
import { useShareConfigImport } from "./hooks/use-share-config-import.js";
import { lookFromPath, useRouteLook } from "./hooks/use-route-look.js";
import { useSheetDrag } from "./hooks/use-sheet-drag.js";
import { useTrackpadZoom } from "./hooks/use-trackpad-zoom.js";
import { useKeyboardShortcuts } from "./hooks/use-keyboard-shortcuts.js";
import { usePrefetchHeavyChunks } from "./hooks/use-prefetch-heavy-chunks.js";
import { clampNumber } from "./utils/math.js";
import { hexToRgb, invertHex } from "./utils/color.js";
import { hexColorsToLegacy, legacyColorsToLinear, pickedGradientToLinear } from "./utils/color-space.js";
import {
  buildShareUrl,
  clearShareConfigFromUrl,
  hasHexColors,
  normalizeConfig,
  parseShareConfig,
} from "./utils/share-config.js";
import {
  createCountryMapData,
  createStateMapData,
  makeFeatureCollection,
} from "./utils/dot-generation.js";
import { viewDotCount } from "./utils/globe-dots.js";
import { createDottedSvg } from "./utils/svg-markup.js";
import { vectorDrops } from "./utils/vector-note.js";
import { centerOfPoints } from "./utils/face-points.js";
import { backgroundKind, exportBackground, previewBackground } from "./utils/canvas-background.js";
import {
  buildExportFilename,
  copyImageToClipboard,
  copyTextToClipboard,
  dataUrlToBlob,
  downloadBlob,
  exportScaleValue,
  pickVideoMimeType,
  probeMp4Support,
  recordCanvasToGifBlob,
  recordCanvasToMp4Blob,
  recordCanvasToVideoBlob,
} from "./utils/export.js";
import {
  clearPersistedState,
  holdPersistedState,
  isPersistedStateHeld,
  releasePersistedState,
  usePersistedState,
} from "./hooks/use-persisted-state.js";
import { usePrefersReducedMotion } from "./hooks/use-prefers-reduced-motion.js";
import { hasWebGL } from "./utils/webgl-support.js";
import { formatSelectionStatus } from "./utils/a11y-status.js";
import { CanvasA11yProxy } from "./components/canvas-a11y-proxy.jsx";
import { ControlPanel } from "./components/control-panel.jsx";
import { ErrorBoundary } from "./components/error-boundary.jsx";
import { NoWebGLFallback } from "./components/no-webgl-fallback.jsx";
import { PresetDetail } from "./components/preset-detail.jsx";
import { updatePresetRoute } from "./utils/preset-route.js";
import { APP_UNLOCK_PATH, matchRoute } from "./utils/route-match.js";
import { ExportModal } from "./components/export-modal.jsx";
import { LooksBar } from "./components/looks-bar.jsx";
import { AboutOverlay } from "./components/about-overlay.jsx";
import { ShortcutsOverlay } from "./components/shortcuts-overlay.jsx";
import { CommandPalette } from "./components/command-palette.jsx";
import { OnboardingHint } from "./components/onboarding-hint.jsx";
import { LowPowerNotice } from "./components/low-power-notice.jsx";
import { countPluginInsert, track, trackClientError } from "./components/analytics.jsx";
import { BrandPage } from "./components/brand-page.jsx";
import { DocsPage } from "./components/docs-page.jsx";
import { ChangelogPage } from "./components/changelog-page.jsx";
import { IntegrationsPage } from "./components/integrations-page.jsx";
// Lazy: the /examples showcase carries heavy hero CSS + globe embeds that
// most visitors never see, so it's split out of the initial payload.
const ExamplesPage = lazy(() =>
  import("./components/examples-page.jsx").then((m) => ({ default: m.ExamplesPage })),
);
const TeaserPage = lazy(() =>
  import("./components/teaser-page.jsx").then((m) => ({ default: m.TeaserPage })),
);
const GalleryPage = lazy(() =>
  import("./components/gallery-page.jsx").then((m) => ({ default: m.GalleryPage })),
);
const ComparePage = lazy(() =>
  import("./components/compare-page.jsx").then((m) => ({ default: m.ComparePage })),
);

// Skeleton shown while the lazy teaser chunk loads — so first-time visitors
// see the hero structure (logo / headline / form) instantly instead of a blank
// void. Self-contained inline styles + a scoped <style> (the teaser's own CSS
// isn't loaded yet during this fallback). Roughly mirrors the hero layout so
// the swap to the real teaser is smooth.
const TeaserSkeleton = () => (
  <div
    aria-hidden="true"
    style={{
      minHeight: "100svh",
      background: "radial-gradient(120% 90% at 50% 0%, #0d1326 0%, #06070d 60%, #04050a 100%)",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    <style>{`
      @keyframes gs-skel { 0%,100% { opacity: .32 } 50% { opacity: .6 } }
      .gs-skel-el { animation: gs-skel 1.6s ease-in-out infinite; }
      @media (prefers-reduced-motion: reduce) { .gs-skel-el { animation: none; opacity: .45 } }
    `}</style>
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 18,
        transform: "translateY(-12vh)",
      }}
    >
      <div className="gs-skel-el" style={{ width: 110, height: 64, borderRadius: 999, background: "rgba(255,255,255,0.10)" }} />
      <div className="gs-skel-el" style={{ width: 300, height: 26, borderRadius: 6, background: "rgba(255,255,255,0.10)" }} />
      <div className="gs-skel-el" style={{ width: 230, height: 26, borderRadius: 6, background: "rgba(255,255,255,0.10)", animationDelay: ".1s" }} />
      <div className="gs-skel-el" style={{ width: 360, height: 13, borderRadius: 6, background: "rgba(255,255,255,0.06)", marginTop: 6, animationDelay: ".15s" }} />
      <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
        <div className="gs-skel-el" style={{ width: 300, height: 48, borderRadius: 4, background: "rgba(255,255,255,0.08)", animationDelay: ".2s" }} />
        <div className="gs-skel-el" style={{ width: 110, height: 48, borderRadius: 4, background: "rgba(255,255,255,0.14)", animationDelay: ".25s" }} />
      </div>
    </div>
  </div>
);

// With VITE_TEASER=1 the pre-launch teaser is the index everywhere. The app
// is then reached only via the secret APP_UNLOCK_PATH (or ?preview) —
// visiting it flips a persisted `gs_preview` flag that reveals the app from
// then on, and drops the token from the URL. `?teaser` re-locks (handy for
// previewing the teaser again). Any other value, unset included, serves the
// app: the same `=== "1"` test as vite.config.js, prerender.js and
// generate-sitemap.js, so the client and the build never disagree. Launch
// sets VITE_TEASER=0 (1 = teaser) on the deploy.
const TEASER_MODE = import.meta.env.VITE_TEASER === "1";

// Run once at module load: if the URL is the secret unlock path, persist the
// bypass and rewrite to "/" so the app boots at home with the token hidden.
if (typeof window !== "undefined") {
  try {
    if (window.location.pathname === APP_UNLOCK_PATH) {
      localStorage.setItem("gs_preview", "1");
      window.history.replaceState(null, "", "/");
    }
  } catch {
    /* ignore */
  }
}

const isTeaserActive = () => {
  // Prerender / SSR renders the real app so the static HTML carries app
  // content + meta (the teaser takeover is a client-only decision).
  if (typeof window === "undefined") return false;
  try {
    const sp = new URLSearchParams(window.location.search);
    // Non-persisting bypass for the teaser's embedded app-preview iframes
    // (/looks/:id?app=1). Doesn't touch localStorage, so it never leaks.
    if (sp.has("app")) return false;
    if (sp.has("preview")) localStorage.setItem("gs_preview", "1");
    if (sp.has("teaser")) localStorage.removeItem("gs_preview"); // re-lock
    if (localStorage.getItem("gs_preview") === "1") return false;
    return TEASER_MODE;
  } catch {
    return TEASER_MODE;
  }
};
// Lazy like /examples, /gallery and /compare: the policy copy is only read on
// /privacy, so it stays out of the initial payload every visitor downloads.
const PrivacyPage = lazy(() =>
  import("./components/privacy-page.jsx").then((m) => ({ default: m.PrivacyPage })),
);
// Lazy for the same reason: only /terms reads it.
const TermsPage = lazy(() =>
  import("./components/terms-page.jsx").then((m) => ({ default: m.TermsPage })),
);
import { NotFoundPage } from "./components/not-found-page.jsx";
import { Bug, DottedGlobe, Download, Github, Info, Keyboard, Moon, PanelLeftClose, PanelLeftOpen, Sun } from "./components/icons.jsx";
import { FollowTooltip } from "./components/ui/follow-tooltip.jsx";
import { IconButton } from "./components/ui/icon-button.jsx";
import { KbdKey } from "./components/ui/kbd-key.jsx";
import { MapZoomControls } from "./components/ui/map-zoom-controls.jsx";
import { ViewModeSwitch } from "./components/ui/view-mode-switch.jsx";

const GlobeBackground = lazy(() =>
  import("./components/globe-background.jsx").then((m) => ({ default: m.GlobeBackground })),
);
// Lazy: only the Figma plugin (?plugin=figma) renders the share link field.
const FigmaPasteLink = lazy(() =>
  import("./components/figma-paste-link.jsx").then((m) => ({ default: m.FigmaPasteLink })),
);

// Saved keys that don't change the design: UI theme, onboarding, export
// scale, and what other pages (teaser, examples, the Figma embed) keep.
const NON_DESIGN_KEYS = new Set([
  "hasSeenOnboarding",
  "uiTheme",
  "canvasScale",
  "figma-picks",
  "lowPower",
  "stripe-globe-tune",
  "teaser-globe-pos",
  "tv-fit",
  "vercel-globe-tune",
]);

const App = () => {
  // Static-page routes — /brand and /docs are takeover pages, not the
  // canvas + panel app. /looks/:id and / fall through to the canvas
  // app; anything else lands on the 404 takeover. SPA navigation
  // happens via full reload (anchor href="/path") so no router
  // library needed.
  // Pre-launch teaser takeover — gates the entire app behind a waitlist.
  if (isTeaserActive()) {
    return (
      <Suspense fallback={<TeaserSkeleton />}>
        <TeaserPage />
      </Suspense>
    );
  }

  if (typeof window !== "undefined") {
    // Home, /looks/:id (known ids only) and /embed fall through to the
    // canvas app; see src/utils/route-match.js.
    const { page, to } = matchRoute(window.location.pathname);
    // A retired look: go where vercel.json's 308 sends it, keeping the query
    // and hash like a browser following that redirect does.
    if (page === "redirect") {
      window.location.replace(`${to}${window.location.search}${window.location.hash}`);
      return null;
    }
    if (page === "brand") return <BrandPage />;
    if (page === "docs") return <DocsPage />;
    if (page === "changelog") return <ChangelogPage />;
    if (page === "integrations") return <IntegrationsPage />;
    if (page === "examples")
      return (
        <Suspense fallback={<div style={{ minHeight: "100vh", background: "#0b0b0c" }} />}>
          <ExamplesPage />
        </Suspense>
      );
    if (page === "gallery")
      return (
        <Suspense fallback={<div style={{ minHeight: "100vh", background: "#06070d" }} />}>
          <GalleryPage />
        </Suspense>
      );
    if (page === "compare")
      return (
        <Suspense fallback={<div style={{ minHeight: "100vh", background: "#06070d" }} />}>
          <ComparePage />
        </Suspense>
      );
    if (page === "privacy")
      return (
        <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
          <PrivacyPage />
        </Suspense>
      );
    if (page === "terms")
      return (
        <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
          <TermsPage />
        </Suspense>
      );
    if (page === "not-found") return <NotFoundPage />;
  }

  const globeCanvasRef = useRef(null);
  // Loaded inside the Figma plugin (figma-plugin/ui.html): exports land on
  // the Figma canvas instead of downloading, and web-only links hide.
  const isFigmaPlugin = useMemo(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("plugin") === "figma",
    [],
  );
  // Probe once on first mount whether WebGL is available. If not, the
  // <GlobeBackground> render path below is replaced by <NoWebGLFallback>
  // and Three.js never loads. The probe is synchronous + cheap (creates
  // and discards a 1x1 canvas) so doing it during render is fine. The globe
  // turns it off too when three.js can't start on the context it gets.
  const [webglSupported, setWebglSupported] = useState(hasWebGL);
  // Toggle a body class so the fallback's stylesheet can hide
  // canvas-dependent chrome (control panel, looks bar, zoom, perf hud).
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    document.body.classList.toggle("is-no-webgl", !webglSupported);
    return () => document.body.classList.remove("is-no-webgl");
  }, [webglSupported]);
  const [selection, setSelection] = usePersistedState("selection", "world");
  const [stateSelection, setStateSelection] = usePersistedState("stateSelection", "all");
  const [canvasScale, setCanvasScale] = usePersistedState("canvasScale", "1x");
  const [background, setBackground] = usePersistedState("background", "#0a0a0a");
  const [transparent, setTransparent] = usePersistedState("transparent", false);
  const [backgroundStyle, setBackgroundStyle] = usePersistedState("backgroundStyle", "solid");
  // Whether the active post-effect shader processes the background too
  // (`true`, original/default — halftone, newsprint, etc. paint over the
  // entire scene including stars) or skips it (`false` — bg renders
  // cleanly behind the shader output so the globe halftone reads on top
  // of a real starfield).
  const [shadeBackground, setShadeBackground] = usePersistedState(
    "shadeBackground",
    true,
  );
  const [spaceSettings, setSpaceSettings] = usePersistedState("spaceSettings", DEFAULT_SPACE_SETTINGS);
  const [flowSettings, setFlowSettings] = usePersistedState("flowSettings", DEFAULT_FLOW_SETTINGS);
  const [viewMode, setViewMode] = useState("globe");
  const [viewTransition, setViewTransition] = useState(null);
  const viewTransitionTimeoutRef = useRef(0);
  // Default map zoom — desktop starts at 0.8 for a "looking at the world"
  // framing, phones at 2.2 so the globe fills the width (see
  // defaultMapZoom). Reset goes back to the same value.
  const [mapZoom, setMapZoom] = useState(defaultMapZoom);
  const [mapOffset, setMapOffset] = useState({ x: 0, y: 0 });
  const mapZoomRef = useRef(mapZoom);
  const viewModeRef = useRef(viewMode);
  const [mapDepth, setMapDepth] = usePersistedState("mapDepth", 55);
  const [tiltX, setTiltX] = usePersistedState("tiltX", 0);
  const [tiltY, setTiltY] = usePersistedState("tiltY", 0);
  const [density, setDensity] = usePersistedState("density", 40);
  const [dotSize, setDotSize] = usePersistedState("dotSize", 10);
  const [dotColor, setDotColor] = usePersistedState("dotColor", "#ffffff");
  // Solid-color opacity, 0–1. Separate state so the persisted dotColor stays
  // a clean 6-char hex.
  const [dotColorAlpha, setDotColorAlpha] = usePersistedState("dotColorAlpha", 1);
  // Optional linear-gradient color fill. When set, every dot is recolored
  // based on its position on the map (lat/lng projected onto the angle
  // vector). Stored as { from, to, angle, fromAlpha, toAlpha } so it
  // survives reloads with per-stop opacity.
  const [dotGradient, setDotGradient] = usePersistedState("dotGradient", null);
  const [dotsVisible, setDotsVisible] = usePersistedState("dotsVisible", true);
  const [shape, setShape] = usePersistedState("shape", "Circle");
  const [dotRotation, setDotRotation] = usePersistedState("dotRotation", 0);
  // Shape rotation: a single slider where 0 means "no rotation" and 1–100
  // ramps from a gentle drift to a brisk spin. Replaces the older
  // (toggle + speed slider) pair — the toggle is now implied by speed > 0.
  const [shapeRotationSpeed, setShapeRotationSpeed] = usePersistedState("shapeRotationSpeed", 0);
  const [sizeVary, setSizeVary] = usePersistedState("sizeVary", false);
  const [asciiSymbol, setAsciiSymbol] = usePersistedState("asciiSymbol", "*");
  const [customShape, setCustomShape] = usePersistedState("customShape", null);
  const [renderMode, setRenderMode] = usePersistedState("renderMode", "dots");
  const [worldFill, setWorldFill] = usePersistedState("worldFill", "#5a5a64");
  const [worldFillAlpha, setWorldFillAlpha] = usePersistedState("worldFillAlpha", 1);
  const [worldFillGradient, setWorldFillGradient] = usePersistedState("worldFillGradient", null);
  const [worldFillVisible, setWorldFillVisible] = usePersistedState("worldFillVisible", true);
  const [worldStroke, setWorldStroke] = usePersistedState("worldStroke", "#f6f2ea");
  const [worldStrokeAlpha, setWorldStrokeAlpha] = usePersistedState("worldStrokeAlpha", 1);
  const [worldStrokeGradient, setWorldStrokeGradient] = usePersistedState("worldStrokeGradient", null);
  const [worldStrokeVisible, setWorldStrokeVisible] = usePersistedState("worldStrokeVisible", true);
  const [worldStrokeWidth, setWorldStrokeWidth] = usePersistedState("worldStrokeWidth", 1.8);
  // Flat-plane projection used when render mode is Solid. Sphere always uses
  // equirectangular regardless. See docs/research/2026-05-map-data-alternatives.md
  // Finding 3 for the projection inventory.
  const [flatProjection, setFlatProjection] = usePersistedState("flatProjection", "mercator");
  // Rivers overlay (solid mode only in v1). Toggle is off by default so the
  // ~120KB gzipped river dataset isn't fetched until designers opt in.
  const [riversVisible, setRiversVisible] = usePersistedState("riversVisible", false);
  // Cities overlay — populated places drawn as size-scaled dots. Off by
  // default; same lazy-load + texture-rebuild architecture as rivers.
  // citiesMinPop filters by population threshold so designers can hide
  // small towns when they only want major cities.
  const [citiesVisible, setCitiesVisible] = usePersistedState("citiesVisible", false);
  const [citiesMinPop, setCitiesMinPop] = usePersistedState("citiesMinPop", 0);
  // User-supplied GeoJSON FeatureCollection — designers paste any line/point
  // data (transit, custom paths, points of interest, isolines) and it
  // overlays the solid texture. Stored as raw JSON string in localStorage;
  // parsed + validated on use. Empty string = no custom topology.
  const [customTopologyRaw, setCustomTopologyRaw] = usePersistedState("customTopologyRaw", "");
  const [customTopologyVisible, setCustomTopologyVisible] = usePersistedState("customTopologyVisible", false);
  // Parse + validate the raw JSON once per change. Invalid input becomes null
  // so the texture treats it as "no custom data" and skips the overlay block.
  const customTopology = useMemo(() => {
    if (!customTopologyRaw) return null;
    try {
      const parsed = JSON.parse(customTopologyRaw);
      if (parsed?.type !== "FeatureCollection" || !Array.isArray(parsed.features)) return null;
      // Filter to supported geometry types so a polygon-heavy input doesn't
      // surprise the user when polygons get silently ignored.
      const supportedTypes = new Set(["LineString", "MultiLineString", "Point", "MultiPoint"]);
      return {
        type: "FeatureCollection",
        features: parsed.features.filter((f) => supportedTypes.has(f?.geometry?.type)),
      };
    } catch (_) {
      return null;
    }
  }, [customTopologyRaw]);
  const [shaderSettings, setShaderSettings] = usePersistedState("shaderSettings", DEFAULT_SHADER_SETTINGS);
  const [globeSettings, setGlobeSettings] = usePersistedState("globeSettings", DEFAULT_GLOBE_SETTINGS);
  // First-time mobile visitors land on the globe with the panel hidden so the
  // visual is the first impression. Returning users keep their saved choice.
  // Phones held sideways are wider than 720px but get the phone layout too.
  const [panelCollapsed, setPanelCollapsed] = usePersistedState(
    "panelCollapsed",
    typeof window !== "undefined" &&
      (window.innerWidth < 720 || Boolean(window.matchMedia?.(PHONE_LAYOUT_QUERY).matches)),
  );
  // Mirrors the styles.css bottom-sheet query (narrow screens and phones held
  // sideways, see PHONE_LAYOUT_QUERY). Collapsing fully
  // hides the rail on desktop (so it can go inert), but on mobile the
  // collapsed rail is a touchable peek — drag handle + looks bar stay live.
  const [isMobileSheet, setIsMobileSheet] = useState(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia(PHONE_LAYOUT_QUERY).matches;
  });
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const mq = window.matchMedia(PHONE_LAYOUT_QUERY);
    const onChange = (event) => setIsMobileSheet(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const railRef = useRef(null);
  // Phones: the bar with Flat/Globe and Export, which the globe is framed
  // under (GlobeBackground reads both refs).
  const topBarRef = useRef(null);
  const { handleProps: sheetHandleProps } = useSheetDrag({
    railRef,
    panelCollapsed,
    setPanelCollapsed,
    enabled: isMobileSheet,
  });
  // Collapsing the phone sheet makes everything below its looks inert. If
  // focus was in there (the H key, a screen reader), hand it to the grabber
  // before the browser drops it back to the page.
  useLayoutEffect(() => {
    if (!isMobileSheet || !panelCollapsed) return;
    const rail = railRef.current;
    if (rail?.querySelector(".control-rail-body")?.contains(document.activeElement)) {
      rail.querySelector(".mobile-drag-handle")?.focus();
    }
  }, [isMobileSheet, panelCollapsed]);
  const [animationsEnabled, setAnimationsEnabled] = usePersistedState("animationsEnabled", true);
  // Whether the design's WebGL colors are hex colors, which render as their
  // hex, or old colors, which render darker, as every color did before
  // (utils/color-space.js). A design starts with old colors, so the looks,
  // the defaults, old links and saved designs look as they always have.
  // Picking a color switches it to hex colors; a look, Reset or an import
  // switches it to their own.
  const [hexColors, setHexColors] = usePersistedState("hexColors", false);
  const hexColorsRef = useRef(hexColors);
  hexColorsRef.current = hexColors;
  // Switch the design's color space, turning the colors it has into ones
  // that render the same in the new one. Functional updates, so whatever is
  // set after it in the same event lands on top.
  const toColorSpace = useCallback((nextHexColors) => {
    if (hexColorsRef.current === nextHexColors) return;
    hexColorsRef.current = nextHexColors;
    setHexColors(nextHexColors);
    const convert = nextHexColors ? legacyColorsToLinear : hexColorsToLegacy;
    const each = (key) => (value) => convert({ [key]: value })[key];
    setDotColor(each("dotColor"));
    setDotGradient(each("dotGradient"));
    setWorldFill(each("worldFill"));
    setWorldFillGradient(each("worldFillGradient"));
    setWorldStroke(each("worldStroke"));
    setWorldStrokeGradient(each("worldStrokeGradient"));
    setGlobeSettings(each("globeSettings"));
    setFlowSettings(each("flowSettings"));
  }, [setHexColors, setDotColor, setDotGradient, setWorldFill, setWorldFillGradient, setWorldStroke, setWorldStrokeGradient, setGlobeSettings, setFlowSettings]);
  // A color picked in the panel (or a Figma file color) renders as its hex.
  const pickColor = useCallback(() => toColorSpace(true), [toColorSpace]);
  // The colors the panel shows, which a gradient edit is built from.
  const shownColorsRef = useRef(null);
  shownColorsRef.current = { dotColor, dotGradient, worldFill, worldFillGradient, worldStroke, worldStrokeGradient };
  const pickedSetters = useMemo(() => {
    const picked = (setter) => (value) => {
      pickColor();
      setter(value);
    };
    // In a design with old colors, the stops a gradient edit leaves alone
    // keep rendering as they did (pickedGradientToLinear).
    const pickedGradient = (setter, gradientKey, colorKey) => (value) => {
      const shown = hexColorsRef.current ? null : shownColorsRef.current;
      pickColor();
      setter(shown ? pickedGradientToLinear(value, shown[gradientKey], shown[colorKey]) : value);
    };
    return {
      setDotColor: picked(setDotColor),
      setDotGradient: pickedGradient(setDotGradient, "dotGradient", "dotColor"),
      setWorldFill: picked(setWorldFill),
      setWorldFillGradient: pickedGradient(setWorldFillGradient, "worldFillGradient", "worldFill"),
      setWorldStroke: picked(setWorldStroke),
      setWorldStrokeGradient: pickedGradient(setWorldStrokeGradient, "worldStrokeGradient", "worldStroke"),
    };
  }, [pickColor, setDotColor, setDotGradient, setWorldFill, setWorldFillGradient, setWorldStroke, setWorldStrokeGradient]);
  // UI theme: "dark" (default) or "light". Only swaps the panel/picker tokens —
  // the canvas/globe rendering stays on its dark base because the artwork
  // is colored independently and reads best against the canvas's own background.
  const [uiTheme, setUiTheme] = usePersistedState("uiTheme", "dark");
  // Low power mode: "auto" lets the globe turn it on when it finds a
  // software renderer or a sustained low frame rate, "on" forces it (tests,
  // and a slow device remembered from an earlier visit) and "off" is the
  // visitor turning the effects back on. It only drops the CSS halo and caps
  // the preview's pixel ratio, never the saved design, so share links, PNG
  // (captureAtScale) and SVG are the same either way. Video records the live
  // canvas, so on a dense screen a WebM comes out at one device pixel; GIF
  // and MP4 scale it to at most 640 and 1024 px, so only a smaller window
  // changes them.
  const [lowPowerPref, setLowPowerPref] = usePersistedState("lowPower", "auto");
  const [lowPowerDetected, setLowPowerDetected] = useState(false);
  const [lowPowerNoticeDismissed, setLowPowerNoticeDismissed] = useState(false);
  // A /looks/ route or a ?c= share link applies its design in an effect
  // after the first render, which still shows the saved or default design.
  // The notice waits for those effects (their updates land in the same
  // render as this one), so a design with no halo to drop never flashes it.
  const [lowPowerNoticeReady, setLowPowerNoticeReady] = useState(false);
  useEffect(() => setLowPowerNoticeReady(true), []);
  const lowPowerActive = lowPowerPref === "on" || (lowPowerPref === "auto" && lowPowerDetected);
  // A slow frame rate is a stall in the GPU process that lasts the visit, so
  // it is saved and the next visit starts in low power before its first
  // frame instead of running slow until the watch trips again. A software
  // renderer is found again on every visit, so it saves nothing.
  const reportLowPower = useCallback((reason) => {
    setLowPowerDetected(true);
    if (reason === "slow") setLowPowerPref("on");
  }, [setLowPowerPref]);
  // Automated browsers (the e2e suite and Lighthouse, both in SwiftShader)
  // would always detect, so they keep today's rendering unless forced.
  const detectsLowPower = useMemo(
    () => lowPowerPref === "auto" && !(typeof navigator !== "undefined" && navigator.webdriver === true),
    [lowPowerPref],
  );
  // Theme toggle that *also* RGB-inverts every user-facing color so the
  // canvas/globe flip cleanly between dark and light. Solid colors get
  // (255-r, 255-g, 255-b); gradients invert each stop while preserving
  // angle/midpoint/per-stop alphas. Alphas, projection, and numeric
  // settings stay put. Round-trips losslessly — toggle twice and you
  // get back to where you started.
  const toggleTheme = useCallback(() => {
    // Briefly mark the root with .is-theme-transitioning so CSS can attach
    // a one-shot ~320ms transition to every background-color / color /
    // border-color / fill change. Without this the panels snap between
    // themes; with it they crossfade. The class is auto-cleared so the
    // transition doesn't compound onto normal interactions afterward.
    if (typeof document !== "undefined") {
      document.documentElement.classList.add("is-theme-transitioning");
      window.setTimeout(() => {
        document.documentElement.classList.remove("is-theme-transitioning");
      }, 360);
    }
    // Theme toggle now ONLY flips the UI theme tokens (panel chrome).
    // Canvas content (bg / dot / fill / stroke colors and gradients) is
    // controlled by the user via the panel — same hands-off behavior
    // as shapes / projection / shaders / etc. Previously the toggle
    // auto-inverted those values, but that was surprising when users
    // had deliberately picked a color and didn't want it flipped.
    setUiTheme((current) => (current === "dark" ? "light" : "dark"));
  }, [
    setUiTheme,
    setDotColor,
    setWorldFill,
    setWorldStroke,
    setBackground,
    setDotGradient,
    setWorldFillGradient,
    setWorldStrokeGradient,
  ]);
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("data-theme", uiTheme);
  }, [uiTheme]);
  const [copyStatus, setCopyStatus] = useState("idle");
  const [selectedDots, setSelectedDots] = useState(new Set());
  const [usStates, setUsStates] = useState([]);
  const [videoStatus, setVideoStatus] = useState("idle");
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoDurationMs, setVideoDurationMs] = useState(5000);
  const videoSupported = useMemo(() => Boolean(pickVideoMimeType()), []);
  // MP4 shows up only once the browser confirms it can encode H.264.
  const [mp4Supported, setMp4Supported] = useState(false);
  useEffect(() => {
    let active = true;
    probeMp4Support().then((supported) => {
      if (active) setMp4Supported(supported);
    });
    return () => {
      active = false;
    };
  }, []);
  // Brief acknowledgments after destructive/successful actions. Each is a
  // single-shot flag that auto-clears so the button can be re-pressed.
  const [resetFlash, setResetFlash] = useState(false);
  const [shuffleFlash, setShuffleFlash] = useState(false);
  const [pngStatus, setPngStatus] = useState("idle");
  const [svgStatus, setSvgStatus] = useState("idle");
  const [glbStatus, setGlbStatus] = useState("idle");
  const [appliedLookId, setAppliedLookId] = useState(null);
  // Persistent record of which preset is currently shown (vs appliedLookId
  // which clears 700ms after click for the ripple animation). Drives
  // PresetDetail rendering + tracks URL state. Initialized from the URL
  // path so /looks/halftone direct loads work without a click.
  const [currentPresetId, setCurrentPresetId] = useState(() => {
    if (typeof window === "undefined") return null;
    const match = window.location.pathname.match(/^\/looks\/([\w-]+)/);
    return match ? match[1] : null;
  });
  // A first visit to "/" shows exactly the Default look, so the looks bar
  // marks it. Only the chip: the URL, heading and look copy stay the home
  // page's. Any saved design setting or a share link means it isn't the
  // untouched Default; an import clears the mark.
  const [startsOnDefault, setStartsOnDefault] = useState(() => {
    if (typeof window === "undefined" || window.location.pathname !== "/") return false;
    if (new URLSearchParams(window.location.search).has("c")) return false;
    try {
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (key?.startsWith("globestudio:") && !NON_DESIGN_KEYS.has(key.slice("globestudio:".length))) return false;
      }
    } catch {
      return false;
    }
    return true;
  });
  // Whether the page opened on a design link: a share link (?c=…) or a look's
  // page. That design shows without being saved in this browser (see the
  // hold after buildCurrentConfig), so "/" keeps opening on the design saved
  // here, or on World, until the visitor edits it.
  const [openedFromLink] = useState(
    () =>
      typeof window !== "undefined" &&
      Boolean(lookFromPath(window.location.pathname) || parseShareConfig(window.location.search)),
  );
  // Whether the design has changed since the current look applied, for the
  // Copy for AI prompt ("Started from: <look>" vs "Look: <look>"). The
  // baseline is the config as the render that applied the look left it:
  // applyLook marks it pending under a new count, and the effect after
  // buildCurrentConfig takes the snapshot on that render. An import clears
  // it, since what a share link or JSON file loads is not the look.
  const lookApplyCountRef = useRef(0);
  const [lookApplyCount, setLookApplyCount] = useState(0);
  const lookBaselineRef = useRef(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Transient toast shown when a keyboard shortcut fires. Auto-clears after a
  // short delay; the ref tracks the latest timeout so successive keys reset it
  // instead of stacking.
  const [keyboardHint, setKeyboardHint] = useState(null);
  const keyboardHintTimeoutRef = useRef(0);
  const flashKeyboardHint = useCallback((key, label) => {
    setKeyboardHint({ key, label });
    window.clearTimeout(keyboardHintTimeoutRef.current);
    keyboardHintTimeoutRef.current = window.setTimeout(() => {
      setKeyboardHint(null);
    }, 1400);
  }, []);
  const prefersReducedMotion = usePrefersReducedMotion();
  // Animations are frozen when either the OS setting requests reduced motion
  // OR the user has flipped the in-app toggle off.
  const motionFrozen = prefersReducedMotion || !animationsEnabled;

  // Derive globe / space settings that respect the user's motion preferences.
  // Keep the underlying state intact so toggling restores values automatically.
  const effectiveGlobeSettings = useMemo(() => {
    if (!motionFrozen) return globeSettings;
    // Animations off / reduced-motion: stop the continuous rotations
    // but keep the network VISIBLE. Previous code also forced
    // `network: false` which hid arcs + pulses entirely — too
    // aggressive. The animate loop already freezes `ambientTime` to
    // 0 under reduced-motion, so the city pulse shockwaves and the
    // traveling arc trail-heads naturally hold their initial frame
    // (no movement) without removing the network from the scene.
    return { ...globeSettings, autoSpin: false, autoSpinSpeed: 0 };
  }, [globeSettings, motionFrozen]);
  const effectiveSpaceSettings = useMemo(() => {
    if (!motionFrozen) return spaceSettings;
    return { ...spaceSettings, motion: 0 };
  }, [spaceSettings, motionFrozen]);
  const effectiveFlowSettings = useMemo(() => {
    if (!motionFrozen) return flowSettings;
    return { ...flowSettings, motion: 0 };
  }, [flowSettings, motionFrozen]);
  const effectiveShaderSettings = useMemo(() => {
    if (!motionFrozen) return shaderSettings;
    return { ...shaderSettings, motion: 0 };
  }, [shaderSettings, motionFrozen]);

  mapZoomRef.current = mapZoom;
  viewModeRef.current = viewMode;

  useUsStatesLoader(selection, usStates.length, setUsStates);

  usePrefetchHeavyChunks();
  // useRouteLook + useShareConfigImport are deliberately declared further
  // down — they pass `applyLook` and `importConfig`, which are defined
  // later in the component body. Calling them up here would hit the
  // temporal dead zone for those `const`s and crash on first render.

  const selected = useMemo(() => {
    const selectedCountryId = selection.startsWith("country:") ? selection.replace("country:", "") : "";
    // A state the atlas doesn't know (saved before links dropped them)
    // shows the whole country, not the first state in the list.
    const selectedState = selectedCountryId === US_COUNTRY_ID && stateSelection !== "all"
      ? usStates.find((item) => item._id === stateSelection)
      : undefined;

    if (selectedState) {
      return {
        mode: "state",
        label: selectedState._displayName,
        collection: makeFeatureCollection([selectedState]),
        countryCodes: [],
      };
    }

    const option = areaOptionByValue.get(selection) || areaOptions[0];

    return {
      mode: "country",
      label: option.label.replace(" (Continent)", "").replace(" (Subregion)", ""),
      countryCodes: option.ids,
      collection: null,
    };
  }, [selection, stateSelection, usStates]);

  // A state's dots follow the shape and a country's don't, so a new shape
  // keeps a country's dots and the globe's own (utils/globe-dots.js).
  const stateShape = selected.mode === "state" ? shape : null;
  const mapData = useMemo(() => {
    if (selected.mode === "state") {
      return createStateMapData(selected.collection, density, stateShape);
    }

    return createCountryMapData(selected.countryCodes, density);
  }, [density, selected, stateShape]);

  // The dots the view draws: the globe has dots of its own (utils/globe-dots.js).
  const viewDots = useMemo(
    () => viewDotCount(mapData, renderMode === "dots" ? viewMode : "flat", shape),
    [mapData, renderMode, shape, viewMode],
  );
  const dotCount = dotsVisible ? viewDots : 0;

  // Picking a country, continent or state turns the globe to face it, the
  // same whether it came from the panel, a share link or an agent. A link
  // that carries its own tilt keeps the view it was shared with.
  const skipFaceSelectionRef = useRef(false);
  useEffect(() => {
    if (skipFaceSelectionRef.current) {
      skipFaceSelectionRef.current = false;
      return undefined;
    }
    if (selection === "world" && selected.mode !== "state") return undefined;
    const center = centerOfPoints(mapData.points);
    if (!center) return undefined;
    let frame = 0;
    let tries = 0;
    const face = () => {
      const canvas = globeCanvasRef.current;
      if (canvas?.faceLatLng) canvas.faceLatLng(center.lat, center.lng);
      else if (tries++ < 300) frame = requestAnimationFrame(face);
    };
    face();
    return () => cancelAnimationFrame(frame);
    // Only a new selection turns the globe; density or shape changes don't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, stateSelection, selected.mode]);

  // Everything that decides the canvas background. The preview and every
  // export read their color from utils/canvas-background.js with it, so a
  // file matches the preview (the light theme's cream under Solid included).
  const backgroundSettings = useMemo(
    () => ({ background, backgroundStyle, transparent, uiTheme }),
    [background, backgroundStyle, transparent, uiTheme],
  );
  const svgBackground = exportBackground("svg", backgroundSettings);

  const exportSvgData = useMemo(
    () =>
      createDottedSvg({
        mapData,
        dotColor,
        dotColorAlpha,
        dotGradient,
        dotSize,
        shape,
        asciiSymbol,
        dotsVisible,
        background: svgBackground,
        transparent: !svgBackground,
        selectedDots,
        mode: selected.mode,
        shaderSettings,
        sizeVary,
        customShape,
        crop: true,
        scale: exportScaleValue(canvasScale),
        label: `${selected.label} dotted map`,
      }),
    [
      asciiSymbol,
      canvasScale,
      customShape,
      dotColor,
      dotColorAlpha,
      dotGradient,
      dotSize,
      dotsVisible,
      mapData,
      selected.label,
      selected.mode,
      selectedDots,
      shaderSettings,
      shape,
      sizeVary,
      svgBackground,
    ],
  );

  // What the SVG leaves out of the design as it stands, named in the export
  // dialog's SVG and Figma tabs.
  const exportVectorDrops = useMemo(
    () => vectorDrops({ shaderSettings, renderMode, backgroundStyle, transparent, globeSettings }),
    [backgroundStyle, globeSettings, renderMode, shaderSettings, transparent],
  );

  const reset = () => {
    clearPersistedState();
    // The defaults below are old colors.
    hexColorsRef.current = false;
    setHexColors(false);
    setSelection("world");
    setStateSelection("all");
    setCanvasScale("1x");
    // Reset to theme-aware defaults — apply light-mode equivalents when the
    // user is in light theme so the canvas doesn't snap back to a dark-on-light
    // palette after they reset.
    const t = (c) => (uiTheme === "light" ? invertHex(c) : c);
    setBackground(t("#0a0a0a"));
    setTransparent(false);
    setBackgroundStyle("solid");
    setSpaceSettings({ ...DEFAULT_SPACE_SETTINGS });
    setFlowSettings({ ...DEFAULT_FLOW_SETTINGS });
    setViewMode("globe");
    setViewTransition(null);
    window.clearTimeout(viewTransitionTimeoutRef.current);
    setMapZoom(defaultMapZoom());
    setMapOffset({ x: 0, y: 0 });
    setMapDepth(55);
    setTiltX(0);
    setTiltY(0);
    setDensity(40);
    setDotSize(10);
    setDotColor(t("#ffffff"));
    setDotsVisible(true);
    setShape("Circle");
    setDotRotation(0);
    setShapeRotationSpeed(0);
    setSizeVary(false);
    setCustomShape(null);
    setDotGradient(null);
    setDotColorAlpha(1);
    setAsciiSymbol("*");
    setRenderMode("dots");
    setWorldFill(t("#5a5a64"));
    setWorldFillAlpha(1);
    setWorldFillGradient(null);
    setWorldFillVisible(true);
    setWorldStroke(t("#f6f2ea"));
    setWorldStrokeAlpha(1);
    setWorldStrokeGradient(null);
    setWorldStrokeVisible(true);
    setWorldStrokeWidth(1.8);
    setShaderSettings({ ...DEFAULT_SHADER_SETTINGS });
    setGlobeSettings({ ...DEFAULT_GLOBE_SETTINGS });
    setPanelCollapsed(false);
    setAnimationsEnabled(true);
    setSelectedDots(new Set());
  };

  const applyLook = useCallback((preset) => {
    const s = preset.settings;
    // Presets apply exactly as authored, in BOTH UI themes. Each look owns
    // its canvas background + dot/fill/stroke colors — the same values that
    // baked its OG card and gallery thumbnail. We deliberately do NOT
    // theme-invert the canvas: RGB-complementing a hand-tuned dark
    // background flashed a white canvas in light theme (e.g. Halftone's
    // #0a0a0c → near-white) when a look loaded. The UI theme styles the
    // panel chrome only; the globe is a theme-independent artifact.
    // The region (selection / stateSelection) stays the user's: a look is
    // styling only, and every preset carries the base's "world" / "all".
    // A look's colors are old colors, so it renders exactly as it always
    // has; the colors the look leaves (gradients, the data marker color) are
    // turned into old colors that render the same.
    toColorSpace(false);
    if (s.background !== undefined) setBackground(s.background);
    if (s.transparent !== undefined) setTransparent(s.transparent);
    if (s.backgroundStyle !== undefined) setBackgroundStyle(s.backgroundStyle);
    if (s.spaceSettings) setSpaceSettings((current) => ({ ...current, ...s.spaceSettings }));
    if (s.flowSettings) setFlowSettings((current) => ({ ...current, ...s.flowSettings }));
    if (s.density !== undefined) setDensity(s.density);
    if (s.dotSize !== undefined) setDotSize(s.dotSize);
    if (s.dotColor !== undefined) setDotColor(s.dotColor);
    if (s.dotColorAlpha !== undefined) setDotColorAlpha(s.dotColorAlpha);
    if (s.dotGradient !== undefined) setDotGradient(s.dotGradient);
    if (s.dotsVisible !== undefined) setDotsVisible(s.dotsVisible);
    if (s.shape !== undefined) setShape(s.shape);
    if (s.dotRotation !== undefined) setDotRotation(s.dotRotation);
    // Legacy: older exports paired a bool toggle with a speed slider. The
    // combined slider now means 0 = stopped, so a saved `rotateAnimating:
    // false` becomes speed = 0 and `true` falls through to whatever the
    // saved (or default) speed was.
    if (s.rotateAnimating === false) setShapeRotationSpeed(0);
    if (s.shapeRotationSpeed !== undefined) setShapeRotationSpeed(s.shapeRotationSpeed);
    if (s.sizeVary !== undefined) setSizeVary(s.sizeVary);
    if (s.customShape !== undefined) setCustomShape(s.customShape);
    if (s.asciiSymbol !== undefined) setAsciiSymbol(s.asciiSymbol);
    if (s.renderMode !== undefined) setRenderMode(s.renderMode);
    if (s.worldFill !== undefined) setWorldFill(s.worldFill);
    if (s.worldFillAlpha !== undefined) setWorldFillAlpha(s.worldFillAlpha);
    if (s.worldFillGradient !== undefined) setWorldFillGradient(s.worldFillGradient);
    if (s.worldFillVisible !== undefined) setWorldFillVisible(s.worldFillVisible);
    if (s.worldStroke !== undefined) setWorldStroke(s.worldStroke);
    if (s.worldStrokeAlpha !== undefined) setWorldStrokeAlpha(s.worldStrokeAlpha);
    if (s.worldStrokeGradient !== undefined) setWorldStrokeGradient(s.worldStrokeGradient);
    if (s.worldStrokeVisible !== undefined) setWorldStrokeVisible(s.worldStrokeVisible);
    if (s.worldStrokeWidth !== undefined) setWorldStrokeWidth(s.worldStrokeWidth);
    if (s.shaderSettings) setShaderSettings(s.shaderSettings);
    // The Data section is the user's, not the look's: every look authors
    // its globeSettings from DEFAULT_GLOBE_SETTINGS, whose empty dataPoints
    // would otherwise wipe what they pasted.
    if (s.globeSettings) {
      setGlobeSettings((current) => ({
        ...s.globeSettings,
        data: current.data,
        dataPoints: current.dataPoints,
        dataMarkerColor: current.dataMarkerColor,
        dataArcs: current.dataArcs,
      }));
    }
    if (s.mapDepth !== undefined) setMapDepth(s.mapDepth);
    if (s.tiltX !== undefined) setTiltX(s.tiltX);
    if (s.tiltY !== undefined) setTiltY(s.tiltY);
    setSelectedDots(new Set());
    setAppliedLookId(preset.id);
    setCurrentPresetId(preset.id);
    lookApplyCountRef.current += 1;
    lookBaselineRef.current = { pending: lookApplyCountRef.current };
    setLookApplyCount(lookApplyCountRef.current);
    setStatusMessage(`Applied ${preset.name}`);
    window.setTimeout(() => setAppliedLookId((id) => (id === preset.id ? null : id)), 700);
    // URL + per-preset SEO/share metadata (document.title, meta tags,
    // canonical link, BreadcrumbList JSON-LD). Pure DOM side-effect —
    // see src/utils/preset-route.js.
    updatePresetRoute(preset);
    // Privacy-respecting analytics: no PII, just which preset was
    // applied. See src/components/analytics.jsx for opt-out logic.
    track("preset_applied", { preset: preset.id });
    // Stable identity: applyLook reads nothing from render scope but the
    // preset arg + stable setters, so it never needs to be re-created.
  }, [toColorSpace]);

  // Declared here (not at the top of the component body) so the
  // `applyLook` const above is already initialized — calling
  // `useRouteLook(applyLook)` earlier hits the TDZ on first render.
  useRouteLook(applyLook);

  // Curated palette + size sweet-spots. Picked to look good across most
  // preset combinations, not chaotic random hex codes that produce ugly mud.
  const SHUFFLE_COLORS = useMemo(
    () => ["#ffffff", "#f6f2ea", "#9adfff", "#ffd58a", "#ff9ef3", "#b793ff", "#b7ffef", "#ffb8a3", "#a8ffaf"],
    [],
  );
  const SHUFFLE_SHAPES = useMemo(
    () => ["Circle", "Hexagon", "Square", "Triangle", "Diamond", "Pentagon"],
    [],
  );

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const shuffleLook = useCallback(() => {
    const preset = pick(lookPresets);
    applyLook(preset);
    // Brief flash class so the shuffle icon does a tumble — confirms the
    // action even when the resulting visual change is subtle.
    setShuffleFlash(true);
    window.setTimeout(() => setShuffleFlash(false), 620);
    // Layer extra randomness on top of the preset for variety. The preset gives
    // us a tested aesthetic; the overrides give the reroll some surprise.
    window.setTimeout(() => {
      if (preset.settings.renderMode !== "solid") {
        setDotColor(pick(SHUFFLE_COLORS));
        if (preset.id === "default" || Math.random() < 0.4) {
          setShape(pick(SHUFFLE_SHAPES));
        }
      }
      setStatusMessage(`Shuffled to ${preset.name}`);
    }, 50);
  }, [SHUFFLE_COLORS, SHUFFLE_SHAPES, applyLook]);

  const handleReset = useCallback(() => {
    reset();
    setResetFlash(true);
    setCurrentPresetId(null);
    setStatusMessage("Reset to defaults");
    window.setTimeout(() => setResetFlash(false), 600);
    if (typeof window !== "undefined" && window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
      // Restore the homepage SEO + share metadata (mirrors the applyLook block
      // above). Keeps link previews accurate when users navigate back to root.
      const homeTitle = "Globestudio: Open-Source Dotted Maps and 3D Globes";
      const homeDescription = `Open-source dotted maps and animated 3D globes. Pick a country and one of ${lookPresets.length} looks, then export PNG, SVG, GLB, WebM, MP4, GIF, JSON or an embed.`;
      const homeImage = shareCardUrl("default");
      document.title = homeTitle;
      const setMeta = (selector, content) => {
        const el = document.querySelector(selector);
        if (el) el.setAttribute("content", content);
      };
      setMeta('meta[name="description"]', homeDescription);
      setMeta('meta[property="og:title"]', homeTitle);
      setMeta('meta[property="og:description"]', homeDescription);
      setMeta('meta[property="og:url"]', "https://globestudio.app/");
      setMeta('meta[property="og:image"]', homeImage);
      setMeta('meta[property="og:image:alt"]', PRODUCT_CARD_ALT);
      setMeta('meta[name="twitter:title"]', "Globestudio: Open-Source Dotted Maps and 3D Globes");
      setMeta('meta[name="twitter:description"]', homeDescription);
      setMeta('meta[name="twitter:image"]', homeImage);
      setMeta('meta[name="twitter:image:alt"]', PRODUCT_CARD_ALT);
      // Restore the canonical URL to the homepage when navigating back to root.
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) canonical.setAttribute("href", "https://globestudio.app/");
      // Remove the per-route breadcrumb script when navigating back to root
      // so the homepage doesn't carry stale breadcrumb context.
      const breadcrumbScript = document.getElementById("breadcrumb-ld");
      if (breadcrumbScript) breadcrumbScript.remove();
    }
  }, []);

  // Setter wrappers that announce to the aria-live region (WCAG 4.1.3
  // Status Messages). Underlying state setters stay pure; only the boundary
  // passed to ControlPanel adds the announcement so other internal callers
  // don't fire a duplicate.
  const handleRenderModeChange = useCallback((next) => {
    setRenderMode(next);
    setStatusMessage(next === "solid" ? "Switched to solid mode" : "Switched to dot mode");
  }, [setRenderMode]);

  const handleRiversToggle = useCallback((next) => {
    setRiversVisible(next);
    setStatusMessage(next ? "Rivers shown" : "Rivers hidden");
  }, [setRiversVisible]);

  const handleCitiesToggle = useCallback((next) => {
    setCitiesVisible(next);
    setStatusMessage(next ? "Cities shown" : "Cities hidden");
  }, [setCitiesVisible]);

  const handleProjectionChange = useCallback((next) => {
    setFlatProjection(next);
    // Friendly label rather than the raw enum value.
    const label = ({ mercator: "Mercator", equalEarth: "Equal Earth", naturalEarth1: "Natural Earth", winkel3: "Winkel Tripel", robinson: "Robinson" })[next] || next;
    setStatusMessage(`Projection: ${label}`);
  }, [setFlatProjection]);

  const handleSelectionChange = useCallback((next) => {
    setSelection(next);
    // Selection values are namespaced ("country:USA", "continent:Europe", etc.)
    // — announce the picker's name for them; skip "world" since the visual
    // update is obvious.
    if (typeof next === "string" && next !== "world") {
      setStatusMessage(formatSelectionStatus(next));
    }
  }, [setSelection]);

  const changeViewMode = useCallback((nextMode) => {
    if (nextMode === viewMode) return;

    window.clearTimeout(viewTransitionTimeoutRef.current);
    setViewTransition(nextMode === "globe" ? "to-globe" : "to-flat");
    setViewMode(nextMode);
    viewTransitionTimeoutRef.current = window.setTimeout(() => {
      setViewTransition(null);
    }, GLOBE_MORPH_DURATION + 80);
    // Announce the view switch to screen readers via the existing aria-live
    // region. WCAG 4.1.3 Status Messages.
    setStatusMessage(nextMode === "globe" ? "Switched to globe view" : "Switched to flat view");
  }, [viewMode]);

  // Every way into the export dialog: an Export button, the D key or the
  // command palette. export_opened says which one; asking again while the
  // dialog is open counts nothing.
  const openExportModal = useCallback((from) => {
    if (exportModalOpen) return;
    setExportModalOpen(true);
    track("export_opened", { from });
  }, [exportModalOpen]);

  useKeyboardShortcuts({
    viewModeRef,
    shuffle: shuffleLook,
    reset: handleReset,
    applyLook,
    toggleView: changeViewMode,
    openExport: openExportModal,
    setShortcutsOpen,
    setPanelCollapsed,
    setMapZoom,
    setPaletteOpen,
    flashHint: flashKeyboardHint,
  });

  useTrackpadZoom({ mapZoomRef, viewModeRef, setMapZoom, setMapOffset, canvasRef: globeCanvasRef });

  useEffect(() => () => window.clearTimeout(viewTransitionTimeoutRef.current), []);

  // Hands an export to the plugin shell, which forwards it to code.js: the
  // same message the /embed Figma shell sends. width and height are the
  // size of the layer in Figma; the image keeps its extra pixels for Retina.
  const sendToFigma = async ({ blob = null, svg = null, density = 1 }) => {
    let width = 0;
    let height = 0;
    if (blob) {
      const bitmap = await createImageBitmap(blob);
      width = Math.round(bitmap.width / density);
      height = Math.round(bitmap.height / density);
      bitmap.close();
    }
    const bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : null;
    const preset = lookPresets.find((p) => p.id === currentPresetId);
    window.parent.postMessage(
      {
        type: "globestudio-insert",
        bytes,
        svg,
        width,
        height,
        presetName: preset ? `Globestudio · ${preset.name}` : "Globestudio",
      },
      "*",
    );
    countPluginInsert();
  };

  // A color variable from the Figma file, clicked in the plugin shell.
  useEffect(() => {
    if (!isFigmaPlugin) return undefined;
    const onMessage = (event) => {
      const data = event.data;
      if (!data || data.type !== "globestudio-set-dot-color") return;
      if (typeof data.hex === "string" && /^#[0-9a-f]{6}$/i.test(data.hex)) pickedSetters.setDotColor(data.hex);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [isFigmaPlugin, pickedSetters]);

  const exportSvg = () => {
    if (isFigmaPlugin) {
      // Vectors when the plugin accepts them (up to 2,500 dots), with a PNG
      // of the current frame for code.js to fall back on above that.
      const canvas = globeCanvasRef.current;
      const fallback = canvas?.captureAtScale ? canvas.captureAtScale(1).catch(() => null) : Promise.resolve(null);
      fallback
        .then((blob) => sendToFigma({ blob, svg: exportSvgData.svg, density: canvas.width / (canvas.clientWidth || canvas.width) || 1 }))
        .then(() => {
          setSvgStatus("saved");
          setStatusMessage("Inserted into Figma");
          window.setTimeout(() => setSvgStatus("idle"), 1800);
          track("export_completed", { format: "figma-svg", look: currentPresetId ?? "custom" });
        });
      return;
    }
    downloadBlob(
      new Blob([exportSvgData.svg], { type: "image/svg+xml;charset=utf-8" }),
      buildExportFilename(selected.label, "svg", viewMode),
    );
    setSvgStatus("saved");
    setStatusMessage("SVG saved");
    window.setTimeout(() => setSvgStatus("idle"), 1800);
    // Export is the activation metric — fired after the download is handed
    // to the browser, never before. No PII, just format + active preset.
    track("export_completed", { format: "svg", look: currentPresetId ?? "custom" });
  };

  const exportVideo = useCallback(async (options = {}) => {
    const canvas = globeCanvasRef.current;
    if (!canvas || videoStatus === "recording") return;
    const format = ["gif", "mp4"].includes(options.format) ? options.format : "webm";
    // The color the preview shows, painted under each frame. Null keeps
    // the canvas as is: Transparent keeps its alpha (MP4 has none, so it
    // gets a color), and Space and Flow draw their own background.
    const matte = exportBackground(format, backgroundSettings);
    setVideoStatus("recording");
    setVideoProgress(0);
    // Recorders read the live canvas: hold the phone framing off so the
    // video has the full-canvas framing whatever state the sheet is in.
    canvas.holdFullFrame?.(true);
    try {
      const durationMs = options.durationMs ?? videoDurationMs;
      let blob;
      if (format === "gif") {
        blob = await recordCanvasToGifBlob(canvas, {
          durationMs,
          // GIF is heavy per-frame; cap fps so a 5s loop stays reasonable.
          fps: Math.min(options.fps ?? 15, 20),
          background: matte,
          onProgress: setVideoProgress,
        });
      } else if (format === "mp4") {
        blob = await recordCanvasToMp4Blob(canvas, {
          durationMs,
          fps: options.fps ?? 30,
          background: matte,
          onProgress: setVideoProgress,
        });
      } else {
        blob = await recordCanvasToVideoBlob(canvas, {
          durationMs,
          fps: options.fps ?? 60,
          background: matte,
          onProgress: setVideoProgress,
        });
      }
      downloadBlob(blob, buildExportFilename(selected.label, format, viewMode));
      setVideoStatus("ready");
      // Fired only on success (the catch path skips it) — format is the
      // actual encoded format, not the requested one.
      track("export_completed", { format, look: currentPresetId ?? "custom" });
      window.setTimeout(() => setVideoStatus("idle"), 2200);
    } catch (error) {
      console.error("Video export failed", error);
      // "error" shows the failure in the dialog until the next attempt or
      // until the dialog closes.
      setVideoStatus("error");
      trackClientError(`export-${format}`, error);
    } finally {
      canvas.holdFullFrame?.(false);
      setVideoProgress(0);
    }
  }, [backgroundSettings, currentPresetId, selected.label, videoDurationMs, videoStatus, viewMode]);

  // Snapshot of every user-customizable visual setting. Shared between
  // exportConfig (downloads as .json) and getShareUrl (encodes into a
  // ?c=… link). One source of truth so the two paths can't drift.
  const buildCurrentConfig = useCallback(
    () => ({
      // 2 once its colors are hex colors (utils/color-space.js); 1, as
      // always, for a design with old colors.
      version: hexColors ? 2 : 1,
      selection,
      stateSelection,
      background,
      transparent,
      backgroundStyle,
      density,
      dotSize,
      dotColor,
      dotColorAlpha,
      dotGradient,
      dotsVisible,
      shape,
      dotRotation,
      shapeRotationSpeed,
      sizeVary,
      asciiSymbol,
      customShape,
      renderMode,
      worldFill,
      worldFillAlpha,
      worldFillGradient,
      worldFillVisible,
      worldStroke,
      worldStrokeAlpha,
      worldStrokeGradient,
      worldStrokeVisible,
      worldStrokeWidth,
      mapDepth,
      tiltX,
      tiltY,
      viewMode,
      flatProjection,
      riversVisible,
      citiesVisible,
      citiesMinPop,
      shaderSettings,
      globeSettings,
      spaceSettings,
      flowSettings,
      animationsEnabled,
    }),
    [
      selection, stateSelection, background, transparent, backgroundStyle,
      density, dotSize, dotColor, dotColorAlpha, dotGradient, dotsVisible,
      shape, dotRotation, shapeRotationSpeed, sizeVary, asciiSymbol, customShape,
      renderMode, worldFill, worldFillAlpha, worldFillGradient, worldFillVisible,
      worldStroke, worldStrokeAlpha, worldStrokeGradient, worldStrokeVisible,
      worldStrokeWidth, mapDepth, tiltX, tiltY, viewMode, flatProjection,
      riversVisible, citiesVisible, citiesMinPop, shaderSettings, globeSettings,
      spaceSettings, flowSettings, animationsEnabled, hexColors,
    ],
  );

  // Takes the look baseline on the render that applied the look (see
  // lookBaselineRef), never on a later edit.
  useEffect(() => {
    if (lookBaselineRef.current?.pending === lookApplyCount) {
      lookBaselineRef.current = JSON.stringify(buildCurrentConfig());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookApplyCount]);

  // A design opened from a link isn't saved until it's edited. The settings
  // a link sets are held (hooks/use-persisted-state.js), the design as the
  // link left it is the baseline, and the first change to it saves the whole
  // design as it stands, link and all. The view isn't a saved setting, so
  // switching between Flat and Globe is no edit. The link leaves the address
  // at that edit too, so a reload before it opens the link again.
  const [linkShown, setLinkShown] = useState(false);
  const linkBaselineRef = useRef(null);
  useEffect(() => {
    if (!openedFromLink) return undefined;
    const { version: _version, viewMode: _viewMode, ...design } = buildCurrentConfig();
    const endHold = holdPersistedState([...Object.keys(design), "hexColors"]);
    // Batched with the link's own updates, which the route and share config
    // effects make in this same pass, so the baseline is the link's design.
    setLinkShown(true);
    return endHold;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!linkShown || !isPersistedStateHeld()) return;
    const { viewMode: _viewMode, ...design } = buildCurrentConfig();
    const shown = JSON.stringify(design);
    if (linkBaselineRef.current === null) {
      linkBaselineRef.current = shown;
    } else if (shown !== linkBaselineRef.current) {
      releasePersistedState();
      clearShareConfigFromUrl();
    }
  }, [linkShown, buildCurrentConfig]);

  // Read at click time, like getShareUrl, so it always matches the canvas.
  const isLookEdited = useCallback(
    () => lookBaselineRef.current !== JSON.stringify(buildCurrentConfig()),
    [buildCurrentConfig],
  );

  const exportConfig = () => {
    // Prepend a $schema reference so editors (VS Code, Cursor, WebStorm)
    // pick up autocomplete + validation when the user opens the
    // downloaded file. The schema lives at /public/schema/config.json.
    const config = {
      $schema: "https://globestudio.app/schema/config.json",
      ...buildCurrentConfig(),
    };
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: "application/json" });
    downloadBlob(blob, buildExportFilename(selected.label, "json", viewMode));
    setStatusMessage("Configuration exported");
  };

  // URL that restores the current customizations when opened — used by
  // the export modal's Share tab. Lands at "/" (not /looks/:id) so the
  // landing-page mount doesn't apply preset defaults on top of the
  // share config and clobber its differences.
  const getShareUrl = useCallback(
    () =>
      buildShareUrl(
        buildCurrentConfig(),
        typeof window !== "undefined" ? window.location.origin : "https://globestudio.app",
        "/",
      ),
    [buildCurrentConfig],
  );

  // Returns whether anything was applied, so the export dialog can say
  // when a file wasn't a usable configuration.
  const importConfig = (config) => {
    // A v3 link or a version 2 file carries hex colors, anything else old
    // ones. The design takes the config's color space, and the colors the
    // config leaves out are turned into ones that render the same in it.
    const configHexColors = hasHexColors(config);
    const safeConfig = normalizeConfig(config, undefined, configHexColors);
    if (!safeConfig) {
      setStatusMessage("Configuration could not be imported");
      return false;
    }
    toColorSpace(configHexColors);
    lookBaselineRef.current = null;
    setStartsOnDefault(false);
    const set = (key, setter) => {
      if (safeConfig[key] !== undefined) setter(safeConfig[key]);
    };
    if (safeConfig.selection !== undefined && (safeConfig.tiltX !== undefined || safeConfig.tiltY !== undefined)) {
      skipFaceSelectionRef.current = true;
      // If the selection didn't change, no effect consumes the flag: clear it.
      window.setTimeout(() => { skipFaceSelectionRef.current = false; }, 1000);
    }
    set("selection", setSelection);
    set("stateSelection", setStateSelection);
    set("background", setBackground);
    set("transparent", setTransparent);
    set("backgroundStyle", setBackgroundStyle);
    set("density", setDensity);
    set("dotSize", setDotSize);
    set("dotColor", setDotColor);
    set("dotColorAlpha", setDotColorAlpha);
    set("dotGradient", setDotGradient);
    set("dotsVisible", setDotsVisible);
    set("shape", setShape);
    set("dotRotation", setDotRotation);
    set("shapeRotationSpeed", setShapeRotationSpeed);
    set("sizeVary", setSizeVary);
    set("customShape", setCustomShape);
    set("asciiSymbol", setAsciiSymbol);
    set("renderMode", setRenderMode);
    set("worldFill", setWorldFill);
    set("worldFillAlpha", setWorldFillAlpha);
    set("worldFillGradient", setWorldFillGradient);
    set("worldFillVisible", setWorldFillVisible);
    set("worldStroke", setWorldStroke);
    set("worldStrokeAlpha", setWorldStrokeAlpha);
    set("worldStrokeGradient", setWorldStrokeGradient);
    set("worldStrokeVisible", setWorldStrokeVisible);
    set("worldStrokeWidth", setWorldStrokeWidth);
    set("mapDepth", setMapDepth);
    set("tiltX", setTiltX);
    set("tiltY", setTiltY);
    set("viewMode", setViewMode);
    set("flatProjection", setFlatProjection);
    set("riversVisible", setRiversVisible);
    set("citiesVisible", setCitiesVisible);
    set("citiesMinPop", setCitiesMinPop);
    set("animationsEnabled", setAnimationsEnabled);
    if (safeConfig.shaderSettings) setShaderSettings((current) => ({ ...current, ...safeConfig.shaderSettings }));
    if (safeConfig.globeSettings) setGlobeSettings((current) => ({ ...current, ...safeConfig.globeSettings }));
    if (safeConfig.spaceSettings) setSpaceSettings((current) => ({ ...current, ...safeConfig.spaceSettings }));
    if (safeConfig.flowSettings) setFlowSettings((current) => ({ ...current, ...safeConfig.flowSettings }));
    setStatusMessage("Configuration imported");
    return true;
  };

  // Declared here (not at the top of the component body) so `importConfig`
  // above is already initialized — calling
  // `useShareConfigImport(importConfig, …)` earlier hits the TDZ on the
  // first render.
  useShareConfigImport(importConfig, setStatusMessage);

  // A share link pasted into the Figma plugin, applied the way opening it
  // does: its look first (useRouteLook), then its config over that look
  // (useShareConfigImport). A link with no look opens on none, like "/?c=".
  // The paste field's status line says what happened, in place of "Applied
  // X". A paste outside the field also shows the shortcut toast, and says it
  // in the status region too: the toast mounts with its text, which screen
  // readers can miss.
  const loadDesignLink = ({ look, config }) => {
    if (look) applyLook(look);
    else setCurrentPresetId(null);
    if (config) importConfig(config);
    setStatusMessage("");
  };

  // Copy SVG on the SVG tab and Copy as vectors on the Figma tab. Each
  // passes the format its copy is counted under, svg-copy or figma-copy,
  // once the clipboard has the SVG.
  const copySvg = useCallback(async (format) => {
    try {
      await copyTextToClipboard(exportSvgData.svg);
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 1800);
      track("export_completed", { format, look: currentPresetId ?? "custom" });
      return true;
    } catch {
      setCopyStatus("manual");
      return false;
    }
  }, [currentPresetId, exportSvgData.svg]);

  // Called from every successful exportPng path but Copy image's (and only
  // those), so it doubles as the single choke point for the saved PNG's
  // export_completed event — one event per save, fired after the download,
  // never on click. Copy image hands its PNG to deliver instead, and
  // copyPng counts it.
  const flashPngSaved = () => {
    setPngStatus("saved");
    setStatusMessage("PNG saved");
    // Only clears the flash: a retry that already failed keeps its message.
    window.setTimeout(() => setPngStatus((status) => (status === "saved" ? "idle" : status)), 1800);
    track("export_completed", { format: "png", look: currentPresetId ?? "custom" });
  };

  // Every PNG path that ends without a file lands here (iOS returns no 2D
  // context over its canvas area limit at High and Ultra, for example). The
  // Image tab shows the failure until the next attempt or until the dialog
  // closes, like the Video tab.
  const failPngExport = (error) => {
    console.error("PNG export failed", error);
    setPngStatus("error");
    trackClientError("export-png", error);
  };

  // CI runs on Chromium with SwiftShader (software WebGL). The high-res
  // composer re-render that captureAtScale triggers can take ~5-10 s on
  // a software rasterizer where it's ~80 ms on real GPU. 4 s was too
  // tight for CI; the timeout fired before the blob was ready, the
  // Canvas2D fallback then did its own slow GPU readback, and the e2e
  // test would time out at 15 s. 12 s leaves clear headroom on CI while
  // still bailing on real hangs.
  const withExportTimeout = (promise, message, timeoutMs = 12000) =>
    Promise.race([
      promise,
      new Promise((_, reject) => {
        window.setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);

  // Shared Canvas2D finishing pass for PNG exports. Two jobs:
  // 1. Solid background — the renderer is alpha:true, so the page's solid
  //    background is CSS-only and never reaches the GL buffer; captured
  //    pixels come back transparent. Re-composite the color the preview
  //    shows (pngBackground: the light theme's cream, not the stored color).
  //    Space/flow backgrounds render in-canvas and pass through untouched.
  // 2. Aspect + W/H — when the export dialog requests explicit dimensions,
  //    draw with cover semantics (scale to fill, center, crop the longer
  //    dimension — never distort), matching the dialog's advertised
  //    center-crop math (export-modal computeDimensions).
  const pngBackground = exportBackground("png", backgroundSettings);
  const composePngBlob = (source, sourceW, sourceH, outW, outH) => {
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const context = canvas.getContext("2d");
    if (!context) return null;
    if (pngBackground) {
      context.fillStyle = pngBackground;
      context.fillRect(0, 0, outW, outH);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    const cover = Math.max(outW / sourceW, outH / sourceH);
    const drawW = sourceW * cover;
    const drawH = sourceH * cover;
    context.drawImage(source, (outW - drawW) / 2, (outH - drawH) / 2, drawW, drawH);
    // Encode synchronously via toDataURL rather than the async canvas.toBlob:
    // under software WebGL the toBlob callback can be starved by the running
    // render loop and never fire, leaving the export silently hung. toDataURL
    // blocks until it returns, so the export always completes.
    return dataUrlToBlob(canvas.toDataURL("image/png"));
  };

  // Explicit W×H requested by the export dialog, or null for native size.
  const exportTargetDims = (options) => {
    const width = Math.round(Number(options.width));
    const height = Math.round(Number(options.height));
    return width > 0 && height > 0 ? { width, height } : null;
  };

  const exportPng = async (options = {}) => {
    setPngStatus((status) => (status === "error" ? "idle" : status));
    // Copy image (copyPng below) takes the finished PNG and any failure
    // itself, in place of the download and the Image tab's error line.
    const { deliver, fail = failPngExport } = options;
    const activeGlobeCanvas = globeCanvasRef.current;
    if (activeGlobeCanvas?.width && activeGlobeCanvas?.height) {
      const scale = options.scale ?? exportScaleValue(canvasScale);
      const filename = buildExportFilename(selected.label, "png", viewMode);
      const target = exportTargetDims(options);
      const needsBackground = Boolean(pngBackground);

      // Divides the fallback's size below. 1 unless the capture timed out.
      let shrink = 1;

      // Prefer the true high-res re-render path when available — the WebGL scene
      // is rendered fresh at N× resolution so dots and stars stay crisp.
      if (typeof activeGlobeCanvas.captureAtScale === "function") {
        try {
          const blob = await withExportTimeout(
            activeGlobeCanvas.captureAtScale(scale),
            "High-res capture timed out",
          );
          if (blob) {
            let finalBlob = blob;
            if (needsBackground || target) {
              const bitmap = await createImageBitmap(blob);
              const outW = target?.width ?? bitmap.width;
              const outH = target?.height ?? bitmap.height;
              if (needsBackground || outW !== bitmap.width || outH !== bitmap.height) {
                finalBlob = composePngBlob(bitmap, bitmap.width, bitmap.height, outW, outH) ?? blob;
              }
              bitmap.close();
            }
            if (deliver) return deliver(finalBlob);
            if (isFigmaPlugin) await sendToFigma({ blob: finalBlob, density: scale });
            else downloadBlob(finalBlob, filename);
            flashPngSaved();
            return;
          }
        } catch (error) {
          console.warn("High-res capture failed, falling back to upscale", error);
          trackClientError("export-png", error);
          // Too slow for this device at N×, and so is an N× upscale, which
          // encodes on the main thread: the fallback saves at Draft size (1×),
          // the lower quality the error line would ask for, and finishes.
          if (/timed out/.test(error?.message)) shrink = Math.max(1, scale);
        }
      }

      // Fallback: Canvas2D upscale of the current framebuffer. Lower quality at
      // higher scales, and it fails when the browser won't allocate the canvas.
      // Read unframed, like captureAtScale, whatever state the phone sheet is in.
      activeGlobeCanvas.holdFullFrame?.(true);
      try {
        const pngBlob = composePngBlob(
          activeGlobeCanvas,
          activeGlobeCanvas.width,
          activeGlobeCanvas.height,
          Math.round((target?.width ?? activeGlobeCanvas.width * scale) / shrink),
          Math.round((target?.height ?? activeGlobeCanvas.height * scale) / shrink),
        );
        if (!pngBlob) throw new Error("No 2D canvas for the PNG fallback");
        if (deliver) return deliver(pngBlob);
        if (isFigmaPlugin) await sendToFigma({ blob: pngBlob, density: scale / shrink });
        else downloadBlob(pngBlob, filename);
        flashPngSaved();
      } catch (error) {
        fail(error);
      } finally {
        activeGlobeCanvas.holdFullFrame?.(false);
      }
      return;
    }

    const blob = new Blob([exportSvgData.svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const image = new Image();

    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(exportSvgData.width);
      canvas.height = Math.round(exportSvgData.height);
      const context = canvas.getContext("2d");
      if (!context) {
        URL.revokeObjectURL(url);
        fail(new Error("No 2D canvas for the SVG to PNG export"));
        return;
      }
      // Rasterizes the SVG, so it takes the SVG's background.
      if (svgBackground) {
        context.fillStyle = svgBackground;
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((pngBlob) => {
        if (pngBlob && deliver) {
          deliver(pngBlob);
        } else if (pngBlob) {
          downloadBlob(pngBlob, buildExportFilename(selected.label, "png", viewMode));
          flashPngSaved();
        } else {
          fail(new Error("toBlob returned null"));
        }
        URL.revokeObjectURL(url);
      }, "image/png");
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      fail(new Error("The SVG didn't load as an image"));
    };

    image.src = url;
  };

  // The design as a 3D model, built from the scene by the globe canvas
  // (three/glb-export.js). A failure shows in the 3D tab like a PNG's in Image.
  const exportGlb = async (options) => {
    setGlbStatus((status) => (status === "error" ? "idle" : status));
    try {
      const bytes = await globeCanvasRef.current.exportGlb(options);
      downloadBlob(new Blob([bytes], { type: "model/gltf-binary" }), buildExportFilename(selected.label, "glb", viewMode));
      setGlbStatus("saved");
      setStatusMessage("GLB saved");
      window.setTimeout(() => setGlbStatus((status) => (status === "saved" ? "idle" : status)), 1800);
      track("export_completed", { format: "glb", look: currentPresetId ?? "custom" });
    } catch (error) {
      console.error("GLB export failed", error);
      setGlbStatus("error");
      trackClientError("export-glb", error);
    }
  };

  const prefetchGlb = () => globeCanvasRef.current?.prefetchGlb?.();

  // The GLB's size saved each way, for the 3D tab. A new function whenever
  // the design or its clicked dots change, or a layer lands after them (the
  // Solid land after its atlas loads), so the tab asks again. Layers count
  // only while the dialog is open: it asks as it opens.
  const [layerLoads, setLayerLoads] = useState(0);
  const countLayerLoad = useCallback(() => setLayerLoads((count) => count + 1), []);
  const estimateGlb = useCallback(
    () => globeCanvasRef.current?.estimateGlb?.() ?? Promise.reject(new Error("No globe canvas")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [buildCurrentConfig, selectedDots, layerLoads],
  );

  // Copy image: the PNG that Export PNG would save, put on the clipboard
  // instead of in a file. Resolves once it is there, counted as png-copy,
  // and rejects if the render or the clipboard fails.
  const copyPng = (options = {}) =>
    copyImageToClipboard(
      new Promise((deliver, fail) => {
        exportPng({ ...options, deliver, fail }).catch(fail);
      }),
    ).then(() => track("export_completed", { format: "png-copy", look: currentPresetId ?? "custom" }));

  // WebKit at DPR 3 (every recent iPhone) composites the WebGL canvas blank
  // while the six-layer drop-shadow halo below is on it: headless WebKit with
  // the iPhone 14 profile showed no globe on Default and Bloom, and DPR 2 or
  // Chromium rendered fine. Dense and touch screens skip the CSS halo; the
  // globe's own shader atmosphere still draws a glow there.
  const skipCanvasHalo = useMemo(() => {
    if (typeof window === "undefined") return false;
    return window.devicePixelRatio > 2 || Boolean(window.matchMedia?.("(pointer: coarse)").matches);
  }, []);

  const isViewTransitioning = Boolean(viewTransition);
  const globeGlowOpacity = viewMode === "globe" && globeSettings.glow
    ? (globeSettings.look === "borderless" ? 0.18 : 0.12)
      + (clampNumber(globeSettings.glowStrength, 0, 100) / 100) * (globeSettings.look === "borderless" ? 0.48 : 0.36)
    : 0;

  const isSpaceBackground = backgroundStyle === "space";
  const isFlowBackground = backgroundStyle === "flow";
  const isTransparentBackground = backgroundStyle === "transparent" || transparent;
  const isTransparentPreview = backgroundKind(backgroundSettings) === "transparent";
  // The drop-shadow halo is painted BEHIND the canvas, so it only shows
  // where the canvas has transparent pixels. Space and flow backgrounds are
  // full-screen and opaque (alpha 1), and the canvas stays opaque when the
  // post pass composites that bg behind the effect ("Shader on bg: Skip";
  // flow always shades) or when the effect passes the scene's alpha through
  // untouched (none, bloom, aurora). The halo is then fully hidden, yet the
  // compositor still re-blurs six full-screen layers on every canvas frame,
  // so drop it there.
  const canvasIsOpaque =
    (isSpaceBackground || isFlowBackground) &&
    (isSpaceBackground && !shadeBackground
      ? true
      : ["none", "bloom", "aurora"].includes(effectiveShaderSettings.effect || "none"));
  const canvasHaloWanted = globeSettings.glow && !skipCanvasHalo && !canvasIsOpaque;
  // Low power mode drops that halo and previews at one device pixel. With
  // no halo to drop on a 1x screen it changes nothing, so the notice that
  // says effects were reduced stays away.
  const lowPowerChangesPreview =
    canvasHaloWanted || (typeof window !== "undefined" && window.devicePixelRatio > 1);
  // In light UI theme, a solid-background look renders see-through so the
  // light page shows behind it — Halftone reads as ink on paper, not a stark
  // white box (the old theme-invert) or a low-contrast dark fill. The canvas
  // composites over the light page color, so this is a clean light surface,
  // NOT the export-transparency checkerboard (that stays gated to a user-
  // chosen transparent background). Space / flow looks keep their generative
  // backgrounds in both themes.
  const isLightCanvas = uiTheme === "light" && !isSpaceBackground && !isFlowBackground;
  const effectiveTransparent = isTransparentBackground || isSpaceBackground || isFlowBackground || isLightCanvas;

  // Command-palette actions. Built fresh on every render — cheap, and
  // it means the closures always capture the latest values (current
  // viewMode, panel-collapsed state, etc.) without juggling deps.
  // Preset rows carry the preset object so the palette can render the
  // matching LookPreview thumbnail.
  const paletteActions = [
    ...lookPresets.map((preset) => ({
      id: `apply:${preset.id}`,
      label: preset.name,
      // Look badge dropped — the preset name alone is recognizable
      // and the badge added visual clutter. Other action types still
      // carry their group badges since "View" / "Help" / etc. genuinely
      // disambiguate.
      preset,
      // Searchable adjectives (e.g. "synthwave", "retro", "print") so
      // typing in Cmd+K finds presets by vibe, not just exact name.
      // See src/data/preset-tags.js.
      tags: presetTags[preset.id],
      run: () => applyLook(preset),
    })),
    {
      id: "shuffle",
      label: "Shuffle to a random look",
      group: "Action",
      kbd: "S",
      run: () => shuffleLook(),
    },
    {
      id: "reset",
      label: "Reset to defaults",
      group: "Action",
      kbd: "R",
      run: () => handleReset(),
    },
    {
      id: "view",
      label: viewMode === "globe" ? "Switch to flat view" : "Switch to globe view",
      group: "View",
      kbd: "G",
      run: () => changeViewMode(viewMode === "globe" ? "flat" : "globe"),
    },
    {
      id: "panel",
      label: panelCollapsed ? "Show control panel" : "Hide control panel",
      group: "View",
      kbd: "H",
      run: () => setPanelCollapsed((v) => !v),
    },
    {
      id: "export",
      label: "Open export dialog",
      group: "Action",
      kbd: "D",
      run: () => openExportModal("palette"),
    },
    {
      id: "shortcuts",
      label: "Show keyboard shortcuts",
      group: "Help",
      kbd: "?",
      run: () => setShortcutsOpen(true),
    },
    {
      id: "about",
      label: "About Globestudio",
      group: "Help",
      run: () => setAboutOpen(true),
    },
  ];

  // Rendered in one of two places in the sheet, see below.
  const looksBar = (
    <LooksBar
      onPick={applyLook}
      appliedId={appliedLookId}
      currentId={currentPresetId ?? (startsOnDefault ? "default" : null)}
    />
  );

  return (
    <main
      className={`app-shell ${viewMode === "globe" ? "is-globe-mode" : "is-flat-mode"} ${
        globeSettings.look === "borderless" ? "is-borderless-globe" : ""
      } ${
        isTransparentPreview ? "is-transparent-preview" : ""
      } ${
        isSpaceBackground ? "is-space-background" : ""
      } ${
        isFlowBackground ? "is-flow-background" : ""
      } ${
        panelCollapsed ? "is-panel-collapsed" : ""
      } ${
        viewTransition ? `is-view-transitioning is-${viewTransition}` : ""
      } ${
        currentPresetId ? "has-preset-detail" : ""
      } ${
        appliedLookId ? "is-preset-applying" : ""
      }`}
      style={{
        "--preview-bg": previewBackground(backgroundSettings),
        "--map-offset-x": `${mapOffset.x}px`,
        "--map-offset-y": `${mapOffset.y}px`,
        "--map-perspective": `${1800 - mapDepth * 14}px`,
        "--map-zoom": mapZoom,
        "--shader-glow": `${Math.max(0, shaderSettings.intensity * 0.16)}px`,
        "--shader-glow-wide": `${Math.max(0, shaderSettings.intensity * 0.32)}px`,
        "--globe-bg-glow-opacity": globeGlowOpacity,
        // glowSpread (panel label: "Blur") — three stacked CSS
        // drop-shadows at progressive radii and opacities. Each
        // drop-shadow is a single Gaussian halo around the canvas's
        // alpha (the globe silhouette); the SUM of three Gaussians
        // at different scales reads as a smooth multi-scale gradient
        // that fades cleanly from a bright tight core through a
        // mid-range haze into a faint ambient bleed. UnrealBloomPass
        // was tried but its multi-mip extraction looks patchy
        // against a black background; layered Gaussians don't.
        // All radii and alphas scale linearly with the slider so 0
        // is literally invisible (zero GPU cost) and 100 is a wide
        // soft cyan halo.
        "--globe-glow-spread": `${30 + (clampNumber(globeSettings.glowSpread, 0, 100) / 100) * 80}%`,
        "--globe-glow-blur": `${(clampNumber(globeSettings.glowSpread, 0, 100) / 100) * 56}px`,
        "--globe-canvas-halo": canvasHaloWanted && !lowPowerActive
          ? (() => {
              const t = clampNumber(globeSettings.glowSpread, 0, 100) / 100;
              // SIX Gaussian halo layers in geometric ~1.8× radius
              // progression — sum-of-Gaussians at this density is
              // mathematically much closer to a smooth radial
              // gradient than 3 layers were. Each chained
              // drop-shadow also operates on the output of the
              // previous, which adds a second-order softening of
              // the inner layers as the outer ones blur the
              // composite. Net result: continuous falloff from
              // bright core → ambient bleed at ~220px.
              // Alphas chosen so the per-layer sum stays close to
              // perceptual unity at slider 100 (Σα ≈ 1.25).
              const layers = [
                { r: 10, a: 0.45 },
                { r: 24, a: 0.32 },
                { r: 48, a: 0.22 },
                { r: 90, a: 0.14 },
                { r: 150, a: 0.08 },
                { r: 220, a: 0.04 },
              ];
              // User-picked glow color drives the halo so the shader
              // atmosphere and the CSS bloom stay perceptually matched.
              // Default cyan keeps the old "borderless" feel.
              const userGlow = globeSettings.glowColor;
              const rgb = userGlow ? hexToRgb(userGlow) : null;
              const color = rgb ? `${rgb.r}, ${rgb.g}, ${rgb.b}` : "140, 220, 255";
              return layers
                .map(
                  (l) =>
                    `drop-shadow(0 0 ${l.r * t}px rgba(${color}, ${l.a * t}))`,
                )
                .join(" ");
            })()
          : "none",
        "--shader-intensity": shaderSettings.intensity / 100,
        "--shader-split": `${shaderSettings.split}px`,
        "--shader-split-neg": `${-shaderSettings.split}px`,
        "--tilt-x": `${tiltX}deg`,
        "--tilt-y": `${tiltY}deg`,
      }}
    >
      {/* Skip link — visible only when keyboard-focused, lands on the canvas
          so keyboard users don't have to tab through chrome to reach the
          globe. WCAG 2.4.1 Bypass Blocks (Level A). */}
      <a href="#globe-canvas" className="skip-link">Skip to globe</a>
      <h1 className="visually-hidden">{pageHeading(lookPresets.find((p) => p.id === currentPresetId))}</h1>
      <div className="visually-hidden" role="status" aria-live="polite">{statusMessage}</div>
      {/* Persistent screen-reader description of canvas state. The existing
          aria-live status above narrates *changes*; this proxy gives
          assistive tech a *persistent* description that's navigable any time.
          See docs/plans/accessibility-rollout.md Phase 5. */}
      <CanvasA11yProxy
        viewMode={viewMode}
        renderMode={renderMode}
        selection={selected}
        lookId={appliedLookId}
        lookName={lookPresets.find((p) => p.id === appliedLookId)?.name}
        density={density}
        dotCount={viewDots}
        effect={shaderSettings.effect}
        flatProjection={flatProjection}
        riversVisible={riversVisible}
        citiesVisible={citiesVisible}
      />


      {!webglSupported ? (
        <NoWebGLFallback />
      ) : (
      <ErrorBoundary
        onError={(error) => {
          if (!error?.noWebGL) {
            trackClientError("globe", error);
            return;
          }
          // A context three.js couldn't start on (see GlobeBackground) is no
          // WebGL: the still fallback, not a Reload that fails the same way.
          setWebglSupported(false);
          trackClientError("webgl", `no WebGL: ${error.message}`);
        }}
        fallback={({ reset, error }) => (
          <div className="map-background-error" role="alert">
            <p>Couldn’t load the globe view.</p>
            <div className="map-background-error-actions">
              <button type="button" className="button" onClick={() => { reset(); window.location.reload(); }}>
                Reload
              </button>
              {/* Pre-fills the bug-report form with the error message so we
                  see what the user hit. Encoded so newlines + special chars
                  flow through cleanly. */}
              <a
                className="button button-ghost"
                href={`https://github.com/alevizio/globestudio/issues/new?template=bug-report.yml&title=${encodeURIComponent("[bug]: globe view failed to load")}&what-happened=${encodeURIComponent(`Error: ${error?.message || "unknown"}\n\nURL: ${typeof window !== "undefined" ? window.location.href : ""}\nUA: ${typeof navigator !== "undefined" ? navigator.userAgent : ""}`)}`}
                target="_blank"
                rel="noreferrer noopener"
              >
                Report this issue
              </a>
            </div>
          </div>
        )}
      >
        <Suspense fallback={<div className="map-background-placeholder" aria-hidden="true" />}>
          <GlobeBackground
            mapData={mapData}
            selectedDots={selectedDots}
            hexColors={hexColors}
            dotColor={dotColor}
            dotSize={dotSize}
            dotsVisible={dotsVisible}
            shape={shape}
            dotRotation={dotRotation}
            shapeRotationSpeed={motionFrozen ? 0 : shapeRotationSpeed}
            sizeVary={sizeVary}
            asciiSymbol={asciiSymbol}
            customShape={customShape}
            dotGradient={dotGradient}
            dotColorAlpha={dotColorAlpha}
            renderMode={renderMode}
            worldFill={worldFill}
            worldFillAlpha={worldFillAlpha}
            worldFillGradient={worldFillGradient}
            worldFillVisible={worldFillVisible}
            worldStroke={worldStroke}
            worldStrokeAlpha={worldStrokeAlpha}
            worldStrokeGradient={worldStrokeGradient}
            worldStrokeVisible={worldStrokeVisible}
            worldStrokeWidth={worldStrokeWidth}
            flatProjection={flatProjection}
            riversVisible={riversVisible}
            citiesVisible={citiesVisible}
            citiesMinPop={citiesMinPop}
            customTopology={customTopology}
            customTopologyVisible={customTopologyVisible}
            selectionCountryCodes={selected.countryCodes}
            selectionCollection={selected.collection}
            background={isSpaceBackground
              ? SPACE_BACKGROUND_BASE
              : isFlowBackground
                ? FLOW_BACKGROUND_BASE
                : background}
            transparent={effectiveTransparent}
            morphMode={viewMode === "globe" ? "globe" : "flat"}
            morphTransition={viewTransition}
            interactive={!isViewTransitioning}
            mapOffset={mapOffset}
            setMapOffset={setMapOffset}
            mapZoom={mapZoom}
            setMapZoom={setMapZoom}
            mapDepth={mapDepth}
            uiTheme={uiTheme}
            tiltX={tiltX}
            tiltY={tiltY}
            setSelectedDots={setSelectedDots}
            shaderSettings={effectiveShaderSettings}
            globeSettings={effectiveGlobeSettings}
            spaceSettings={effectiveSpaceSettings}
            flowSettings={effectiveFlowSettings}
            backgroundStyle={backgroundStyle}
            shadeBackground={isFlowBackground ? true : shadeBackground}
            reducedMotion={motionFrozen}
            lowPower={lowPowerActive}
            onLowPower={detectsLowPower ? reportLowPower : null}
            lookId={currentPresetId}
            onLayerLoad={exportModalOpen ? countLayerLoad : null}
            canvasHandleRef={globeCanvasRef}
            panelCollapsed={panelCollapsed}
            sheetRef={railRef}
            topBarRef={topBarRef}
            label={`${selected.label} dotted ${viewMode === "globe" ? "globe" : "map"} background`}
          />
        </Suspense>
      </ErrorBoundary>
      )}

      {/* On phones a slim bar across the top holds the view switch and
          Export in every sheet state; elsewhere it adds no box. */}
      <div className="top-bar" ref={topBarRef}>
        <ViewModeSwitch viewMode={viewMode} setViewMode={changeViewMode} />
        {isMobileSheet && (
          <button
            type="button"
            className={`panel-icon-button panel-icon-button--primary top-bar-export${isFigmaPlugin ? " top-bar-export--insert" : ""}`}
            onClick={() => openExportModal("button")}
            aria-label={isFigmaPlugin ? "Insert into Figma" : "Open export dialog"}
          >
            {/* In Figma a download icon reads as saving a file; the word
                says the design lands on the canvas. */}
            {isFigmaPlugin ? "Insert" : <Download size={16} />}
          </button>
        )}
      </div>
      <MapZoomControls value={mapZoom} onChange={setMapZoom} />

      {!isFigmaPlugin && (
      <>
      <a
        className="social-link bug-link"
        href="https://github.com/alevizio/globestudio/issues/new?template=bug-report.yml"
        target="_blank"
        rel="noreferrer noopener"
        aria-label="Report a bug"
        data-tooltip="Report a bug"
      >
        <Bug size={17} />
      </a>
      <nav className="social-links" aria-label="Project links">
        <a
          className="social-link"
          href="https://github.com/alevizio/globestudio"
          target="_blank"
          rel="noreferrer noopener"
          aria-label="View source on GitHub"
          data-tooltip="View source on GitHub"
        >
          <Github size={17} />
        </a>
      </nav>
      </>
      )}

      {panelCollapsed && (
        <button
          type="button"
          className="panel-toggle"
          onClick={() => setPanelCollapsed(false)}
          aria-label="Show panel"
          data-tooltip="Show panel (H)"
        >
          <PanelLeftOpen size={17} />
        </button>
      )}

      <section
        ref={railRef}
        // is-dragging and --drag-offset are written by useSheetDrag straight
        // to the element, so a drag doesn't re-render the app.
        className={`control-rail ${panelCollapsed ? "is-collapsed" : ""}`}
        // aria-hidden alone leaves the rail's ~80 controls in the Tab order
        // when collapsed; inert removes them from focus + hit-testing too.
        // Desktop only: the mobile collapsed sheet is an interactive peek,
        // so its grabber and looks stay in the accessibility tree too (the
        // rest goes inert with control-rail-body below).
        aria-label="Options panel"
        aria-hidden={(panelCollapsed && !isMobileSheet) || undefined}
        inert={(panelCollapsed && !isMobileSheet) || undefined}
      >
        <button
          type="button"
          className="mobile-drag-handle"
          {...sheetHandleProps}
          aria-label="All options"
          aria-expanded={!panelCollapsed}
          aria-controls="options-panel-body"
        >
          <span className="mobile-drag-handle-bar" aria-hidden="true" />
        </button>
        {/* Phones: the peek is the grabber and the looks, so the looks come
            first in the sheet, for the eye and for focus order alike. */}
        {isMobileSheet && looksBar}
        {/* Everything below the looks. In the phone peek it sits under the
            screen edge, so it leaves the focus order and the accessibility
            tree until the sheet opens. */}
        <div
          id="options-panel-body"
          className="control-rail-body"
          inert={(isMobileSheet && panelCollapsed) || undefined}
        >
          <div className="panel-header">
            <div className="panel-meta">
              <span
                className={`panel-meta-icon ${appliedLookId ? "is-rippling" : ""}`}
                role="img"
                aria-label={`${selected.label}: ${
                  dotsVisible ? `${dotCount.toLocaleString()} dots` : "dots off"
                }`}
                title={`${selected.label}: ${
                  dotsVisible ? `${dotCount.toLocaleString()} dots` : "dots off"
                }`}
              >
                <DottedGlobe size={56} />
              </span>
            </div>
            <div className="panel-header-actions">
              <button
                type="button"
                className="panel-icon-button"
                onClick={toggleTheme}
                aria-label={uiTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                aria-pressed={uiTheme === "light"}
                data-tooltip={uiTheme === "dark" ? "Switch to light UI" : "Switch to dark UI"}
              >
                {uiTheme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              </button>
              <button
                type="button"
                className="panel-icon-button"
                onClick={() => setAboutOpen(true)}
                aria-label="About Globestudio"
                data-tooltip="About"
              >
                <Info size={16} />
              </button>
              <button
                type="button"
                className="panel-icon-button panel-icon-button--keyboard"
                onClick={() => setShortcutsOpen(true)}
                aria-label="Show keyboard shortcuts"
                data-tooltip="Keyboard shortcuts (?)"
              >
                <Keyboard size={16} />
              </button>
              <button
                type="button"
                className="panel-icon-button panel-icon-button--hide-panel"
                onClick={() => setPanelCollapsed(true)}
                aria-label="Hide panel"
                data-tooltip="Hide panel (H)"
              >
                <PanelLeftClose size={16} />
              </button>
              {/* Phones have Export in the top bar instead. */}
              {!isMobileSheet && (
                <button
                  type="button"
                  className="panel-icon-button panel-icon-button--primary"
                  onClick={() => openExportModal("button")}
                  aria-label="Open export dialog"
                  data-tooltip="Export (D)"
                >
                  <Download size={16} />
                </button>
              )}
            </div>
          </div>
          {!isMobileSheet && looksBar}
          {isFigmaPlugin && (
            <Suspense fallback={null}>
              <FigmaPasteLink
                onLoad={loadDesignLink}
                onPagePaste={(message) => {
                  flashKeyboardHint("⌘V", message);
                  setStatusMessage(message);
                }}
              />
            </Suspense>
          )}

          <ControlPanel
              selection={selection}
              setSelection={(value) => {
                handleSelectionChange(value);
                setSelectedDots(new Set());
              }}
              stateSelection={stateSelection}
              setStateSelection={(value) => {
                setStateSelection(value);
                setSelectedDots(new Set());
              }}
              background={background}
              setBackground={setBackground}
              transparent={transparent}
              setTransparent={setTransparent}
              backgroundStyle={backgroundStyle}
              setBackgroundStyle={setBackgroundStyle}
              shadeBackground={shadeBackground}
              setShadeBackground={setShadeBackground}
              spaceSettings={spaceSettings}
              setSpaceSettings={setSpaceSettings}
              flowSettings={flowSettings}
              setFlowSettings={setFlowSettings}
              mapDepth={mapDepth}
              setMapDepth={setMapDepth}
              tiltX={tiltX}
              setTiltX={setTiltX}
              tiltY={tiltY}
              setTiltY={setTiltY}
              density={density}
              setDensity={setDensity}
              dotSize={dotSize}
              setDotSize={setDotSize}
              dotColor={dotColor}
              setDotColor={pickedSetters.setDotColor}
              dotColorAlpha={dotColorAlpha}
              setDotColorAlpha={setDotColorAlpha}
              dotGradient={dotGradient}
              setDotGradient={pickedSetters.setDotGradient}
              dotsVisible={dotsVisible}
              setDotsVisible={setDotsVisible}
              shape={shape}
              dotRotation={dotRotation}
              setShape={setShape}
              setDotRotation={setDotRotation}
              shapeRotationSpeed={shapeRotationSpeed}
              setShapeRotationSpeed={setShapeRotationSpeed}
              sizeVary={sizeVary}
              setSizeVary={setSizeVary}
              asciiSymbol={asciiSymbol}
              customShape={customShape}
              setCustomShape={setCustomShape}
              setAsciiSymbol={setAsciiSymbol}
              renderMode={renderMode}
              setRenderMode={handleRenderModeChange}
              worldFill={worldFill}
              setWorldFill={pickedSetters.setWorldFill}
              worldFillAlpha={worldFillAlpha}
              setWorldFillAlpha={setWorldFillAlpha}
              worldFillGradient={worldFillGradient}
              setWorldFillGradient={pickedSetters.setWorldFillGradient}
              worldFillVisible={worldFillVisible}
              setWorldFillVisible={setWorldFillVisible}
              worldStroke={worldStroke}
              setWorldStroke={pickedSetters.setWorldStroke}
              worldStrokeAlpha={worldStrokeAlpha}
              setWorldStrokeAlpha={setWorldStrokeAlpha}
              worldStrokeGradient={worldStrokeGradient}
              setWorldStrokeGradient={pickedSetters.setWorldStrokeGradient}
              worldStrokeVisible={worldStrokeVisible}
              setWorldStrokeVisible={setWorldStrokeVisible}
              worldStrokeWidth={worldStrokeWidth}
              setWorldStrokeWidth={setWorldStrokeWidth}
              flatProjection={flatProjection}
              setFlatProjection={handleProjectionChange}
              riversVisible={riversVisible}
              setRiversVisible={handleRiversToggle}
              citiesVisible={citiesVisible}
              setCitiesVisible={handleCitiesToggle}
              citiesMinPop={citiesMinPop}
              setCitiesMinPop={setCitiesMinPop}
              customTopologyRaw={customTopologyRaw}
              setCustomTopologyRaw={setCustomTopologyRaw}
              customTopology={customTopology}
              customTopologyVisible={customTopologyVisible}
              setCustomTopologyVisible={setCustomTopologyVisible}
              shaderSettings={shaderSettings}
              setShaderSettings={setShaderSettings}
              globeSettings={globeSettings}
              setGlobeSettings={setGlobeSettings}
              hexColors={hexColors}
              onColorPick={pickColor}
              animationsEnabled={animationsEnabled}
              setAnimationsEnabled={setAnimationsEnabled}
              viewMode={viewMode}
              usStates={usStates}
            />
          {/* Phones: the look's copy ends the sheet's list, so the page never
              grows past the screen (see the below-the-fold one further down). */}
          {currentPresetId && isMobileSheet && (
            <PresetDetail preset={lookPresets.find((p) => p.id === currentPresetId)} />
          )}
        </div>
      </section>

      <ExportModal
        open={exportModalOpen}
        figmaPlugin={isFigmaPlugin}
        initialAspect={isFigmaPlugin ? (viewMode === "flat" ? "16:9" : "1:1") : "original"}
        onClose={() => {
          setExportModalOpen(false);
          setVideoStatus((status) => (status === "error" ? "idle" : status));
          setPngStatus((status) => (status === "error" ? "idle" : status));
          setGlbStatus((status) => (status === "error" ? "idle" : status));
        }}
        canvasWidth={globeCanvasRef.current?.clientWidth || globeCanvasRef.current?.width || 1920}
        canvasHeight={globeCanvasRef.current?.clientHeight || globeCanvasRef.current?.height || 1080}
        exportPng={exportPng}
        copyPng={copyPng}
        pngStatus={pngStatus}
        exportGlb={exportGlb}
        prefetchGlb={prefetchGlb}
        estimateGlb={estimateGlb}
        glbStatus={glbStatus}
        exportSvg={exportSvg}
        svgStatus={svgStatus}
        copySvg={copySvg}
        copyStatus={copyStatus}
        exportVideo={exportVideo}
        mp4Supported={mp4Supported}
        transparent={isTransparentPreview}
        videoStatus={videoStatus}
        videoProgress={videoProgress}
        videoDurationMs={videoDurationMs}
        setVideoDurationMs={setVideoDurationMs}
        videoSupported={videoSupported}
        exportConfig={exportConfig}
        importConfig={importConfig}
        getShareUrl={getShareUrl}
        lookName={lookPresets.find((p) => p.id === currentPresetId)?.name}
        isLookEdited={isLookEdited}
        regionName={selected.label}
        vectorDrops={exportVectorDrops}
      />

      <ShortcutsOverlay open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <AboutOverlay open={aboutOpen} onClose={() => setAboutOpen(false)} figmaPlugin={isFigmaPlugin} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={paletteActions}
      />

      {keyboardHint && (
        <div className="keyboard-hint" role="status" aria-live="polite">
          <KbdKey className="keyboard-hint-key">{keyboardHint.key}</KbdKey>
          <span className="keyboard-hint-label">{keyboardHint.label}</span>
        </div>
      )}
      <FollowTooltip />
      {!isFigmaPlugin && <OnboardingHint />}
      {webglSupported && lowPowerNoticeReady && lowPowerActive && lowPowerChangesPreview && !lowPowerNoticeDismissed && (
        // Either button removes the notice, so focus moves to the globe it
        // was about instead of falling back to the top of the page.
        <LowPowerNotice
          onRestore={() => {
            setLowPowerPref("off");
            globeCanvasRef.current?.focus({ preventScroll: true });
          }}
          onDismiss={() => {
            setLowPowerNoticeDismissed(true);
            globeCanvasRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
      {/* Per-preset long-form copy below the fold. Renders only when a
          preset is applied (i.e. on /looks/:id URLs). Drives SEO Phase 4
          — each preset URL gets 200+ words of unique designer-facing
          content + a "When to use this" section. See docs/plans/
          seo-rollout.md Phase 4 and src/data/preset-seo.js for the copy.
          On phones it renders inside the sheet instead (above). */}
      {currentPresetId && !isMobileSheet && (
        <PresetDetail preset={lookPresets.find((p) => p.id === currentPresetId)} />
      )}
    </main>
  );
};

export default App;
