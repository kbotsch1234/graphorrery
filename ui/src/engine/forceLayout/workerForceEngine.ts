// forceLayout/workerForceEngine — the ForceEngine the views use: the same interface as createD3ForceEngine, with the
// physics in a Web Worker (layout.worker) so a large graph's layout never holds up the page's frames. The view's frame
// loop still drives it: step() asks the worker for ticks (one request in flight; calls made before it is sent add up, so
// the view's 60-step warm start is one request for 60) and returns at once.
// SMOOTH MOTION: on a large graph the worker answers only a few times a second (one tick of physics takes that long), so
// positions() BLENDS from where the nodes were drawn toward the latest answer over the time the last answer took to
// arrive — continuous motion at the page's frame rate, one answer behind the physics. The layout counts as settled only
// once the worker has settled AND the blend has arrived. The first answer after a new graph, a 2D ↔ 3D switch or a placed
// position is shown directly, not blended. The SETTLE LIMIT is kept here (page time): past it, step() freezes the
// layout where it is drawn.
// Kept on this side so the view sees them immediately: the node order (ids / indexOf), pins (a dragged node follows the
// pointer and is never blended; pins are re-applied over every answer) and placed positions. An answer that predates a
// position set here since is dropped. A worker error is logged and stops the layout.
import type { ForceDims, ForceEngine, ForceLinkIn, ForceNodeIn, ForceParams } from "./types";
import { DEFAULT_FORCE_PARAMS } from "./types";

const ALPHA_MIN = 0.001;   // d3-force's default alphaMin: below it the layout counts as settled
const MAX_BATCH = 60;
const BLEND_MS = { min: 16, max: 300 };   // the blend lasts as long as the last answer took to arrive, within these

