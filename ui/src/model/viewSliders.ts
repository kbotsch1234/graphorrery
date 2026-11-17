// model/viewSliders — the view's sliders as data: each slider's section, label, hint, default range and response curve,
// and how it reads and writes the view settings. The user can re-range any slider (min, max, curve) in the slider
// preferences; a slider always has POSITIONS steps, and the curve spreads them: value = min + (max - min) * t^curve for
// t in [0, 1] — curve 1 is linear, > 1 gives finer control at the low end, < 1 finer at the high end. Edge colour is
// kept per theme (a comfortable edge on dark is not one on light), so its sliders read and write the current theme's.
// Percent-style values are 0–100. React-free.
import { DEFAULT_FORCE_PARAMS, type ForceParams } from "../engine/forceLayout";
import type { Theme } from "../engine/theme";

export const POSITIONS = 1000;

export interface Hsla { h: number; s: number; l: number; a: number }   // h in degrees; s, l, a in 0–100
export interface SelectionStyle { h: number; s: number; l: number; haloOpacity: number; haloSize: number; tint: number }
export interface ViewSettings {
  params: ForceParams;
  ticketHops: number;
  nodeSize: number;                          // × the base node radius
  sizeByLinks: number;                       // 0 = every node the same size … 100 = radius grows with √(links)
  edges: Record<Theme, Hsla>;
  selection: SelectionStyle;
  // landing distance in link lengths; mid-flight pull-back 0–100; which picks fly; whether a group flight frames the
  // whole group; the mouse's rotate / pan / zoom speed (× the default)
  camera: { flyDistance: number; flyArc: number; fly: Record<FlySource, boolean>; frameGroups: boolean; rotate: number; pan: number; zoom: number };
  // large graphs (model/contraction): fold on load while more than `contractAbove` nodes are shown (Infinity = never);
  // double-click expands one level, or the whole folded tree; a drag moves only the nodes within `dragHops` links of
  // the dragged node, the rest stays still; the layout stops `settleSeconds` after it was last set moving (a load,
  // ↺ refresh graph, a settings change, a drop — Infinity = it cools until at rest); a fresh or refreshed graph starts
  // with its communities spread `seedSpacing` × the default distance apart. Infinity is a session-only choice: it is
  // confirmed when picked and never saved (persistable).
  graph: { contractAbove: number; expandTree: boolean; dragHops: number; settleSeconds: number; seedSpacing: number };
  // FAILSAFES (Settings → Performance): frames slower than `slowFrameMs` on average for a few seconds pause the layout and
  // stop drawing links (Infinity = off); the view draws at most `maxFps` frames a second and at most `maxPixelRatio`
  // device pixels per CSS pixel; a graph above `sizeCeiling` nodes opens folded to it unless confirmed, whatever Fold
  // above says; a layout worker silent for `workerTimeoutS` is stopped; with `cpuPressure` on (opt-in, Chrome / Edge),
  // 10 s of serious CPU pressure while the layout runs pauses it (hooks/useCpuPressure); a Cypher query returns at most
  // `cypherRows` rows and is stopped after `cypherTimeoutS`
  performance: { slowFrameMs: number; maxFps: number; maxPixelRatio: number; sizeCeiling: number; workerTimeoutS: number;
    cpuPressure: boolean; cypherRows: number; cypherTimeoutS: number };
  // SEARCH: with `cypherShortcuts` on (opt-in), a click on a pattern, property or value in the Cypher tab's Schema, and
  // Insert picked, write into the query (cypher/cypherBuilder)
  search: { cypherShortcuts: boolean };
}

// where a pick comes from — each can fly the camera to what it picked, or not (Settings → Camera)
export type FlySource = "gods" | "communities" | "canvas" | "inspector" | "search" | "notes";
export const FLY_SOURCES: { key: FlySource; label: string }[] = [
  { key: "gods", label: "God nodes" }, { key: "communities", label: "Communities" }, { key: "canvas", label: "Graph clicks" },
  { key: "inspector", label: "Inspector links" }, { key: "search", label: "Search results" }, { key: "notes", label: "Notes" },
];

