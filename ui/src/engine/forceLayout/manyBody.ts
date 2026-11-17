// ported from d3-force-3d src/manyBody.js (MIT, © Vasco Asturiano, after d3-force © Mike Bostock); GraphOrrery's own
// from here on. The many-body (charge) force with Barnes–Hut, in 1, 2 or 3 dimensions, giving the same result as the
// library's, with two changes measured on graphify graphs (identical positions; ×1.2 at 2.3k nodes, ×1.26 at 11.7k):
//   - the cell's far edge is read straight from the visit arguments — the library builds a 3-element array per visited
//     cell to pick it (millions of throwaway arrays per tick);
//   - with a maximum distance set, a cell whose bounding box lies wholly beyond it is skipped together with everything
//     inside (each of its points would contribute nothing) — the library still descends into such a cell when it fails
//     the Barnes–Hut test.
import { binarytree } from "d3-binarytree";
import { quadtree } from "d3-quadtree";
import { octree } from "d3-octree";

interface BodyNode { index: number; x: number; y: number; z: number; vx: number; vy: number; vz: number }
interface Cell { length?: number; value: number; x: number; y: number; z: number; data: BodyNode; next?: Cell; [k: number]: Cell | undefined }
type Visitable = { visitAfter(cb: (c: Cell) => void): Visitable; visit(cb: (c: Cell, ...bounds: number[]) => boolean | void): Visitable };

const jiggle = (random: () => number) => (random() - 0.5) * 1e-6;

export function forceManyBody() {
  let nodes: BodyNode[] = [], nDim = 2, node: BodyNode, random: () => number = Math.random, alpha = 0;
  let strength: (n: BodyNode, i: number, all: BodyNode[]) => number = () => -30, strengths: number[] = [];
  let distanceMin2 = 1, distanceMax2 = Infinity, theta2 = 0.81;

  function force(a: number) {
    const tree = (nDim === 1 ? binarytree(nodes, (d: BodyNode) => d.x)
      : nDim === 2 ? quadtree(nodes, (d: BodyNode) => d.x, (d: BodyNode) => d.y)
        : octree(nodes, (d: BodyNode) => d.x, (d: BodyNode) => d.y, (d: BodyNode) => d.z)) as unknown as Visitable;
    tree.visitAfter(accumulate);
    alpha = a;
    for (let i = 0; i < nodes.length; ++i) { node = nodes[i]; tree.visit(apply); }
  }

  function initialize() {
    if (!nodes.length) return;
    strengths = new Array(nodes.length);
    nodes.forEach((n, i) => { strengths[n.index] = +strength(n, i, nodes); });
  }

  function accumulate(cell: Cell) {
    let s = 0, w = 0, x = 0, y = 0, z = 0, q: Cell | undefined, c: number;
    const k = cell.length;
    if (k) {
      for (let i = 0; i < k; ++i) if ((q = cell[i]) && (c = Math.abs(q.value))) { s += q.value; w += c; x += c * (q.x || 0); y += c * (q.y || 0); z += c * (q.z || 0); }
      s *= Math.sqrt(4 / k);   // scale the accumulated strength by the number of children (the library's dimension scaling)
      cell.x = x / w; if (nDim > 1) cell.y = y / w; if (nDim > 2) cell.z = z / w;
    } else {
      q = cell; q.x = q.data.x; if (nDim > 1) q.y = q.data.y; if (nDim > 2) q.z = q.data.z;
      do s += strengths[q.data.index]; while ((q = q.next));
    }
    cell.value = s;
  }

  // the gap from coordinate p to the interval [lo, hi] (0 inside it)
  const gap = (p: number, lo: number, hi: number) => (p < lo ? lo - p : p > hi ? p - hi : 0);

  // the visit bounds arrive as plain arguments — (x0, x1) in 1D, (x0, y0, x1, y1) in 2D, (x0, y0, z0, x1, y1, z1) in 3D —
  // read without building an array. Returns true = do not descend into this cell.
  function apply(cell: Cell, a0: number, a1: number, a2: number, a3: number, a4: number, a5: number): boolean | void {
    if (!cell.value) return true;
    const x1 = nDim === 1 ? a1 : nDim === 2 ? a2 : a3;
    let x = cell.x - node.x, y = nDim > 1 ? cell.y - node.y : 0, z = nDim > 2 ? cell.z - node.z : 0;
    let l = x * x + y * y + z * z;
    const w = x1 - a0;
    if (distanceMax2 !== Infinity && cell.length) {
      // the nearest point of the cell's box to the node: beyond the maximum distance, nothing inside can act on it
      const gx = gap(node.x, a0, x1);
      const gy = nDim === 2 ? gap(node.y, a1, a3) : nDim === 3 ? gap(node.y, a1, a4) : 0;
      const gz = nDim === 3 ? gap(node.z, a2, a5) : 0;
      if (gx * gx + gy * gy + gz * gz >= distanceMax2) return true;
    }
    // Barnes–Hut: a far enough cell acts as one body at its centre
    if (w * w / theta2 < l) {
      if (l < distanceMax2) {
        if (x === 0) x = jiggle(random), l += x * x;
        if (nDim > 1 && y === 0) y = jiggle(random), l += y * y;
        if (nDim > 2 && z === 0) z = jiggle(random), l += z * z;
        if (l < distanceMin2) l = Math.sqrt(distanceMin2 * l);
        node.vx += x * cell.value * alpha / l;
        if (nDim > 1) node.vy += y * cell.value * alpha / l;
        if (nDim > 2) node.vz += z * cell.value * alpha / l;
      }
      return true;
    } else if (cell.length || l >= distanceMax2) return;
    // a leaf: its points act directly (limit very close ones; jiggle coincident ones)
    if (cell.data !== node || cell.next) {
      if (x === 0) x = jiggle(random), l += x * x;
      if (nDim > 1 && y === 0) y = jiggle(random), l += y * y;
      if (nDim > 2 && z === 0) z = jiggle(random), l += z * z;
      if (l < distanceMin2) l = Math.sqrt(distanceMin2 * l);
    }
    let q: Cell | undefined = cell;
    do if (q.data !== node) {
      const f = strengths[q.data.index] * alpha / l;
      node.vx += x * f; if (nDim > 1) node.vy += y * f; if (nDim > 2) node.vz += z * f;
    } while ((q = q.next));
  }

  force.initialize = (ns: BodyNode[], ...args: unknown[]) => {
    nodes = ns;
    random = (args.find((a) => typeof a === "function") as (() => number) | undefined) ?? Math.random;
    nDim = (args.find((a) => a === 1 || a === 2 || a === 3) as number | undefined) ?? 2;
    initialize();
  };
  force.strength = (s: number) => { strength = () => s; initialize(); return force; };
  force.distanceMin = (d: number) => { distanceMin2 = d * d; return force; };
  force.distanceMax = (d: number) => { distanceMax2 = d * d; return force; };
  force.theta = (t: number) => { theta2 = t * t; return force; };
  return force;
}
