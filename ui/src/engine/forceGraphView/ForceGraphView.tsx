// ported from ui/src/ds/forceGraphView/ForceGraphView.tsx (ProteinGraph viewer); GraphOrrery's own copy from here on.
import { useEffect, useMemo, useRef } from "react";
import type { CSSProperties } from "react";
import * as THREE from "three";
import { TrackballControls } from "three/examples/jsm/controls/TrackballControls.js";
import { createViewerRenderer, releaseObject, type ViewerRenderer } from "../renderer/createRenderer";
import { createWorkerForceEngine } from "../forceLayout";
import type { ForceDims, ForceEngine, ForceParams } from "../forceLayout";
import { NodeOverlays, type IconKind } from "./overlays";
import { groupSeeds } from "./seeding";
import { centreOf, easeTowards, fitLayout, groupPositions, placeAt, setClip, startFlight, stepFlight, type Flight, type FlightStyle } from "./flight";

// ForceGraphView — GraphOrrery's three.js engine for the graphify graph: a force-directed layout the user ARRANGES.
// Physics comes from the forceLayout seam (in a Web Worker), stepped from this view's own render-on-demand loop (draws
// only while the layout moves, a flight runs or the user interacts); nodes are ONE InstancedMesh and links ONE
// LineSegments, so the GPU object count is constant. Dragging a node (or the whole selection, when the grabbed node is
// selected) moves only the nodes within `dragHops` links of it, less with each link, and holds the rest still; a
// dropped node stays pinned where it was dropped until the layout is reset. A wall
// ticket lets the dragged neighbourhood cross the layout's
// wall. Per-node overlays (overlays.ts): selection halos, the hover ring, note markers, and the tree / fold icons of a
// large graph (click one; double-click a node to expand it); the node expanded / folded stays where it is (and the
// camera with it) while the layout settles, and nodes it shows start beside it. 2D lays out in the z = 0 plane (rotation off); 3D adds the
// third axis and trackball rotation. Shares nothing with the main viewers' engines (render-engines-isolated-duplicate).

// group → the layout clusters it; size → this node's radius factor (default 1), on top of nodeScale; near → a node new
// to the view starts at that node (e.g. the node it was folded under), not at the layout's centre
export interface ForceViewNode { id: string; color: number; label?: string; group?: string | number | null; size?: number; near?: string }
export interface ForceViewLink { source: string; target: string; color: number; label?: string }

interface ForceGraphViewProps {
  nodes: ForceViewNode[];
  links: ForceViewLink[];
  dims: ForceDims;
  params: ForceParams;
  selected: ReadonlySet<string>;
  highlight: number;                 // selection colour
  highlightMix: number;              // how far a selected node blends toward the highlight (0–1)
  nodeScale: number;                 // node radius factor
  resetNonce: number;                // bump → unpin all + re-run the default layout
  // dragging a node issues a wall TICKET to it and every node within this many hops, so its neighbourhood follows it
  // across the layout's wall
  ticketHops?: number;
  // dragging moves the nodes within this many links of the dragged ones (fading with each link); the rest stay still
  dragHops?: number;
  settleSeconds?: number;            // the layout stops this long after it was last set moving (Infinity = when at rest)
  seedSpacing?: number;              // how far apart communities start on a fresh graph / refresh (× the default)
  edgeOpacity?: number;             // how opaque the links are (0 = not drawn); default 0.85
  // a wire HALO in the highlight colour around each selected node: its opacity (0 = none) and radius as a multiple of
  // the node's. The hovered node gets a thinner ring in the same colour + opacity, drawn over everything.
  halo?: { opacity: number; scale: number } | null;
  // a new nonce FLIES the camera to the nodes `ids` — one node, or a group's centre (flight.ts); moving the camera
  // yourself ends it. Nodes not in the graph yet (being revealed) are flown to once they are.
  flyTo?: { ids: readonly string[]; nonce: number } | null;
  flightStyle?: FlightStyle;
  markers?: readonly { id: string; color: number }[];   // a diamond above each listed node — the notes' nodes
  onMarkerPick?: (id: string) => void;                   // a click on a node's note marker
  icons?: readonly { id: string; kind: IconKind }[];     // the tree / fold icons below nodes
  iconColor?: number;
  onIconPick?: (id: string, kind: IconKind) => void;     // a click on a node's icon
  onNodeDoubleClick?: (id: string) => void;
  // a new nonce: the next change to the graph is about this node (it was expanded / folded) — it stays where it is, and
  // the camera stays put, until the layout settles again
  anchor?: { id: string; nonce: number } | null;
  controlSpeeds?: { rotate: number; pan: number; zoom: number };   // × the default camera control speeds
  fitNonce?: number;                 // a new (non-zero) nonce eases the camera back onto the whole layout
  onPick?: (id: string | null, mods: { shift: boolean; toggle: boolean; alt: boolean }) => void;
  onHover?: (id: string | null) => void;
  // FAILSAFES: at most `maxFps` frames a second and `maxPixelRatio` device pixels per CSS pixel; frames averaging more
  // than `slowFrameMs` over 3 s pause the layout and hide the links (onGuard "slow"; a new `guardResume` nonce draws
  // them again); a layout silent for `workerTimeoutS` is stopped (onGuard "worker"); a lost GPU device (onGuard "gpu");
  // a new `freezeNonce` pauses the layout now (e.g. CPU pressure)
  maxFps?: number;
  maxPixelRatio?: number;
  slowFrameMs?: number;
  workerTimeoutS?: number;
  onGuard?: (g: GuardEvent) => void;
  guardResume?: number;
  freezeNonce?: number;
  onSettleClock?: (seconds: number | null) => void;   // seconds until the layout stops (Infinity = no limit; null = settled)
}
export interface GuardEvent { kind: "slow" | "worker" | "gpu"; message: string }

