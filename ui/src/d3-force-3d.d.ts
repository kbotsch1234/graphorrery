// ported from ui/src/d3-force-3d.d.ts (ProteinGraph viewer); GraphOrrery's own copy from here on.
// Type declarations for the d3-force-3d API surface the app uses (the package ships no types and there is no
// @types package). Only what ds/forceLayout calls; shapes follow the package README (d3-force v3 compatible).
declare module "d3-force-3d" {
  export interface SimNode {
    index?: number;
    x?: number; y?: number; z?: number;
    vx?: number; vy?: number; vz?: number;
    fx?: number | null; fy?: number | null; fz?: number | null;
  }
  export interface SimLink<N extends SimNode> { source: N | string | number; target: N | string | number; index?: number }

  export interface Force<N extends SimNode> {
    (alpha: number): void;
    initialize?(nodes: N[], ...args: unknown[]): void;
  }

  export interface Simulation<N extends SimNode> {
    tick(iterations?: number): this;
    stop(): this;
    restart(): this;
    numDimensions(): number;
    numDimensions(n: 1 | 2 | 3): this;
    nodes(): N[];
    nodes(nodes: N[]): this;
    alpha(): number;
    alpha(a: number): this;
    alphaMin(): number;
    alphaMin(a: number): this;
    alphaDecay(): number;
    alphaDecay(a: number): this;
    alphaTarget(): number;
    alphaTarget(a: number): this;
    velocityDecay(): number;
    velocityDecay(d: number): this;
    force(name: string): Force<N> | undefined;
    force(name: string, force: Force<N> | null): this;
  }
  export function forceSimulation<N extends SimNode>(nodes?: N[], numDimensions?: 1 | 2 | 3): Simulation<N>;

  export interface LinkForce<N extends SimNode, L extends SimLink<N>> extends Force<N> {
    links(): L[];
    links(links: L[]): this;
    id(fn: (node: N, i: number, nodes: N[]) => string | number): this;
    distance(d: number | ((link: L, i: number, links: L[]) => number)): this;
    strength(s: number | ((link: L, i: number, links: L[]) => number)): this;
  }
  export function forceLink<N extends SimNode, L extends SimLink<N>>(links?: L[]): LinkForce<N, L>;

  export interface ManyBodyForce<N extends SimNode> extends Force<N> {
    strength(s: number): this;
    theta(t: number): this;
    distanceMax(d: number): this;
  }

  // per-axis positioning forces (a pull of every node toward a coordinate; used together as per-node gravity)
  export interface PositionForce<N extends SimNode> extends Force<N> {
    strength(s: number): this;
  }
  export function forceX<N extends SimNode>(x?: number): PositionForce<N>;
  export function forceY<N extends SimNode>(y?: number): PositionForce<N>;
  export function forceZ<N extends SimNode>(z?: number): PositionForce<N>;
  export function forceManyBody<N extends SimNode>(): ManyBodyForce<N>;

  export interface CenterForce<N extends SimNode> extends Force<N> {
    strength(s: number): this;
  }
  export function forceCenter<N extends SimNode>(x?: number, y?: number, z?: number): CenterForce<N>;

  export interface CollideForce<N extends SimNode> extends Force<N> {
    radius(r: number): this;
    strength(s: number): this;
  }
  export function forceCollide<N extends SimNode>(radius?: number): CollideForce<N>;
}