// The look and feel defaults were tuned by hand on a ~4,700-node graph (2026-11-16): stronger gravity and cluster pull
// than the engine's own defaults, a shell 1.5× the core, a dim green-grey edge on dark, flights that land a little further
// out, a click in the graph flying to the node, and a softer green selection — a faint, close wire halo, with enough
// tint to mark the node while it keeps its community colour.
export const DEFAULT_VIEW: ViewSettings = {
  params: { ...DEFAULT_FORCE_PARAMS, gravity: 0.0686, groupCohesion: 0.2645, wallScale: 1.5 },
  ticketHops: 2,
  nodeSize: 1,
  sizeByLinks: 30,
  edges: { dark: { h: 114.5, s: 10.3, l: 33.1, a: 30 }, light: { h: 215, s: 15, l: 40, a: 17.4 } },  selection: { h: 112, s: 66.5, l: 46.3, haloOpacity: 23.1, haloSize: 1.16, tint: 35.5 },
  camera: { flyDistance: 10.8, flyArc: 40, fly: { gods: true, communities: true, canvas: true, inspector: true, search: true, notes: true },
    frameGroups: true, rotate: 1, pan: 1, zoom: 1 },
  graph: { contractAbove: 5000, expandTree: false, dragHops: 4, settleSeconds: 10, seedSpacing: 1 },
  performance: { slowFrameMs: 250, maxFps: 240, maxPixelRatio: 2, sizeCeiling: 150000, workerTimeoutS: 10, cpuPressure: false,
    cypherRows: 10000, cypherTimeoutS: 30 },
  search: { cypherShortcuts: false },
};

// the settings as they may be saved: an Infinity (a confirmed, session-only choice) is written as the value last
// saved at that key, so it never survives a reload
export function persistable(view: ViewSettings, saved: ViewSettings): ViewSettings {
  const walk = (v: unknown, s: unknown): unknown => {
    if (v === Infinity) return s;
    if (v === null || typeof v !== "object" || Array.isArray(v)) return v;
    const so = (s ?? {}) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, walk(x, so[k])]));
  };
  return walk(view, saved) as ViewSettings;
}

// settings read back from disk, completed from the defaults: a key missing or of the wrong type takes its default, so a
// file written by an older GraphOrrery still loads
export function withDefaults(stored: unknown, defaults: unknown = DEFAULT_VIEW): ViewSettings {
  const merge = (s: unknown, d: unknown): unknown => {
    if (d === null || typeof d !== "object") return typeof s === typeof d ? s : d;
    const src = s !== null && typeof s === "object" && !Array.isArray(s) ? s as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(d as Record<string, unknown>).map(([k, v]) => [k, merge(src[k], v)]));
  };
  return merge(stored, defaults) as ViewSettings;
}

export type SliderSection = "Layout" | "Nodes" | "Edges" | "Selection" | "Camera" | "Large graphs" | "Performance" | "Search";
export const SECTIONS: readonly SliderSection[] = ["Layout", "Nodes", "Edges", "Selection", "Camera", "Large graphs", "Performance", "Search"];

export interface SliderRange { min: number; max: number; curve: number }
export interface SliderSpec {
  key: string;
  section: SliderSection;
  label: string;
  hint: string;
  range: SliderRange;                        // the default range
  integer?: boolean;
  // the slider's LAST position is Infinity: picking it asks for this confirmation first; it is never saved
  infinite?: { confirm: string };
  // the slider's FIRST position is 0 ("off"); the range spans the positions above it
  offAtMin?: boolean;
  format?: (v: number) => string;
  read: (v: ViewSettings, theme: Theme) => number;
  write: (v: ViewSettings, value: number, theme: Theme) => ViewSettings;
}

const param = (k: keyof ForceParams) => ({
  read: (v: ViewSettings) => v.params[k],
  write: (v: ViewSettings, x: number): ViewSettings => ({ ...v, params: { ...v.params, [k]: x } }),
});
const edge = (k: keyof Hsla) => ({
  read: (v: ViewSettings, t: Theme) => v.edges[t][k],
  write: (v: ViewSettings, x: number, t: Theme): ViewSettings => ({ ...v, edges: { ...v.edges, [t]: { ...v.edges[t], [k]: x } } }),
});
const sel = (k: keyof SelectionStyle) => ({
  read: (v: ViewSettings) => v.selection[k],
  write: (v: ViewSettings, x: number): ViewSettings => ({ ...v, selection: { ...v.selection, [k]: x } }),
});
const perf = (k: Exclude<keyof ViewSettings["performance"], "cpuPressure">) => ({
  read: (v: ViewSettings) => v.performance[k],
  write: (v: ViewSettings, x: number): ViewSettings => ({ ...v, performance: { ...v.performance, [k]: x } }),
});
const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (v: number) => v.toFixed(0);
const PCT: SliderRange = { min: 0, max: 100, curve: 1 };
const HUE: SliderRange = { min: 0, max: 360, curve: 1 };

