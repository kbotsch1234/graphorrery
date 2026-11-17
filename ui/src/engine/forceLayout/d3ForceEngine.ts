// ported from ui/src/ds/forceLayout/d3ForceEngine.ts (ProteinGraph viewer); GraphOrrery's own copy from here on.
// forceLayout/d3ForceEngine — the d3-force-3d adapter behind ForceEngine. The library's internal timer is stopped at
// creation; the owning view calls step() from its own render loop, so the simulation never runs on its own clock.
// Beyond links + repulsion + centring: per-node GRAVITY (forceX/Y/Z toward the origin) so disconnected pieces stay near
// the core and do not drift outward on each reset; a repulsion RANGE; and GROUPS (a node's `group`, e.g. its graphify
// community): links between groups are scaled by groupLinkScale and each node is pulled toward its group's centre by
// groupCohesion, so groups lay out as separate clusters instead of one hairball; an adaptive spherical WALL sized
// from the largest connected piece, which disconnected pieces stop against instead of drifting away; and a LOCAL mode
// for a drag, which simulates only the dragged neighbourhood.

import { forceSimulation, forceLink, forceCenter, forceCollide, forceX, forceY, forceZ } from "d3-force-3d";
import type { SimNode, Simulation, LinkForce, Force } from "d3-force-3d";
import type { ForceEngine, ForceDims, ForceLinkIn, ForceNodeIn, ForceParams } from "./types";
import { DEFAULT_FORCE_PARAMS } from "./types";
import { forceManyBody } from "./manyBody";   // the library's charge force, ported with two exact speed-ups

interface Node extends SimNode { id: string; group: string | number | null; outside: boolean }
interface Link { source: string | Node; target: string | Node }