const NODE_R = 4;                    // base node radius in layout units
const SPHERE = new THREE.SphereGeometry(1, 16, 12);
const DEFAULT_FLIGHT: FlightStyle = { landDistance: 300, arc: 0.4 };
const NO_MARKERS: readonly { id: string; color: number }[] = [];
const NO_ICONS: readonly { id: string; kind: IconKind }[] = [];
const UNIT_SPEEDS = { rotate: 1, pan: 1, zoom: 1 };
const FIT_FILL = 0.85;              // a fit frames the layout to span this fraction of the view's smaller dimension
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color(), _h = new THREE.Color();

// hop distance from `seeds` over `adj`, out to `max` hops
function hopsFrom(adj: ReadonlyMap<string, string[]>, seeds: readonly string[], max: number): Map<string, number> {
  const out = new Map<string, number>(seeds.map((s) => [s, 0]));
  let frontier = [...seeds];
  for (let h = 1; h <= max && frontier.length; h++) {
    const next: string[] = [];
    for (const id of frontier) for (const m of adj.get(id) ?? []) if (!out.has(m)) { out.set(m, h); next.push(m); }
    frontier = next;
  }
  return out;
}

export function ForceGraphView({ nodes, links, dims, params, selected, highlight, highlightMix, nodeScale, resetNonce, ticketHops = 0, dragHops = 4, settleSeconds = Infinity, seedSpacing = 1, edgeOpacity = 0.85, halo = null, flyTo = null, flightStyle = DEFAULT_FLIGHT, fitNonce = 0, markers = NO_MARKERS, onMarkerPick, icons = NO_ICONS, iconColor = 0xcccccc, onIconPick, onNodeDoubleClick, anchor = null, controlSpeeds = UNIT_SPEEDS, onPick, onHover,
  maxFps = 240, maxPixelRatio = 2, slowFrameMs = Infinity, workerTimeoutS = 0, onGuard, guardResume = 0, freezeNonce = 0, onSettleClock }: ForceGraphViewProps) {
  const maxFpsRef = useRef(maxFps); maxFpsRef.current = maxFps;
  const pixelRatioRef = useRef(maxPixelRatio); pixelRatioRef.current = maxPixelRatio;
  const slowRef = useRef(slowFrameMs); slowRef.current = slowFrameMs;
  const onGuardRef = useRef(onGuard); onGuardRef.current = onGuard;
  const onSettleClockRef = useRef(onSettleClock); onSettleClockRef.current = onSettleClock;
  const guardedRef = useRef(false);                              // the slow-frame guard has paused the view
  const rendererRef = useRef<ViewerRenderer | null>(null);
  const resizeRef = useRef<() => void>(() => {});
  const anchorRef = useRef(anchor); anchorRef.current = anchor;
  const anchorDone = useRef(0);                                 // the last anchor nonce applied
  // nodes held where they are until the layout settles: the node an expand / fold acted on
  const heldRef = useRef(new Set<string>());
  const flyRef = useRef<Flight | null>(null);
  const pendingFlyRef = useRef<readonly string[] | null>(null);   // a flight to nodes not in the graph yet
  // start a flight to `ids`; false when none of them is in the graph
  const fly = (ids: readonly string[]): boolean => {
    const eng = engineRef.current, cam = cameraRef.current, ctr = controlsRef.current;
    if (!eng || !cam || !ctr) return false;
    const sub = groupPositions(eng.positions(), ids.map((id) => eng.indexOf(id)));
    if (!sub.length) return false;
    // a group lands far enough out to frame it (never closer than the fly-in distance)
    const land = sub.length > 3 && flightStyle.frameGroups !== false ? Math.max(flightStyle.landDistance, fitLayout(sub, cam.fov, cam.aspect, FIT_FILL, NODE_R * 4, NODE_R * scaleRef.current).dist) : flightStyle.landDistance;
    flyRef.current = startFlight(ids, ctr.target, cam.position, centreOf(sub, new THREE.Vector3()), { ...flightStyle, landDistance: land });
    applyClip(land);
    settleFitRef.current = false; cameraTouchedRef.current = true;
    invalidateRef.current();
    return true;
  };
  useEffect(() => {
    if (flyTo) pendingFlyRef.current = fly(flyTo.ids) ? null : flyTo.ids;
  }, [flyTo?.nonce]);  // eslint-disable-line react-hooks/exhaustive-deps
  // FIT: a new nonce eases the camera back onto the whole layout (the view's recenter button)
  useEffect(() => {
    if (!fitNonce) return;
    flyRef.current = null; cameraTouchedRef.current = false; settleFitRef.current = true;
    invalidateRef.current();
  }, [fitNonce]);  // eslint-disable-line react-hooks/exhaustive-deps
  const edgeOpacityRef = useRef(edgeOpacity); edgeOpacityRef.current = edgeOpacity;  const sizeRef = useRef<Float32Array>(new Float32Array(0));    // per engine index: the node's radius factor
  const overlaysRef = useRef<NodeOverlays | null>(null);         // halos, the hover ring, note markers, tree / fold icons
  const setHover = (i: number) => { if (overlaysRef.current) overlaysRef.current.hoverIdx = i; };
  const ticketHopsRef = useRef(ticketHops); ticketHopsRef.current = ticketHops;
  const dragHopsRef = useRef(dragHops); dragHopsRef.current = dragHops;
  const seedSpacingRef = useRef(seedSpacing); seedSpacingRef.current = seedSpacing;
  // neighbour lists from the links, for the drag ticket's and the drag reach's hops
  const adjacency = useMemo(() => {
    const adj = new Map<string, string[]>();
    for (const l of links) {
      if (l.source === l.target) continue;
      (adj.get(l.source) ?? adj.set(l.source, []).get(l.source)!).push(l.target);
      (adj.get(l.target) ?? adj.set(l.target, []).get(l.target)!).push(l.source);
    }
    return adj;
  }, [links]);
  const adjacencyRef = useRef(adjacency); adjacencyRef.current = adjacency;
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<TrackballControls | null>(null);
  const engineRef = useRef<ForceEngine | null>(null);
  const nodeMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const edgeRef = useRef<THREE.LineSegments | null>(null);
  const linkIdxRef = useRef<Int32Array>(new Int32Array(0));    // per drawn segment: [srcIndex, tgtIndex]
  const linkOfSegRef = useRef<number[]>([]);                    // per drawn segment: its index in `links` (for recolour)
  const invalidateRef = useRef<() => void>(() => {});
  const draggingRef = useRef(false);
  const fittedRef = useRef(false);                              // the camera has been fitted to the current layout
  const cameraTouchedRef = useRef(false);                       // the user moved the camera → stop auto-fitting
  const settleFitRef = useRef(false);                           // one re-frame pending for when the layout first comes to rest
  const scaleRef = useRef(nodeScale); scaleRef.current = nodeScale;
  const dimsRef = useRef(dims); dimsRef.current = dims;
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const onPickRef = useRef(onPick); onPickRef.current = onPick;
  const onMarkerPickRef = useRef(onMarkerPick); onMarkerPickRef.current = onMarkerPick;
  const onIconPickRef = useRef(onIconPick); onIconPickRef.current = onIconPick;
  const onNodeDoubleClickRef = useRef(onNodeDoubleClick); onNodeDoubleClickRef.current = onNodeDoubleClick;
  const speedsRef = useRef(controlSpeeds); speedsRef.current = controlSpeeds;
  const onHoverRef = useRef(onHover); onHoverRef.current = onHover;

  // write every node matrix + link endpoint from the engine's current positions.
  const writeGeometry = () => {
    const eng = engineRef.current, inst = nodeMeshRef.current;
    if (!eng || !inst) return;
    const pos = eng.positions(), r = NODE_R * scaleRef.current, size = sizeRef.current;
    for (let i = 0; i < inst.count; i++) {
      const ri = r * (size[i] || 1);
      _m.compose(_p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), _q, _s.set(ri, ri, ri));
      inst.setMatrixAt(i, _m);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.boundingSphere = null;
    updateOverlays();
    const seg = edgeRef.current, li = linkIdxRef.current;
    if (seg) {
      const attr = seg.geometry.getAttribute("position") as THREE.BufferAttribute;
      const a = attr.array as Float32Array;
      for (let k = 0; k < li.length / 2; k++) {
        const s = li[k * 2] * 3, t = li[k * 2 + 1] * 3;
        a[k * 6] = pos[s]; a[k * 6 + 1] = pos[s + 1]; a[k * 6 + 2] = pos[s + 2];
        a[k * 6 + 3] = pos[t]; a[k * 6 + 4] = pos[t + 1]; a[k * 6 + 5] = pos[t + 2];
      }
      attr.needsUpdate = true;
    }
  };

  // the overlays follow their nodes (and face / orient to the camera)
  const updateOverlays = () => {
    const eng = engineRef.current, cam = cameraRef.current, ov = overlaysRef.current;
    if (!eng || !cam || !ov) return;
    const r = NODE_R * scaleRef.current, size = sizeRef.current;
    ov.update(eng.positions(), (i) => r * (size[i] || 1), eng.ids().length, cam);
  };

  // the camera pose that frames the CURRENT layout (flight.fitLayout), looking down -z with +y up
  const fitTarget = (): { pos: THREE.Vector3; target: THREE.Vector3; dist: number } | null => {
    const eng = engineRef.current, cam = cameraRef.current;
    if (!eng || !cam) return null;
    const pos = eng.positions();
    if (!pos.length) return null;
    const { center, dist } = fitLayout(pos, cam.fov, cam.aspect, FIT_FILL, NODE_R * 4, NODE_R * scaleRef.current);
    return { pos: new THREE.Vector3(center.x, center.y, center.z + dist), target: center, dist };
  };
  const applyClip = (dist: number) => { if (cameraRef.current) setClip(cameraRef.current, dist); };
  // place the camera on the fit at once — only for brand-new data (nothing on screen yet to jump from).
  const fit = () => {
    const cam = cameraRef.current, ctr = controlsRef.current, f = fitTarget();
    if (!cam || !ctr || !f) return;
    placeAt(cam, ctr, f); fittedRef.current = true; invalidateRef.current();
  };
  // ease the camera one step toward the fit of the live layout (the smooth follow while it settles); true when there.
  const easeToFit = (k: number): boolean => {
    const cam = cameraRef.current, ctr = controlsRef.current, f = fitTarget();
    return !cam || !ctr || !f ? true : easeTowards(cam, ctr, f, k);
  };

  // ---- one-time setup: scene + camera (sync), then the async WebGPU renderer, controls, pointer, loop ----
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 5000);
    camera.position.set(0, 0, 300);
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(0.4, 0.7, 1);
    camera.add(key); scene.add(camera);
    sceneRef.current = scene; cameraRef.current = camera;
    overlaysRef.current = new NodeOverlays(scene);
    engineRef.current = createWorkerForceEngine(dimsRef.current, params);   // the physics runs in a Web Worker
    let disposed = false;
    let cleanup: (() => void) | null = null;
    void (async () => {
      const { renderer } = await createViewerRenderer({ antialias: true, alpha: true });
      if (disposed) { renderer.dispose(); return; }
      rendererRef.current = renderer;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatioRef.current));
      // the GPU device (or the WebGL context) was lost — a driver reset, the GPU process crashing: say so
      renderer.onDeviceLost = (info: { message?: string }) => onGuardRef.current?.({ kind: "gpu", message: info?.message || "the GPU device was lost" });
      renderer.setClearColor(new THREE.Color(0x000000), 0);
      mount.appendChild(renderer.domElement);
      renderer.domElement.style.display = "block";
      renderer.domElement.style.background = "transparent";   // the panel shows through the alpha clear
      const controls = new TrackballControls(camera, renderer.domElement);
      controls.rotateSpeed = 3 * speedsRef.current.rotate; controls.panSpeed = 0.3 * speedsRef.current.pan; controls.zoomSpeed = 1.2 * speedsRef.current.zoom;
      controls.staticMoving = true;
      controls.noRotate = dimsRef.current === 2;
      controlsRef.current = controls;

      let needsRender = true;
      const invalidate = () => { needsRender = true; };
      invalidateRef.current = invalidate;
      controls.addEventListener("change", invalidate);
      controls.addEventListener("start", () => { cameraTouchedRef.current = true; flyRef.current = null; });

      // ---- pointer: drag a node (or the whole selection) / click to pick / hover / click an overlay ----
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const plane = new THREE.Plane();
      const hitPoint = new THREE.Vector3(), grabOffset = new THREE.Vector3();
      let drag: { ids: string[]; start: Map<string, THREE.Vector3>; anchor: THREE.Vector3; grabbed: string; moved: boolean; x: number; y: number } | null = null;
      let emptyDown: { x: number; y: number } | null = null;   // a left press off every node (a clear, unless it moves)
      // ... that landed on a note marker or an icon (its node's id, and the icon's kind)
      let overlayDown: { id: string; icon: IconKind | null } | null = null;
      let lastHover: string | null = null;
      let hoverAt: PointerEvent | null = null;                   // the pointer position to hover-pick on the next frame
      let lastRight = { t: 0, x: 0, y: 0 };                      // the last right-button press (a double press resets the camera)
      const pick = (e: MouseEvent): string | null => {
        const inst = nodeMeshRef.current, eng = engineRef.current;
        if (!inst || !eng) return null;
        const rect = renderer.domElement.getBoundingClientRect();
        ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        const hit = raycaster.intersectObject(inst, false)[0];
        return hit && hit.instanceId != null ? eng.ids()[hit.instanceId] ?? null : null;
      };
      const positionOf = (id: string): THREE.Vector3 => {
        const eng = engineRef.current!, i = eng.indexOf(id), pos = eng.positions();
        return new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      };
      // capture-phase so a grab on a node never reaches TrackballControls (which would rotate instead).
      const onDown = (e: PointerEvent) => {
        hoverAt = null; setHovered(null);
        if (e.button === 2) {
          // a right-button DOUBLE press eases the camera back onto the whole layout (a flight had moved its pivot). The second
          // press stops here: reaching TrackballControls it would start a pan, whose "start" marks the camera touched and
          // cancels the fit on the next frame
          const now = performance.now();
          if (now - lastRight.t < 350 && Math.abs(e.clientX - lastRight.x) + Math.abs(e.clientY - lastRight.y) < 6) {
            e.stopImmediatePropagation(); e.preventDefault();
            flyRef.current = null; cameraTouchedRef.current = false; settleFitRef.current = true; invalidate();
            lastRight = { t: 0, x: 0, y: 0 };
          } else lastRight = { t: now, x: e.clientX, y: e.clientY };
          return;
        }
        if (e.button !== 0) return;
        const id = pick(e);
        if (!id) {   // the camera's drag, a click that clears — or a click on a note marker / an icon
          const ov = overlaysRef.current, ids = engineRef.current?.ids() ?? [];
          const icon = ov?.pickIcon(raycaster) ?? null, mk = icon ? null : ov?.pickMarker(raycaster) ?? null;
          overlayDown = icon ? { id: ids[icon.i], icon: icon.kind } : mk != null ? { id: ids[mk], icon: null } : null;
          emptyDown = { x: e.clientX, y: e.clientY }; return;
        }
        e.stopImmediatePropagation(); e.preventDefault();
        const eng = engineRef.current!;
        const sel = selectedRef.current;
        const ids = sel.has(id) ? [...sel].filter((s) => eng.indexOf(s) >= 0) : [id];
        const start = new Map(ids.map((s) => [s, positionOf(s)] as const));
        const anchor = positionOf(id);
        plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), anchor);
        if (raycaster.ray.intersectPlane(plane, hitPoint)) grabOffset.subVectors(anchor, hitPoint); else grabOffset.set(0, 0, 0);
        drag = { ids, start, anchor, grabbed: id, moved: false, x: e.clientX, y: e.clientY };
        draggingRef.current = true;
        renderer.domElement.setPointerCapture(e.pointerId);
      };
      // HOVER: picked at most once per frame (the loop runs the latest pointer position), and not at all while a button
      // is held (rotating / panning the camera) — the hovered node and its readout clear for the duration
      const setHovered = (id: string | null) => {
        if (id === lastHover) return;
        lastHover = id; onHoverRef.current?.(id); renderer.domElement.style.cursor = id ? "grab" : "default";
        setHover(id ? engineRef.current?.indexOf(id) ?? -1 : -1); updateOverlays(); invalidate();
      };
      const onMove = (e: PointerEvent) => {
        if (!drag) {
          if (e.buttons) { hoverAt = null; setHovered(null); return; }
          hoverAt = e; invalidate();
          return;
        }
        if (!drag.moved && Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < 3) return;
        if (!drag.moved) {
          drag.moved = true; settleFitRef.current = false;
          const eng = engineRef.current!;
          // the dragged nodes + their n-hop neighbourhood may cross the wall; only the drag reach moves (one hop more held
          // still around it)
          eng.setTicket(new Set(hopsFrom(adjacencyRef.current, drag.ids, ticketHopsRef.current).keys()));
          eng.setLocal(hopsFrom(adjacencyRef.current, drag.ids, dragHopsRef.current + 1), dragHopsRef.current);
          eng.hold(true); renderer.domElement.style.cursor = "grabbing";
        }
        const rect = renderer.domElement.getBoundingClientRect();
        ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        if (!raycaster.ray.intersectPlane(plane, hitPoint)) return;
        const delta = hitPoint.add(grabOffset).sub(drag.anchor);
        const eng = engineRef.current!;
        for (const s of drag.ids) { const p0 = drag.start.get(s)!; eng.pin(s, [p0.x + delta.x, p0.y + delta.y, p0.z + delta.z]); }
        invalidate();
      };
      const onUp = (e: PointerEvent) => {
        if (!drag) return;
        const d = drag; drag = null;
        draggingRef.current = false;
        renderer.domElement.releasePointerCapture?.(e.pointerId);
        renderer.domElement.style.cursor = "grab";
        if (d.moved) {
          // settle each ticket holder on the side of the wall it ended up; the dropped nodes stay pinned where they were
          // dropped (the user's arrangement) until ↺ refresh graph
          const eng = engineRef.current;
          eng?.setTicket(null);
          for (const id of d.ids) heldRef.current.delete(id);   // (no longer released when the layout settles)
          eng?.setLocal(null, 0);
          eng?.hold(false);
        }
        else onPickRef.current?.(d.grabbed, { shift: e.shiftKey, toggle: e.ctrlKey || e.metaKey, alt: e.altKey });
      };
      // a plain click off every node (pressed and released without moving — not a rotate / pan): an overlay's action,
      // else it clears
      const onClickEmpty = (e: MouseEvent) => {
        const d = emptyDown, ov = overlayDown; emptyDown = null; overlayDown = null;
        if (!d || Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) >= 3 || pick(e)) return;
        if (ov?.icon) { onIconPickRef.current?.(ov.id, ov.icon); return; }
        if (ov) { onMarkerPickRef.current?.(ov.id); return; }
        onPickRef.current?.(null, { shift: false, toggle: false, alt: e.altKey });
      };
      const onDoubleClick = (e: MouseEvent) => { const id = pick(e); if (id) onNodeDoubleClickRef.current?.(id); };
      const onLeave = () => { hoverAt = null; setHovered(null); };
      renderer.domElement.addEventListener("pointerdown", onDown, { capture: true });
      renderer.domElement.addEventListener("pointermove", onMove);
      renderer.domElement.addEventListener("pointerup", onUp);
      renderer.domElement.addEventListener("click", onClickEmpty);
      renderer.domElement.addEventListener("dblclick", onDoubleClick);
      renderer.domElement.addEventListener("pointerleave", onLeave);

      const resize = () => {
        const w = mount.clientWidth || 1, h = mount.clientHeight || 1;
        renderer.setSize(w, h, false);
        renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
        camera.aspect = w / h; camera.updateProjectionMatrix();
        controls.handleResize();
        // draw the new-size frame NOW (the observer fires before paint) — the next animation frame was one frame late.
        if (mount.clientWidth && mount.clientHeight) { needsRender = false; renderer.render(scene, camera); }
        else invalidate();
      };
      resize();
      resizeRef.current = resize;
      const ro = new ResizeObserver(resize); ro.observe(mount);

      // RENDER ON DEMAND: step the physics + draw while the layout moves or a drag holds it warm; otherwise draw only
      // on a camera change / data change; an idle, settled view issues no GPU work.
      let raf = 0;
      // the frame cap, the slow-frame guard (the mean interval between frames drawn back to back, over 3 s windows) and
      // the settle clock shown beside the frame rate
      let lastFrameAt = 0, drewLast = false, slowFrom = 0, slowSum = 0, slowN = 0, clock: number | null | undefined;
      const loop = () => {
        if (mount.clientWidth && mount.clientHeight) {
          const eng = engineRef.current;
          if (hoverAt) { const e = hoverAt; hoverAt = null; setHovered(pick(e)); }
          if (eng && (draggingRef.current || !eng.settled())) {
            eng.step();
            writeGeometry();
            needsRender = true;
          }
          // held nodes (the node an expand / fold acted on) go back into the physics once the layout has settled
          if (eng && heldRef.current.size && !draggingRef.current && eng.settled()) { for (const id of heldRef.current) eng.unpin(id); heldRef.current.clear(); }
          // a pending re-frame (new data / reset / 2D↔3D) FOLLOWS the layout smoothly while it settles and arrives as
          // it comes to rest — no snap; the user moving the camera or dragging a node cancels it.
          if (settleFitRef.current) {
            if (cameraTouchedRef.current || draggingRef.current) settleFitRef.current = false;
            else {
              const arrived = easeToFit(0.12);
              needsRender = true;
              if (arrived && eng?.settled()) settleFitRef.current = false;
            }
          }
          // a camera flight to a node (flight.ts)
          const fl = flyRef.current;
          if (fl && eng) {
            const sub = groupPositions(eng.positions(), fl.ids.map((id) => eng.indexOf(id)));
            if (!sub.length) flyRef.current = null;
            else {
              if (!stepFlight(fl, performance.now(), centreOf(sub, _p), controls.target, camera.position)) flyRef.current = null;
              needsRender = true;
            }
          }
          controls.update();
          const now = performance.now();
          if (needsRender && now - lastFrameAt >= 1000 / maxFpsRef.current - 0.5) {
            if (drewLast) {
              if (!slowN) slowFrom = now;
              slowSum += now - lastFrameAt; slowN++;
              if (now - slowFrom > 3000) {
                const mean = slowSum / slowN;
                if (!guardedRef.current && mean > slowRef.current) {
                  guardedRef.current = true; eng?.freeze();
                  if (edgeRef.current) edgeRef.current.visible = false;
                  onGuardRef.current?.({ kind: "slow", message: `frames took ${Math.round(mean)} ms on average for 3 s` });
                }
                slowSum = 0; slowN = 0;
              }
            } else { slowSum = 0; slowN = 0; }
            lastFrameAt = now; drewLast = true;
            needsRender = false;
            updateOverlays();   // markers and icons sit in the camera's frame: follow a camera move
            renderer.render(scene, camera);
          } else if (!needsRender) drewLast = false;
          const left = eng?.settleRemaining() ?? null;
          const secs = left === null || left === Infinity ? left : Math.ceil(left / 1000);
          if (secs !== clock) { clock = secs; onSettleClockRef.current?.(secs); }
        }
        raf = requestAnimationFrame(loop);
      };
      loop();
      if (!fittedRef.current) fit();

      cleanup = () => {
        cancelAnimationFrame(raf); ro.disconnect();
        renderer.domElement.removeEventListener("pointerdown", onDown, { capture: true });
        renderer.domElement.removeEventListener("pointermove", onMove);
        renderer.domElement.removeEventListener("pointerup", onUp);
        renderer.domElement.removeEventListener("click", onClickEmpty);
        renderer.domElement.removeEventListener("dblclick", onDoubleClick);
        renderer.domElement.removeEventListener("pointerleave", onLeave);
        invalidateRef.current = () => {};
        controls.dispose();
        rendererDispose(renderer, mount);
      };
    })();
    return () => {
      disposed = true; cleanup?.();
      const inst = nodeMeshRef.current; if (inst) { releaseObject(inst); (inst.material as THREE.Material).dispose(); }
      const seg = edgeRef.current; if (seg) { seg.geometry.dispose(); (seg.material as THREE.Material).dispose(); }
      overlaysRef.current?.dispose(); overlaysRef.current = null;
      nodeMeshRef.current = null; edgeRef.current = null;
      engineRef.current?.dispose(); engineRef.current = null;
      sceneRef.current = null; cameraRef.current = null; controlsRef.current = null;
    };
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  // the graph's TOPOLOGY (ids + links) — the physics and buffers rebuild only when this changes; a colour change on the
  // same graph recolours in place and never re-runs the layout.
  const topo = useMemo(() => `${nodes.map((n) => n.id).join("|")}#${links.map((l) => `${l.source}>${l.target}`).join("|")}`, [nodes, links]);

  // ---- data: (re)build the node instances + link buffer and hand the graph to the physics ----
  useEffect(() => {
    const scene = sceneRef.current, eng = engineRef.current;
    if (!scene || !eng) return;
    // an UPDATE of a live graph (some nodes persist — nodes shown or folded, graphify rewriting graph.json) keeps the
    // layout: persisting nodes keep their positions and pins, the sim reheats gently, and the camera only follows if the
    // user has not moved it. A fresh graph gets the full warm start + fit.
    const update = !!nodeMeshRef.current && nodes.some((n) => eng.indexOf(n.id) >= 0);
    // a node new to the view starts beside its `near` node (a little apart, so the physics can separate them)
    const before = eng.positions().slice(), spread = params.linkDistance * 0.3;
    const seedNear = (near: string | undefined): [number, number, number] | undefined => {
      const j = near ? eng.indexOf(near) : -1; if (j < 0) return undefined;
      const r = () => (Math.random() - 0.5) * spread;
      return [before[j * 3] + r(), before[j * 3 + 1] + r(), dims === 3 ? before[j * 3 + 2] + r() : 0];
    };
    // the node an expand / fold acted on keeps its place
    const a = anchorRef.current, ai = a && a.nonce !== anchorDone.current ? eng.indexOf(a.id) : -1;
    const held = ai >= 0 ? [before[ai * 3], before[ai * 3 + 1], before[ai * 3 + 2]] : null;
    if (a) anchorDone.current = a.nonce;
    // a FRESH graph starts spaced by community (seeding.ts), not piled at the origin
    const fresh = update ? null : groupSeeds(nodes, dims, params.linkDistance, seedSpacingRef.current);
    eng.setGraph(nodes.map((n) => ({ id: n.id, group: n.group ?? null, seed: fresh ? fresh.get(n.id) : eng.indexOf(n.id) < 0 ? seedNear(n.near) : undefined })),
      links.map((l) => ({ source: l.source, target: l.target })));
    const anchored = !!held && !!a && eng.indexOf(a.id) >= 0;
    if (anchored) { eng.pin(a!.id, held!); heldRef.current.add(a!.id); }
    // node instances — reuse the mesh while its capacity holds
    let inst = nodeMeshRef.current;
    if (!inst || inst.instanceMatrix.count < nodes.length) {
      if (inst) { scene.remove(inst); releaseObject(inst); (inst.material as THREE.Material).dispose(); }
      const cap = Math.max(16, Math.ceil(nodes.length * 1.25));
      inst = new THREE.InstancedMesh(SPHERE, new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 30, specular: 0x222222 }), cap);
      inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      inst.frustumCulled = false;
      scene.add(inst); nodeMeshRef.current = inst;
    }
    inst.count = nodes.length;
    // links — one LineSegments, per-vertex colour; rebuilt when the link set changes
    const seg = edgeRef.current;
    if (seg) { scene.remove(seg); seg.geometry.dispose(); (seg.material as THREE.Material).dispose(); edgeRef.current = null; }
    const li: number[] = [], linkOf: number[] = [];
    links.forEach((l, k) => {
      const s = eng.indexOf(l.source), t = eng.indexOf(l.target);
      if (s < 0 || t < 0 || s === t) return;
      li.push(s, t); linkOf.push(k);
    });
    linkIdxRef.current = Int32Array.from(li);
    linkOfSegRef.current = linkOf;
    if (li.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((li.length / 2) * 6), 3));
      g.setAttribute("color", new THREE.BufferAttribute(new Float32Array((li.length / 2) * 6), 3));
      const line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: edgeOpacityRef.current, depthWrite: false }));
      line.frustumCulled = false; line.visible = edgeOpacityRef.current > 0 && !guardedRef.current;
      scene.add(line); edgeRef.current = line;
    }
    if (update) eng.reheat(0.3);                                   // a live update: settle the change in place
    else for (let i = 0; i < 60 && !eng.settled(); i++) eng.step();   // warm start so the first frame is not a hairball
    writeGeometry();
    // a change about one node (held) leaves the camera where the user has it; any other update follows the layout
    if (update) settleFitRef.current = !anchored && !cameraTouchedRef.current;
    else { fittedRef.current = false; cameraTouchedRef.current = false; settleFitRef.current = true; fit(); }
    // a flight asked for before its nodes were shown (a pick that revealed them) starts now
    if (pendingFlyRef.current && fly(pendingFlyRef.current)) pendingFlyRef.current = null;
    invalidateRef.current();
  }, [topo]);  // eslint-disable-line react-hooks/exhaustive-deps

  // ---- colours in place: node base colour (selected nodes blended toward the highlight) + link colours ----
  useEffect(() => {
    const inst = nodeMeshRef.current, eng = engineRef.current;
    if (!inst || !eng) return;
    _h.setHex(highlight);
    for (const n of nodes) {
      const i = eng.indexOf(n.id); if (i < 0) continue;
      _c.setHex(n.color);
      if (selected.has(n.id)) _c.lerp(_h, Math.max(0, Math.min(1, highlightMix)));
      inst.setColorAt(i, _c);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    const seg = edgeRef.current;
    if (seg) {
      const attr = seg.geometry.getAttribute("color") as THREE.BufferAttribute, a = attr.array as Float32Array;
      linkOfSegRef.current.forEach((k, j) => {
        _c.setHex(links[k]?.color ?? 0x888888);
        a[j * 6] = a[j * 6 + 3] = _c.r; a[j * 6 + 1] = a[j * 6 + 4] = _c.g; a[j * 6 + 2] = a[j * 6 + 5] = _c.b;
      });
      attr.needsUpdate = true;
    }
    invalidateRef.current();
  }, [topo, nodes, links, selected, highlight, highlightMix]);

  // ---- per-node radius factors (e.g. size by links), by engine index; applied in place, no layout re-run ----
  useEffect(() => {
    const eng = engineRef.current; if (!eng) return;
    const size = new Float32Array(eng.ids().length).fill(1);
    for (const n of nodes) { const i = eng.indexOf(n.id); if (i >= 0 && n.size != null) size[i] = n.size; }
    sizeRef.current = size;
    setHover(-1);
    writeGeometry(); invalidateRef.current();
  }, [topo, nodes]);  // eslint-disable-line react-hooks/exhaustive-deps

  // ---- link opacity (0 hides the links) ----
  useEffect(() => {
    const seg = edgeRef.current; if (!seg) return;
    (seg.material as THREE.LineBasicMaterial).opacity = edgeOpacity;
    seg.visible = edgeOpacity > 0 && !guardedRef.current;
    invalidateRef.current();
  }, [topo, edgeOpacity]);

  // ---- failsafes: render resolution, the layout's watchdog, resuming after the slow-frame guard, a pause from outside ----
  useEffect(() => {
    rendererRef.current?.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio)); resizeRef.current();
  }, [maxPixelRatio]);
  useEffect(() => {
    engineRef.current?.watchdog(workerTimeoutS * 1000, (message) => onGuardRef.current?.({ kind: "worker", message }));
  }, [workerTimeoutS]);
  useEffect(() => {
    if (!guardResume) return;
    guardedRef.current = false;
    if (edgeRef.current) edgeRef.current.visible = edgeOpacityRef.current > 0;
    invalidateRef.current();
  }, [guardResume]);
  useEffect(() => { if (freezeNonce) { engineRef.current?.freeze(); invalidateRef.current(); } }, [freezeNonce]);

  // ---- selection halos + the hover ring (overlays.ts): rebuilt on a selection / style change ----
  useEffect(() => {
    const eng = engineRef.current, ov = overlaysRef.current; if (!eng || !ov) return;
    ov.haloScale = halo?.scale ?? 1.5;
    ov.setHalo([...selected].map((id) => eng.indexOf(id)).filter((i) => i >= 0), highlight, halo?.opacity ?? 0);
    updateOverlays(); invalidateRef.current();
  }, [topo, selected, highlight, halo?.opacity, halo?.scale]);  // eslint-disable-line react-hooks/exhaustive-deps

  // ---- note markers (a diamond above each noted node) and tree / fold icons (below a node) — overlays.ts ----
  useEffect(() => {
    const eng = engineRef.current, ov = overlaysRef.current; if (!eng || !ov) return;
    ov.setMarkers(markers.map((m) => ({ i: eng.indexOf(m.id), color: m.color })).filter((m) => m.i >= 0));
    updateOverlays(); invalidateRef.current();
  }, [topo, markers]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const eng = engineRef.current, ov = overlaysRef.current; if (!eng || !ov) return;
    ov.setIcons(icons.map((x) => ({ i: eng.indexOf(x.id), kind: x.kind })).filter((x) => x.i >= 0), iconColor);
    updateOverlays(); invalidateRef.current();
  }, [topo, icons, iconColor]);  // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 2D ↔ 3D: same simulation, one more axis; 2D turns rotation off and faces the z = 0 plane ----
  useEffect(() => {
    const eng = engineRef.current, ctr = controlsRef.current;
    if (!eng) return;
    eng.setDimensions(dims);
    if (ctr) ctr.noRotate = dims === 2;
    cameraTouchedRef.current = false; settleFitRef.current = true;   // the loop eases the camera onto the new layout
    invalidateRef.current();
  }, [dims]);  // eslint-disable-line react-hooks/exhaustive-deps

  // ---- camera control speeds (× the defaults: rotate 3, pan 0.3, zoom 1.2) ----
  useEffect(() => {
    const c = controlsRef.current; if (!c) return;
    c.rotateSpeed = 3 * controlSpeeds.rotate; c.panSpeed = 0.3 * controlSpeeds.pan; c.zoomSpeed = 1.2 * controlSpeeds.zoom;
  }, [controlSpeeds.rotate, controlSpeeds.pan, controlSpeeds.zoom]);

  // ---- live feel parameters (Settings → Layout) ----
  useEffect(() => { engineRef.current?.setParams(params); invalidateRef.current(); }, [params]);
  // ---- the settle limit (Settings → Large graphs) ----
  useEffect(() => { engineRef.current?.settleWithin(settleSeconds * 1000); }, [settleSeconds]);

  // ---- node size ----
  useEffect(() => { writeGeometry(); invalidateRef.current(); }, [nodeScale]);  // eslint-disable-line react-hooks/exhaustive-deps

  // ---- refresh graph (reset its layout): unpin every node, start again spaced by community, re-run the layout ----
  useEffect(() => {
    if (!resetNonce) return;
    const eng = engineRef.current; if (!eng) return;
    eng.unpinAll(); eng.resetSides();
    eng.placeAll(groupSeeds(nodes, dims, params.linkDistance, seedSpacing));
    eng.reheat(1);
    cameraTouchedRef.current = false; settleFitRef.current = true;
    invalidateRef.current();
  }, [resetNonce]);  // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={mountRef} style={shell} />;
}

function rendererDispose(renderer: ViewerRenderer, mount: HTMLElement): void {
  renderer.dispose();
  if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
}

const shell: CSSProperties = { position: "absolute", inset: 0, overflow: "hidden", touchAction: "none" };
