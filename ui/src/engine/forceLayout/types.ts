// ported from ui/src/ds/forceLayout/types.ts (ProteinGraph viewer); GraphOrrery's own copy from here on.
// forceLayout/types — the app-owned graph-physics SEAM. Every force-layout view (the subgraph inset's Force mode, the
// Cypher graph returns, the schema graph) talks to ForceEngine only; the simulation library behind it is an adapter
// (d3ForceEngine), so a different engine is an adapter swap. React-free.

export type ForceDims = 2 | 3;

// optional seed position; optional group (e.g. a graphify community) — links between groups are weakened and nodes
// pulled toward their group's centre, so groups lay out as separate clusters
export interface ForceNodeIn { id: string; seed?: [number, number, number]; group?: string | number | null }
export interface ForceLinkIn { source: string; target: string }

// the user-tunable "feel" of the simulation (Preferences -> Graph physics). Units are the layout's own world units.
export interface ForceParams {
  linkDistance: number;      // rest length of a link spring
  linkStrength: number;      // multiplier on the degree-normalised default link strength
  repulsion: number;         // many-body repulsion magnitude (applied as a negative charge)
  theta: number;             // Barnes–Hut accuracy (lower = more exact, slower)
  collideRadius: number;     // node separation radius (0 = no collision force)
  centering: number;         // pull of the layout toward its centre (0–1)
  velocityDecay: number;     // friction per tick (0–1; higher = more damped)
  alphaDecay: number;        // cooling rate per tick (higher = settles sooner)
  dragWarmth: number;        // simulation temperature held while dragging (how strongly neighbours follow)
  gravity: number;           // per-node pull toward the origin (keeps disconnected pieces near the core; 0 = off)
  chargeRange: number;       // max distance repulsion acts over (0 = unlimited)
  groupLinkScale: number;    // strength multiplier on links BETWEEN groups (1 = same as within; < 1 separates groups)
  groupCohesion: number;     // pull of each node toward its group's centre (0 = off)
  // adaptive spherical WALL: radius = wallScale x the largest connected piece's 90th-percentile radius, recomputed each
  // step; a node beyond it is put back on the sphere and loses its outward velocity, so disconnected pieces orbit at a
  // bounded distance however many there are (0 = off)
  wallScale: number;
}

// Measured on a 1759-node / 4392-link graphify graph (9 connected components), 3D, against the earlier defaults
// (link 30, repulsion 30, no gravity / range / grouping / wall): disconnected pieces sit 1.19x the core's radius from it
// (was 2.0x) and can never pass 1.25x; the core is ~62% more open (nearest-neighbour / link length 1.25, was 0.77);
// communities in the core ~49% more separated; the layout 20.7 link lengths across (was 25.9); stable across resets
// (0.94x after 3 resets, was 1.67x drifting outward).
export const DEFAULT_FORCE_PARAMS: ForceParams = {
  linkDistance: 40, linkStrength: 1, repulsion: 300, theta: 0.9, collideRadius: 0,
  centering: 1, velocityDecay: 0.4, alphaDecay: 0.0228, dragWarmth: 0.3,
  gravity: 0.01, chargeRange: 400, groupLinkScale: 0.1, groupCohesion: 0.1, wallScale: 1.25,
};

// control bounds for the Preferences fields.
export const FORCE_PARAM_RANGE: Record<keyof ForceParams, { min: number; max: number; step: number }> = {
  linkDistance: { min: 1, max: 300, step: 1 },
  linkStrength: { min: 0, max: 3, step: 0.05 },
  repulsion: { min: 0, max: 500, step: 1 },
  theta: { min: 0.1, max: 1.5, step: 0.05 },
  collideRadius: { min: 0, max: 50, step: 0.5 },
  centering: { min: 0, max: 1, step: 0.05 },
  velocityDecay: { min: 0.05, max: 0.95, step: 0.01 },
  alphaDecay: { min: 0.001, max: 0.1, step: 0.001 },
  dragWarmth: { min: 0, max: 1, step: 0.05 },
  gravity: { min: 0, max: 0.3, step: 0.005 },
  chargeRange: { min: 0, max: 2000, step: 10 },
  groupLinkScale: { min: 0, max: 1, step: 0.05 },
  groupCohesion: { min: 0, max: 1, step: 0.05 },
  wallScale: { min: 0, max: 4, step: 0.05 },
};

export interface ForceEngine {
  setGraph(nodes: ForceNodeIn[], links: ForceLinkIn[]): void;   // replace the graph (positions of surviving ids kept)
  setLinks(links: ForceLinkIn[]): void;                          // replace the links only (live edge changes) + reheat
  setDimensions(dims: ForceDims): void;
  setParams(params: ForceParams): void;
  step(): boolean;                                               // one tick; returns true once settled
  settled(): boolean;
  positions(): Float32Array;                                     // xyz per node, in setGraph order (z = 0 in 2D)
  indexOf(id: string): number;
  ids(): readonly string[];
  pin(id: string, xyz: readonly number[]): void;                 // fix a node at a position (stays until unpinned)
  place(id: string, xyz: readonly number[]): void;               // move a node to a position (not pinned; velocity zeroed)
  placeAll(xyz: ReadonlyMap<string, readonly number[]>): void;   // place many nodes at once (e.g. a fresh start by community)
  freeze(): void;                                                // settle now (alpha 0, no warmth) — the layout stays as placed
  isPinned(id: string): boolean;
  unpinAll(): void;
  hold(warm: boolean): void;                                     // keep the sim warm (dragging) / let it cool
  unpin(id: string): void;                                       // release one node back into the physics
  // WALL TICKETS: the wall is two-sided — a node stays on its side (inside or outside) with full physics on both. While
  // a ticket set is issued (during a drag) its nodes cross freely; clearing it (null) settles each ticket holder on the
  // side it ended up. resetSides() puts every node back inside (Refresh graph).
  setTicket(ids: ReadonlySet<string> | null): void;
  resetSides(): void;
  // LOCAL DRAG: while set, only the nodes in `hops` (each node's hop distance from the dragged nodes) are simulated —
  // those within `reach` move, less with each hop, and those beyond it are held still as anchors; the rest of the graph
  // is not simulated at all. null = go back to the whole graph once the local motion has settled (at once on any change
  // to the whole graph: new graph or links, 2D ↔ 3D, parameters, unpin all, reset sides, reheat).
  setLocal(hops: ReadonlyMap<string, number> | null, reach: number): void;
  reheat(alpha?: number): void;                                  // restart the cooling from `alpha` (default 1)
  // SETTLE LIMIT: stop the layout (freeze) this long after it was last set moving — a new graph or links, 2D ↔ 3D,
  // parameters, a reheat, the end of a drag; never while a drag holds it warm. Infinity (or ≤ 0) = no limit
  settleWithin(ms: number): void;
  // ms left until the settle limit stops the layout: null once settled, Infinity with no limit (a drag holding it warm
  // shows the full limit — the clock starts on release)
  settleRemaining(): number | null;
  // FAILSAFE: a layout that stops answering for `ms` is stopped for good (its worker terminated) and `onFailure` is told
  // why; so is any error inside the layout. 0 = no watch.
  watchdog(ms: number, onFailure: (message: string) => void): void;
  dispose(): void;
}
