// workspace/layoutTree — the deck's arrangement as a SPLIT TREE: a leaf is a view; a split puts two subtrees side by side
// ("row") or one above the other ("col") at its own ratio, so every border resizes on its own. The tree always holds
// every view; a view that is switched off (or waiting) is PRUNED from the layout, not removed, so it comes back in its
// place. Moving a view = removing its leaf and splitting the target leaf on the dropped side; dropping on a view's
// middle swaps the two. `layoutRects` turns the tree into rectangles (fractions of the deck) for the flat, never
// re-parented tiles and the split borders. React-free.

export type Side = "left" | "right" | "top" | "bottom" | "center";
export interface Leaf<V extends string> { kind: "leaf"; view: V }
export interface Split<V extends string> { kind: "split"; id: string; dir: "row" | "col"; ratio: number; a: Node<V>; b: Node<V> }
export type Node<V extends string> = Leaf<V> | Split<V>;
export interface Rect { x: number; y: number; w: number; h: number }

let seq = 0;
const newId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;
export const leaf = <V extends string>(view: V): Leaf<V> => ({ kind: "leaf", view });
export const split = <V extends string>(dir: "row" | "col", ratio: number, a: Node<V>, b: Node<V>): Split<V> => ({ kind: "split", id: newId(), dir, ratio, a, b });

export function views<V extends string>(n: Node<V>): V[] {
  return n.kind === "leaf" ? [n.view] : [...views(n.a), ...views(n.b)];
}

// the tree without the leaf `v` (its parent split collapses to the sibling); null if `v` was the only leaf
export function remove<V extends string>(n: Node<V>, v: V): Node<V> | null {
  if (n.kind === "leaf") return n.view === v ? null : n;
  const a = remove(n.a, v), b = remove(n.b, v);
  if (!a) return b;
  if (!b) return a;
  return a === n.a && b === n.b ? n : { ...n, a, b };
}

// put `v` on `side` of the leaf `target` (moving it from wherever it was); "center" swaps the two
export function move<V extends string>(root: Node<V>, v: V, target: V, side: Side): Node<V> {
  if (v === target) return root;
  if (side === "center") return swap(root, v, target);
  const without = remove(root, v);
  if (!without) return root;
  const place = (n: Node<V>): Node<V> => {
    if (n.kind === "leaf") {
      if (n.view !== target) return n;
      const dir = side === "left" || side === "right" ? "row" : "col";
      return side === "left" || side === "top" ? split(dir, 0.5, leaf(v), n) : split(dir, 0.5, n, leaf(v));
    }
    return { ...n, a: place(n.a), b: place(n.b) };
  };
  return place(without);
}

export function swap<V extends string>(n: Node<V>, x: V, y: V): Node<V> {
  if (n.kind === "leaf") return n.view === x ? leaf(y) : n.view === y ? leaf(x) : n;
  return { ...n, a: swap(n.a, x, y), b: swap(n.b, x, y) };
}

export function setRatio<V extends string>(n: Node<V>, id: string, ratio: number): Node<V> {
  if (n.kind === "leaf") return n;
  if (n.id === id) return { ...n, ratio };
  return { ...n, a: setRatio(n.a, id, ratio), b: setRatio(n.b, id, ratio) };
}

// every view of `all` appears exactly once (a saved tree from an older version may miss one: it is added on the right)
export function complete<V extends string>(n: Node<V> | null, all: readonly V[]): Node<V> {
  let t: Node<V> | null = n;
  if (t && new Set(views(t)).size !== views(t).length) t = null;      // duplicates: start over
  for (const v of t ? views(t) : []) if (!all.includes(v)) t = t && remove(t, v);   // views that no longer exist
  const have = new Set(t ? views(t) : []);
  for (const v of all) if (!have.has(v)) t = t ? split("row", 0.7, t, leaf(v)) : leaf(v);
  return t!;
}

export interface Layout<V extends string> {
  leaves: Map<V, Rect>;
  splits: { id: string; dir: "row" | "col"; ratio: number; box: Rect }[];   // each visible split: its box and border
}

// rectangles for the views on screen: a view with weight 0 is gone (pruned); weights between 0 and 1 (a view sliding
// in or out) scale its share of its split, so the neighbours grow or shrink smoothly
export function layoutRects<V extends string>(n: Node<V>, weight: (v: V) => number): Layout<V> {
  const out: Layout<V> = { leaves: new Map(), splits: [] };
  const w = (m: Node<V>): number => (m.kind === "leaf" ? weight(m.view) : Math.max(w(m.a), w(m.b)));
  const walk = (m: Node<V>, box: Rect) => {
    if (m.kind === "leaf") { if (weight(m.view) > 0) out.leaves.set(m.view, box); return; }
    const wa = w(m.a), wb = w(m.b);
    if (wa <= 0 && wb <= 0) return;
    if (wa <= 0) { walk(m.b, box); return; }
    if (wb <= 0) { walk(m.a, box); return; }
    const share = (m.ratio * wa) / (m.ratio * wa + (1 - m.ratio) * wb);
    if (m.dir === "row") {
      walk(m.a, { ...box, w: box.w * share });
      walk(m.b, { ...box, x: box.x + box.w * share, w: box.w * (1 - share) });
    } else {
      walk(m.a, { ...box, h: box.h * share });
      walk(m.b, { ...box, y: box.y + box.h * share, h: box.h * (1 - share) });
    }
    out.splits.push({ id: m.id, dir: m.dir, ratio: share, box });
  };
  walk(n, { x: 0, y: 0, w: 1, h: 1 });
  return out;
}

// which side of `r` the point (px, py) (same units) falls on: the middle third swaps, else the nearest edge
export function dropSide(r: Rect, px: number, py: number): Side {
  const u = (px - r.x) / r.w, v = (py - r.y) / r.h;
  if (u > 1 / 3 && u < 2 / 3 && v > 1 / 3 && v < 2 / 3) return "center";
  const d = { left: u, right: 1 - u, top: v, bottom: 1 - v };
  return (Object.keys(d) as (keyof typeof d)[]).reduce((a, b) => (d[a] <= d[b] ? a : b));
}

// the part of `r` a drop on `side` would take (the highlight while dragging)
export function dropRect(r: Rect, side: Side): Rect {
  switch (side) {
    case "left": return { ...r, w: r.w / 2 };
    case "right": return { ...r, x: r.x + r.w / 2, w: r.w / 2 };
    case "top": return { ...r, h: r.h / 2 };
    case "bottom": return { ...r, y: r.y + r.h / 2, h: r.h / 2 };
    default: return r;
  }
}