export function createD3ForceEngine(dims: ForceDims = 2, params: ForceParams = DEFAULT_FORCE_PARAMS): ForceEngine {
  let nodes: Node[] = [];
  let index = new Map<string, number>();
  let linksIn: ForceLinkIn[] = [];
  let p = params;
  let d: ForceDims = dims;
  let buf = new Float32Array(0);
  let degree = new Map<string, number>();

  const sim: Simulation<Node> = forceSimulation<Node>([], d).stop();
  const charge = forceManyBody();
  sim.force("charge", charge as unknown as Force<Node>);
  const center = forceCenter<Node>(0, 0, 0);
  sim.force("center", center);

  const groupOf = (n: string | Node): string | number | null => (typeof n === "string" ? nodes[index.get(n) ?? -1]?.group ?? null : n.group);
  const linkForce = (links: readonly ForceLinkIn[] = linksIn): LinkForce<Node, Link> =>
    forceLink<Node, Link>(links.map((l) => ({ source: l.source, target: l.target })))
      .id((n) => n.id)
      .distance(p.linkDistance)
      .strength((l) => {
        const a = typeof l.source === "string" ? l.source : l.source.id, b = typeof l.target === "string" ? l.target : l.target.id;
        const ga = groupOf(l.source), gb = groupOf(l.target);
        const between = ga != null && gb != null && ga !== gb ? p.groupLinkScale : 1;
        return between * p.linkStrength / Math.max(1, Math.min(degree.get(a) ?? 1, degree.get(b) ?? 1));   // d3's degree-normalised default, scaled
      });

  // pull each grouped node toward its group's current centre, scaled by alpha (fades as the layout cools)
  const cohesion: Force<Node> = (alpha: number) => {
    if (p.groupCohesion <= 0) return;
    const acc = new Map<string | number, { x: number; y: number; z: number; k: number }>();
    for (const n of nodes) {
      if (n.group == null) continue;
      const a = acc.get(n.group) ?? { x: 0, y: 0, z: 0, k: 0 };
      a.x += n.x ?? 0; a.y += n.y ?? 0; a.z += n.z ?? 0; a.k++;
      acc.set(n.group, a);
    }
    const s = p.groupCohesion * alpha;
    for (const n of nodes) {
      if (n.group == null) continue;
      const a = acc.get(n.group)!;
      if (a.k < 2) continue;
      n.vx = (n.vx ?? 0) + (a.x / a.k - (n.x ?? 0)) * s;
      n.vy = (n.vy ?? 0) + (a.y / a.k - (n.y ?? 0)) * s;
      if (d === 3) n.vz = (n.vz ?? 0) + (a.z / a.k - (n.z ?? 0)) * s;
    }
  };
  sim.force("cohesion", cohesion);

  // the largest connected piece (by links), recomputed with the links; the wall is sized from it
  let core: Node[] = [];
  const findCore = () => {
    const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
    for (const l of linksIn) { adj.get(l.source)?.push(l.target); adj.get(l.target)?.push(l.source); }
    const seen = new Set<string>();
    let best: string[] = [];
    for (const n of nodes) {
      if (seen.has(n.id)) continue;
      const comp: string[] = [], stack = [n.id];
      seen.add(n.id);
      while (stack.length) { const id = stack.pop()!; comp.push(id); for (const m of adj.get(id) ?? []) if (!seen.has(m)) { seen.add(m); stack.push(m); } }
      if (comp.length > best.length) best = comp;
    }
    core = best.map((id) => nodes[index.get(id)!]);
  };
  // the adaptive spherical WALL: radius = wallScale x the core's 90th-percentile distance from its centroid. TWO-SIDED:
  // an inside node is kept inside and an outside node outside (full physics on both sides); a pinned (dragged) node
  // and a ticket holder cross freely. The last centre + radius are kept so a released ticket can settle its side.
  let radiiBuf = new Float64Array(0);
  let ticket: ReadonlySet<string> | null = null;
  let wallC = [0, 0, 0], wallR = Infinity;
  const distToWallCentre = (n: Node) => Math.hypot((n.x ?? 0) - wallC[0], (n.y ?? 0) - wallC[1], d === 3 ? (n.z ?? 0) - wallC[2] : 0);
  const wall: Force<Node> = () => {
    if (p.wallScale <= 0 || core.length < 2) { wallR = Infinity; return; }
    let cx = 0, cy = 0, cz = 0;
    for (const n of core) { cx += n.x ?? 0; cy += n.y ?? 0; cz += d === 3 ? n.z ?? 0 : 0; }
    cx /= core.length; cy /= core.length; cz /= core.length;
    if (radiiBuf.length !== core.length) radiiBuf = new Float64Array(core.length);
    core.forEach((n, i) => { radiiBuf[i] = Math.hypot((n.x ?? 0) - cx, (n.y ?? 0) - cy, d === 3 ? (n.z ?? 0) - cz : 0); });
    const sorted = radiiBuf.slice().sort();
    const r = sorted[Math.floor(sorted.length * 0.9)] * p.wallScale;
    wallC = [cx, cy, cz]; wallR = r;
    for (const n of nodes) {
      if (n.fx != null || ticket?.has(n.id)) continue;
      const dx = (n.x ?? 0) - cx, dy = (n.y ?? 0) - cy, dz = d === 3 ? (n.z ?? 0) - cz : 0;
      const dist = Math.hypot(dx, dy, dz);
      if (dist === 0 || (n.outside ? dist >= r : dist <= r)) continue;   // on its own side: free
      const ux = dx / dist, uy = dy / dist, uz = dz / dist;
      n.x = cx + ux * r; n.y = cy + uy * r; if (d === 3) n.z = cz + uz * r;
      // drop the velocity component carrying it across (outward for an inside node, inward for an outside one)
      const radial = (n.vx ?? 0) * ux + (n.vy ?? 0) * uy + (d === 3 ? (n.vz ?? 0) * uz : 0);
      if (n.outside ? radial < 0 : radial > 0) { n.vx = (n.vx ?? 0) - radial * ux; n.vy = (n.vy ?? 0) - radial * uy; if (d === 3) n.vz = (n.vz ?? 0) - radial * uz; }
    }
  };
  sim.force("wall", wall);

  const applyParams = () => {
    charge.strength(-p.repulsion).theta(p.theta).distanceMax(p.chargeRange > 0 ? p.chargeRange : Infinity);
    center.strength(p.centering);
    sim.force("collide", p.collideRadius > 0 ? forceCollide<Node>(p.collideRadius) : null);
    sim.force("gx", p.gravity > 0 ? forceX<Node>(0).strength(p.gravity) : null);
    sim.force("gy", p.gravity > 0 ? forceY<Node>(0).strength(p.gravity) : null);
    sim.force("gz", p.gravity > 0 ? forceZ<Node>(0).strength(p.gravity) : null);
    sim.velocityDecay(p.velocityDecay).alphaDecay(p.alphaDecay);
  };

  const rebuildLinks = () => {
    degree = new Map();
    for (const l of linksIn) { degree.set(l.source, (degree.get(l.source) ?? 0) + 1); degree.set(l.target, (degree.get(l.target) ?? 0) + 1); }
    sim.force("link", linkForce());
    findCore();
  };

  // a node entering 3D without a z (it was laid out in 2D) gets a small random z so the 3D forces can separate it.
  const fillZ = () => { for (const n of nodes) if (n.z === undefined || Number.isNaN(n.z)) { n.z = (Math.random() - 0.5) * p.linkDistance; n.vz = 0; } };

  // LOCAL DRAG: the simulation runs on the dragged neighbourhood only — its links and repulsion among themselves, no
  // centring / gravity / grouping / wall — with the nodes past `reach` held still where they are, and each moving node's
  // velocity scaled down by its hop distance (1 at the dragged nodes, falling toward 0 at the reach).
  let local: { hops: ReadonlyMap<string, number>; reach: number; leaving: boolean; anchored: Node[] } | null = null;
  const fade: Force<Node> = () => {
    if (!local) return;
    for (const n of sim.nodes()) {
      const h = local.hops.get(n.id) ?? 0; if (h <= 0) continue;
      const f = Math.max(0, 1 - h / (local.reach + 1));
      n.vx = (n.vx ?? 0) * f; n.vy = (n.vy ?? 0) * f; if (d === 3) n.vz = (n.vz ?? 0) * f;
    }
  };
  const enterLocal = (hops: ReadonlyMap<string, number>, reach: number) => {
    exitLocal();
    const sub: Node[] = [], anchored: Node[] = [];
    for (const [id, h] of hops) {
      const n = nodes[index.get(id) ?? -1]; if (!n) continue;
      sub.push(n);
      if (h > reach && n.fx == null) { n.fx = n.x; n.fy = n.y; n.fz = d === 3 ? n.z : 0; anchored.push(n); }
    }
    local = { hops, reach, leaving: false, anchored };
    const ids = new Set(sub.map((n) => n.id));
    sim.nodes(sub);
    sim.force("link", linkForce(linksIn.filter((l) => ids.has(l.source) && ids.has(l.target))));
    for (const f of ["center", "wall", "cohesion", "gx", "gy", "gz"]) sim.force(f, null);
    sim.force("fade", fade);
  };
  // back to the whole graph: release the anchors, restore every force (no reheat — a settled layout stays settled)
  function exitLocal() {
    if (!local) return;
    for (const n of local.anchored) { n.fx = null; n.fy = null; n.fz = null; }
    local = null;
    sim.force("fade", null);
    sim.nodes(nodes);
    sim.force("center", center); sim.force("cohesion", cohesion); sim.force("wall", wall);
    applyParams();
    rebuildLinks();
  }

  applyParams();

  // the settle limit (see ForceEngine.settleWithin): when the layout was last set moving, and the limit (0 = none). In
  // the app the worker engine applies it on the page side; this keeps the direct engine to the same contract.
  let heatedAt = performance.now(), limitMs = 0;
  const heat = () => { heatedAt = performance.now(); };

  const engine: ForceEngine = {
    setGraph(nodesIn: ForceNodeIn[], links: ForceLinkIn[]) {
      exitLocal();
      const prev = new Map(nodes.map((n) => [n.id, n] as const));
      nodes = nodesIn.map((n) => {
        const keep = prev.get(n.id);
        if (keep) { keep.group = n.group ?? null; return keep; }
        const nn: Node = { id: n.id, group: n.group ?? null, outside: false };
        if (n.seed) { nn.x = n.seed[0]; nn.y = n.seed[1]; if (d === 3) nn.z = n.seed[2]; }
        return nn;
      });
      index = new Map(nodes.map((n, i) => [n.id, i] as const));
      const known = new Set(index.keys());
      linksIn = links.filter((l) => known.has(l.source) && known.has(l.target) && l.source !== l.target);
      buf = new Float32Array(nodes.length * 3);
      sim.nodes(nodes);
      if (d === 3) fillZ();
      rebuildLinks();
      sim.alpha(1); heat();
    },
    setLinks(links: ForceLinkIn[]) {
      exitLocal();
      linksIn = links.filter((l) => index.has(l.source) && index.has(l.target) && l.source !== l.target);
      rebuildLinks();
      sim.alpha(Math.max(sim.alpha(), 0.3)); heat();
    },
    setDimensions(next: ForceDims) {
      if (next === d) return;
      exitLocal();
      d = next;
      if (d === 2) for (const n of nodes) { n.z = 0; n.vz = 0; if (n.fz != null) n.fz = 0; }
      sim.numDimensions(d);
      if (d === 3) fillZ();
      rebuildLinks();
      sim.alpha(1); heat();
    },
    setParams(next: ForceParams) {
      exitLocal();
      p = next;
      applyParams();
      rebuildLinks();
      sim.alpha(Math.max(sim.alpha(), 0.3)); heat();
    },
    step() {
      if (limitMs > 0 && sim.alphaTarget() === 0 && !engine.settled() && performance.now() - heatedAt > limitMs) engine.freeze();
      if (!engine.settled()) sim.tick();
      if (local?.leaving && engine.settled()) exitLocal();
      return engine.settled();
    },
    settled() { return sim.alpha() < sim.alphaMin() && sim.alphaTarget() < sim.alphaMin(); },
    positions() {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        buf[i * 3] = n.x ?? 0; buf[i * 3 + 1] = n.y ?? 0; buf[i * 3 + 2] = d === 3 ? (n.z ?? 0) : 0;
      }
      return buf;
    },
    indexOf(id: string) { return index.get(id) ?? -1; },
    ids() { return nodes.map((n) => n.id); },
    pin(id: string, xyz: readonly number[]) {
      const n = nodes[index.get(id) ?? -1];
      if (!n) return;
      n.fx = xyz[0]; n.fy = xyz[1]; n.fz = d === 3 ? xyz[2] : 0;
      n.x = xyz[0]; n.y = xyz[1]; if (d === 3) n.z = xyz[2];
    },
    place(id: string, xyz: readonly number[]) {
      const n = nodes[index.get(id) ?? -1];
      if (!n) return;
      n.x = xyz[0]; n.y = xyz[1]; n.z = d === 3 ? xyz[2] : 0;
      n.vx = 0; n.vy = 0; n.vz = 0;
    },
    placeAll(xyz: ReadonlyMap<string, readonly number[]>) { for (const [id, p] of xyz) engine.place(id, p); },
    freeze() { exitLocal(); sim.alphaTarget(0); sim.alpha(0); },
    isPinned(id: string) { const n = nodes[index.get(id) ?? -1]; return !!n && n.fx != null; },
    unpinAll() { exitLocal(); for (const n of nodes) { n.fx = null; n.fy = null; n.fz = null; } },
    hold(warm: boolean) {
      sim.alphaTarget(warm ? p.dragWarmth : 0);
      if (warm) sim.alpha(Math.max(sim.alpha(), p.dragWarmth)); else heat();
    },
    unpin(id: string) {
      const n = nodes[index.get(id) ?? -1];
      if (n) { n.fx = null; n.fy = null; n.fz = null; }
    },
    setTicket(ids: ReadonlySet<string> | null) {
      if (!ids && ticket) {
        // settle each holder on the side it ended up (the dragged node included)
        for (const id of ticket) { const n = nodes[index.get(id) ?? -1]; if (n) n.outside = distToWallCentre(n) > wallR; }
      }
      ticket = ids;
    },
    resetSides() { exitLocal(); for (const n of nodes) n.outside = false; ticket = null; },
    setLocal(hops: ReadonlyMap<string, number> | null, reach: number) {
      if (hops) enterLocal(hops, reach); else if (local) local.leaving = true;
    },
    reheat(alpha = 1) { exitLocal(); sim.alpha(alpha); heatedAt = performance.now(); },
    settleWithin(ms: number) { limitMs = Math.max(0, ms); },
    settleRemaining() {
      if (engine.settled()) return null;
      if (!(limitMs > 0) || limitMs === Infinity) return Infinity;
      return sim.alphaTarget() > 0 ? limitMs : Math.max(0, limitMs - (performance.now() - heatedAt));
    },
    // (runs in the caller's thread: nothing to watch — the worker engine watches the worker running this)
    watchdog() {},
    dispose() { local = null; sim.stop(); sim.nodes([]); nodes = []; index.clear(); },
  };
  return engine;
}