export function createWorkerForceEngine(dims: ForceDims = 2, params: ForceParams = DEFAULT_FORCE_PARAMS): ForceEngine {
  const worker = new Worker(new URL("./layout.worker.ts", import.meta.url), { type: "module" });
  let seq = 0, posSeq = 0;                 // the last command sent; the last command that set positions here
  let ids: string[] = [], index = new Map<string, number>();
  // to = the worker's latest answer (plus positions set here); from = where the current blend started; out = drawn
  let to: Float32Array = new Float32Array(0), from: Float32Array = new Float32Array(0), out: Float32Array = new Float32Array(0);
  let t0 = 0, dur = 0, lastArrival = 0, outAt = -1, snapNext = true;
  let workerSettled = true, inFlight = false, want = 0, queued = false, dead = false;
  const pinned = new Map<string, readonly number[]>();
  // the settle limit: when the layout was last set moving, whether a drag holds it warm, and the limit (0 = none)
  let heatedAt = 0, warm = false, limitMs = 0;
  const heated = () => { heatedAt = performance.now(); };
  // the failsafe: when the in-flight request was sent, how long it may take, and who is told when the layout stops
  let sentAt = 0, watchMs = 0, onFailure: ((message: string) => void) | null = null;
  const fail = (message: string) => { if (dead) return; dead = true; worker.terminate(); console.error(`force layout: ${message}`); onFailure?.(message); };

  // the frame's timestamp: every call within one animation frame sees the same time, so the blend is computed once
  const now = () => (document.timeline.currentTime as number | null) ?? performance.now();
  const blendF = () => (dur > 0 ? Math.min(1, (now() - t0) / dur) : 1);
  const send = (m: Record<string, unknown>) => { if (!dead) worker.postMessage({ ...m, seq: ++seq }); return seq; };
  const write = (i: number, xyz: readonly number[]) => {
    for (const b of [to, from, out]) { b[i * 3] = xyz[0]; b[i * 3 + 1] = xyz[1]; b[i * 3 + 2] = xyz[2] ?? 0; }
  };
  const applyPins = () => { for (const [id, xyz] of pinned) { const i = index.get(id); if (i != null) write(i, xyz); } };

  worker.onmessage = (e: MessageEvent<{ t: "pos"; buf: Float32Array; settled: boolean; seq: number } | { t: "error"; message: string }>) => {
    const m = e.data;
    if (m.t === "error") { fail(`the layout worker failed: ${m.message}`); return; }
    inFlight = false;
    if (m.seq < posSeq || m.buf.length !== ids.length * 3) return;   // predates a position set here since: drop it
    const t = now();
    if (snapNext) { to = m.buf; from = m.buf.slice(); out = m.buf.slice(); dur = 0; snapNext = false; }
    else {
      from = positions().slice();   // blend on from exactly where the nodes are drawn now
      to = m.buf;
      dur = Math.max(BLEND_MS.min, Math.min(BLEND_MS.max, t - lastArrival));
      t0 = t;
    }
    lastArrival = t; outAt = -1;
    applyPins();
    workerSettled = m.settled;
  };
  worker.onerror = (e) => { fail(`the layout worker failed: ${e.message}`); };
  send({ t: "init", dims, params });

  const flush = () => {
    queued = false;
    if (!want || inFlight || dead) { want = 0; return; }
    send({ t: "tick", n: Math.min(want, MAX_BATCH) });
    want = 0; inFlight = true; sentAt = performance.now();
  };
  // the drawn positions: the blend at this frame's time, pins on top (recomputed once per frame while blending)
  const positions = (): Float32Array => {
    const t = now();
    if (t === outAt) return out;
    outAt = t;
    const f = blendF();
    if (f >= 1) { if (out !== to) out.set(to); }
    else for (let i = 0; i < out.length; i++) out[i] = from[i] + (to[i] - from[i]) * f;
    for (const [id, xyz] of pinned) { const i = index.get(id); if (i != null) { out[i * 3] = xyz[0]; out[i * 3 + 1] = xyz[1]; out[i * 3 + 2] = xyz[2] ?? 0; } }
    return out;
  };
  const resetPositions = () => { posSeq = seq; snapNext = true; inFlight = false; workerSettled = false; };

  const engine: ForceEngine = {
    setGraph(nodes: ForceNodeIn[], links: ForceLinkIn[]) {
      const prev = positions(), prevIndex = index;
      ids = nodes.map((n) => n.id);
      index = new Map(ids.map((id, i) => [id, i] as const));
      to = new Float32Array(ids.length * 3);   // surviving nodes keep their place until the worker answers; a new one starts at its seed
      ids.forEach((id, i) => {
        const j = prevIndex.get(id), s = nodes[i].seed;
        if (j != null) { to[i * 3] = prev[j * 3]; to[i * 3 + 1] = prev[j * 3 + 1]; to[i * 3 + 2] = prev[j * 3 + 2]; }
        else if (s) { to[i * 3] = s[0]; to[i * 3 + 1] = s[1]; to[i * 3 + 2] = s[2]; }
      });
      from = to.slice(); out = to.slice(); dur = 0; outAt = -1;
      for (const id of [...pinned.keys()]) if (!index.has(id)) pinned.delete(id);
      send({ t: "setGraph", nodes, links }); resetPositions(); heated();
    },
    setLinks(links: ForceLinkIn[]) { send({ t: "setLinks", links }); workerSettled = false; heated(); },
    setDimensions(next: ForceDims) { send({ t: "dims", dims: next }); resetPositions(); heated(); },
    setParams(next: ForceParams) { send({ t: "params", params: next }); workerSettled = false; heated(); },
    step() {
      if (inFlight && watchMs > 0 && performance.now() - sentAt > watchMs)
        fail(`the layout worker did not answer for ${Math.round(watchMs / 1000)} s and was stopped`);
      // past the settle limit: stop here, where the layout is (the rest of its cooling would not show)
      if (!workerSettled && !warm && limitMs > 0 && performance.now() - heatedAt > limitMs) engine.freeze();
      if (!workerSettled && !inFlight && !dead) { want++; if (!queued) { queued = true; queueMicrotask(flush); } }
      return engine.settled();
    },
    settled() { return workerSettled && blendF() >= 1; },
    positions,
    indexOf(id: string) { return index.get(id) ?? -1; },
    ids() { return ids; },
    pin(id: string, xyz: readonly number[]) {
      const i = index.get(id); if (i == null) return;
      pinned.set(id, [...xyz]); write(i, xyz); outAt = -1;
      send({ t: "pin", id, xyz: [...xyz] });
    },
    place(id: string, xyz: readonly number[]) {
      const i = index.get(id); if (i == null) return;
      write(i, xyz); outAt = -1;
      posSeq = send({ t: "place", id, xyz: [...xyz] });
    },
    placeAll(xyz: ReadonlyMap<string, readonly number[]>) {
      const items: [string, number[]][] = [];
      for (const [id, p] of xyz) { const i = index.get(id); if (i == null) continue; write(i, p); items.push([id, [...p]]); }
      outAt = -1; posSeq = send({ t: "placeAll", items });
    },
    freeze() { send({ t: "freeze" }); workerSettled = true; from = to.slice(); dur = 0; outAt = -1; },
    isPinned(id: string) { return pinned.has(id); },
    unpinAll() { pinned.clear(); send({ t: "unpinAll" }); },
    hold(on: boolean) { send({ t: "hold", warm: on }); warm = on; if (on) workerSettled = false; else heated(); },
    unpin(id: string) { pinned.delete(id); send({ t: "unpin", id }); },
    setTicket(set: ReadonlySet<string> | null) { send({ t: "ticket", ids: set ? [...set] : null }); },
    setLocal(hops: ReadonlyMap<string, number> | null, reach: number) { send({ t: "local", hops: hops ? [...hops] : null, reach }); },
    resetSides() { send({ t: "resetSides" }); },
    reheat(alpha = 1) { send({ t: "reheat", alpha }); workerSettled = alpha < ALPHA_MIN; heated(); },
    settleWithin(ms: number) { limitMs = Math.max(0, ms); },
    settleRemaining() {
      if (dead || engine.settled()) return null;
      if (!(limitMs > 0) || limitMs === Infinity) return Infinity;
      return warm ? limitMs : Math.max(0, limitMs - (performance.now() - heatedAt));
    },
    watchdog(ms: number, cb: (message: string) => void) { watchMs = Math.max(0, ms); onFailure = cb; },
    dispose() { dead = true; worker.terminate(); },
  };
  return engine;
}