export const SLIDERS: readonly SliderSpec[] = [
  { key: "repulsion", section: "Layout", label: "Core spread", hint: "Repulsion between nodes — higher opens the core",
    range: { min: 50, max: 1500, curve: 1 }, ...param("repulsion"), format: (v) => v.toFixed(0) },
  { key: "linkDistance", section: "Layout", label: "Link length", hint: "Rest length of every link",
    range: { min: 10, max: 150, curve: 1 }, ...param("linkDistance"), format: (v) => v.toFixed(0) },
  { key: "clusterSeparation", section: "Layout", label: "Cluster separation", hint: "How much links BETWEEN communities are weakened — higher pulls communities apart",
    range: { min: 0, max: 1, curve: 1 }, format: (v) => v.toFixed(2),
    read: (v) => r2(1 - v.params.groupLinkScale), write: (v, x) => ({ ...v, params: { ...v.params, groupLinkScale: r2(1 - x) } }) },
  { key: "groupCohesion", section: "Layout", label: "Cluster pull", hint: "Pull of each node toward its community's centre",
    range: { min: 0, max: 0.5, curve: 1 }, ...param("groupCohesion"), format: (v) => v.toFixed(2) },
  { key: "gravity", section: "Layout", label: "Gravity", hint: "Pull of every node toward the centre",
    range: { min: 0, max: 0.1, curve: 1 }, ...param("gravity"), format: (v) => v.toFixed(3) },
  { key: "wallScale", section: "Layout", label: "Shell size", hint: "The wall's radius as a multiple of the core's size (1× = the core itself). Disconnected pieces stop against it. The lowest position turns the wall off.",
    range: { min: 1, max: 3, curve: 1 }, offAtMin: true, ...param("wallScale"), format: (v) => (v === 0 ? "off" : `${v.toFixed(2)}× core`) },
  { key: "ticketHops", section: "Layout", label: "Ticket hops", hint: "Dragging a node lets it and its neighbours within this many hops cross the wall",
    range: { min: 0, max: 5, curve: 1 }, integer: true, format: (v) => (v === 0 ? "dragged only" : `${v} hop${v === 1 ? "" : "s"}`),
    read: (v) => v.ticketHops, write: (v, x) => ({ ...v, ticketHops: x }) },

  { key: "nodeSize", section: "Nodes", label: "Node size", hint: "Every node's radius",
    range: { min: 0.25, max: 3, curve: 1 }, format: (v) => `${v.toFixed(2)}×`,
    read: (v) => v.nodeSize, write: (v, x) => ({ ...v, nodeSize: x }) },
  { key: "sizeByLinks", section: "Nodes", label: "Size by links", hint: "0 = every node the same size; 100 = a node's radius grows with the square root of its number of links (100 links → 10× one link); a node holding folded nodes counts their links too",
    range: PCT, format: pct, read: (v) => v.sizeByLinks, write: (v, x) => ({ ...v, sizeByLinks: x }) },

  { key: "edgeOpacity", section: "Edges", label: "Opacity", hint: "How opaque every link is (0 = no links drawn). Kept per theme.",
    range: PCT, format: (v) => (v === 0 ? "off" : pct(v)), ...edge("a") },
  { key: "edgeHue", section: "Edges", label: "Hue", hint: "Link colour hue (degrees). Kept per theme.", range: HUE, format: (v) => `${v.toFixed(0)}°`, ...edge("h") },
  { key: "edgeSaturation", section: "Edges", label: "Saturation", hint: "Link colour saturation (0 = grey). Kept per theme.", range: PCT, format: pct, ...edge("s") },
  { key: "edgeLightness", section: "Edges", label: "Lightness", hint: "Link colour lightness (0 = black, 100 = white). Kept per theme.", range: PCT, format: pct, ...edge("l") },

  { key: "selHue", section: "Selection", label: "Hue", hint: "Selection highlight hue (degrees)", range: HUE, format: (v) => `${v.toFixed(0)}°`, ...sel("h") },
  { key: "selSaturation", section: "Selection", label: "Saturation", hint: "Selection highlight saturation", range: PCT, format: pct, ...sel("s") },
  { key: "selLightness", section: "Selection", label: "Lightness", hint: "Selection highlight lightness", range: PCT, format: pct, ...sel("l") },
  { key: "haloOpacity", section: "Selection", label: "Halo opacity", hint: "How opaque the wire halo around each selected node is (0 = no halo)",
    range: PCT, format: (v) => (v === 0 ? "off" : pct(v)), ...sel("haloOpacity") },
  { key: "haloSize", section: "Selection", label: "Halo size", hint: "The halo's radius as a multiple of the node's",
    range: { min: 1, max: 3, curve: 1 }, format: (v) => `${v.toFixed(2)}×`, ...sel("haloSize") },
  { key: "selTint", section: "Selection", label: "Tint", hint: "How far a selected node's own colour blends toward the highlight (0 = keeps its community colour)",
    range: PCT, format: pct, ...sel("tint") },

  { key: "flyDistance", section: "Camera", label: "Fly-in distance", hint: "How close a flight to a node lands, in link lengths (smaller = a deeper zoom)",
    range: { min: 2, max: 60, curve: 1.5 }, format: (v) => `${v.toFixed(1)} links`,
    read: (v) => v.camera.flyDistance, write: (v, x) => ({ ...v, camera: { ...v.camera, flyDistance: x } }) },
  { key: "flyArc", section: "Camera", label: "Flight arc", hint: "How far the camera pulls back mid-flight on a long trip (0 = a straight path)",
    range: PCT, format: pct, read: (v) => v.camera.flyArc, write: (v, x) => ({ ...v, camera: { ...v.camera, flyArc: x } }) },
  { key: "rotateSpeed", section: "Camera", label: "Rotate speed", hint: "How fast dragging rotates the view (× the default; higher = faster)",
    range: { min: 0.1, max: 4, curve: 1 }, format: (v) => `${v.toFixed(2)}×`, read: (v) => v.camera.rotate, write: (v, x) => ({ ...v, camera: { ...v.camera, rotate: x } }) },
  { key: "panSpeed", section: "Camera", label: "Pan speed", hint: "How fast a right-drag pans the view (× the default; higher = faster)",
    range: { min: 0.1, max: 4, curve: 1 }, format: (v) => `${v.toFixed(2)}×`, read: (v) => v.camera.pan, write: (v, x) => ({ ...v, camera: { ...v.camera, pan: x } }) },
  { key: "zoomSpeed", section: "Camera", label: "Zoom speed", hint: "How fast the wheel zooms (× the default; higher = faster)",
    range: { min: 0.1, max: 4, curve: 1 }, format: (v) => `${v.toFixed(2)}×`, read: (v) => v.camera.zoom, write: (v, x) => ({ ...v, camera: { ...v.camera, zoom: x } }) },

  { key: "contractAbove", section: "Large graphs", label: "Fold above", hint: "On load, a graph with more nodes than this is folded until at most this many are shown: first its single-link nodes into their neighbours, then whole communities into one member each, largest first. The last position (∞) never folds — confirmed, for this session only. Applies at the next ↺ refresh graph or reload.",
    range: { min: 500, max: 100000, curve: 2 }, integer: true,
    infinite: { confirm: "Never fold: every node of a large graph is drawn and laid out, which can make the page very slow or stall it. For this session only (not saved). Applies at ↺ refresh graph." },
    format: (v) => (v === Infinity ? "∞ never fold" : `${v.toLocaleString()} nodes`),
    read: (v) => v.graph.contractAbove, write: (v, x) => ({ ...v, graph: { ...v.graph, contractAbove: x } }) },
  { key: "dragHops", section: "Large graphs", label: "Drag reach", hint: "Dragging a node moves the nodes within this many links of it, less with each link; the rest of the graph stays still",
    range: { min: 1, max: 10, curve: 1 }, integer: true, format: (v) => `${v} link${v === 1 ? "" : "s"}`,
    read: (v) => v.graph.dragHops, write: (v, x) => ({ ...v, graph: { ...v.graph, dragHops: x } }) },
  { key: "settleSeconds", section: "Large graphs", label: "Settle within", hint: "The layout stops this long after it was last set moving (a load, ↺ refresh graph, a settings change, a drop) — on a large graph the last of its cooling is invisible but keeps redrawing every frame. The last position (∞) lets it cool until it comes to rest — confirmed, for this session only.",
    range: { min: 1, max: 120, curve: 1.5 }, integer: true,
    infinite: { confirm: "No settle limit: a large graph keeps re-laying itself out every frame until it comes to rest, which can take minutes and slows rotation. For this session only (not saved)." },
    format: (v) => (v === Infinity ? "∞ until at rest" : `${v} s`),
    read: (v) => v.graph.settleSeconds, write: (v, x) => ({ ...v, graph: { ...v.graph, settleSeconds: x } }) },
  { key: "seedSpacing", section: "Large graphs", label: "Community spacing", hint: "How far apart the communities start when a graph is loaded or ↺ refreshed (× the default, which grows with the graph's size) — each community starts as a cluster at its own place rather than everything at the centre",
    range: { min: 0.2, max: 4, curve: 1 }, format: (v) => `${v.toFixed(2)}×`,
    read: (v) => v.graph.seedSpacing, write: (v, x) => ({ ...v, graph: { ...v.graph, seedSpacing: x } }) },

  { key: "slowFrameMs", section: "Performance", label: "Slow-frame guard", hint: "When frames take longer than this on average for 3 seconds, the layout pauses and links stop being drawn until you resume — so an overloaded GPU cannot freeze the page. The last position (∞) turns the guard off — confirmed, for this session only.",
    range: { min: 50, max: 1000, curve: 1.5 }, integer: true,
    infinite: { confirm: "Turn the slow-frame guard off: a graph too heavy for this GPU can then hold the page (and the GPU) at a crawl with nothing to stop it. For this session only (not saved)." },
    format: (v) => (v === Infinity ? "∞ off" : `${v} ms a frame`), ...perf("slowFrameMs") },
  { key: "maxFps", section: "Performance", label: "Max frame rate", hint: "The view draws at most this many frames a second (it draws only while something moves). Lower = less GPU load on a high-refresh screen.",
    range: { min: 30, max: 360, curve: 1 }, integer: true, format: (v) => `${v} fps`, ...perf("maxFps") },
  { key: "maxPixelRatio", section: "Performance", label: "Render resolution", hint: "At most this many device pixels per screen pixel. On a high-DPI screen a lower value cuts GPU work sharply (the image is softer).",
    range: { min: 0.5, max: 3, curve: 1 }, format: (v) => `${v.toFixed(2)}×`, ...perf("maxPixelRatio") },
  { key: "sizeCeiling", section: "Performance", label: "Size ceiling", hint: "A graph with more nodes than this opens folded to this many, even when Fold above allows more (∞); a banner offers to draw it all anyway.",
    range: { min: 10000, max: 1000000, curve: 2 }, integer: true, format: (v) => `${v.toLocaleString()} nodes`, ...perf("sizeCeiling") },
  { key: "workerTimeoutS", section: "Performance", label: "Layout timeout", hint: "A layout step that has not answered for this long is stopped for good (its worker is ended) and the page says so — reload to start the layout again.",
    range: { min: 2, max: 120, curve: 1.5 }, integer: true, format: (v) => `${v} s`, ...perf("workerTimeoutS") },
  { key: "cypherRows", section: "Performance", label: "Cypher row limit", hint: "A Cypher query returns at most this many rows (the result says when it was cut short).",
    range: { min: 100, max: 1000000, curve: 2 }, integer: true, format: (v) => `${v.toLocaleString()} rows`, ...perf("cypherRows") },
  { key: "cypherTimeoutS", section: "Performance", label: "Cypher time limit", hint: "A Cypher query or graph algorithm still running after this long is stopped.",
    range: { min: 1, max: 600, curve: 1.5 }, integer: true, format: (v) => `${v} s`, ...perf("cypherTimeoutS") },
];

// slider position (0..POSITIONS) <-> value, through the range's curve
export function valueAt(pos: number, r: SliderRange, integer = false): number {
  const t = Math.min(1, Math.max(0, pos / POSITIONS));
  const v = r.min + (r.max - r.min) * Math.pow(t, r.curve);
  return integer ? Math.round(v) : v;
}
export function positionOf(value: number, r: SliderRange): number {
  if (r.max === r.min) return 0;
  const t = Math.min(1, Math.max(0, (value - r.min) / (r.max - r.min)));
  return Math.round(Math.pow(t, 1 / r.curve) * POSITIONS);
}
