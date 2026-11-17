// model/contraction — which nodes of a large graph are FOLDED into a neighbour, so the view draws (and lays out) fewer.
// The state is one map: a folded node → the node it folded into (its holder). A node is SHOWN when it is not in the map;
// a shown node holding folded nodes carries the tree icon. The rules (QC-036):
//   - a node folds only within its OWN community — the most any node takes in is its community;
//   - on load, while the graph has more shown nodes than the threshold: first a node with exactly ONE link (to a shown
//     node of its community) folds into that neighbour, layer by layer from the outside in; then, if that is not
//     enough, whole communities fold into one member each, largest first; a protected node (one carrying a note) never
//     folds;
//   - expanding shows a holder's direct folded nodes (one level) or its whole folded tree; a node that must be shown (a
//     pick, a search hit, a note) brings the whole folded tree it sits in;
//   - folding on demand works on the graph as DRAWN (a folded node's links count as its holder's): it folds into a node
//     its neighbours in its own community — one ring per fold, so repeated folds collapse the community into it;
//   - a whole community folds into one of its members, ring by ring (each member under the one it was reached from),
//     so expanding it unfolds a ring at a time;
//   - no fold leaves its holder without a link it had (no solo planets: the best-linked folded node stays shown);
//   - links are drawn between the SHOWN nodes holding their two ends (linksBetweenShown): a folded node's links show as
//     its holder's.
// Nothing here re-folds by itself. React-free; every function returns a new map.

export type Holders = ReadonlyMap<string, string>;
export type Adjacency = ReadonlyMap<string, readonly string[]>;

// distinct neighbours per node from the links (self-links and repeated links count once)
export function adjacencyOf(ids: readonly string[], links: readonly { source: string; target: string }[]): Adjacency {
  const sets = new Map<string, Set<string>>(ids.map((id) => [id, new Set()]));
  for (const l of links) {
    if (l.source === l.target) continue;
    sets.get(l.source)?.add(l.target); sets.get(l.target)?.add(l.source);
  }
  return new Map([...sets].map(([id, s]) => [id, [...s]]));
}

// the load-time contraction, until at most `threshold` nodes stay shown (Infinity = never fold):
//   1. peel single-link nodes layer by layer; a node folds only into a neighbour in its own community (no community
//      known: into any neighbour);
//   2. still above the threshold: fold whole communities, largest first, each into its most-linked shown member
//      (foldCommunity — ring by ring, protected members stay shown, the holder keeps a link) — stops as soon as the
//      threshold is reached, or when every community is folded.
export function contractOnLoad(adj: Adjacency, threshold: number, isProtected: (id: string) => boolean,
  communityOf: CommunityOf = () => null): Map<string, string> {
  const peeled = peelLeaves(adj, threshold, isProtected, communityOf);
  if (adj.size - peeled.size <= threshold) return peeled;
  const groups = new Map<string | number, string[]>();
  for (const id of adj.keys()) { const c = communityOf(id); if (c != null) (groups.get(c) ?? groups.set(c, []).get(c)!).push(id); }
  // (in place, one community at a time: everything already folded here sits inside its own community, so the
  // no-solo-planet test only needs the community's own links — a community linked to nothing outside it keeps its
  // best-linked other member shown)
  const holders = peeled;
  for (const members of [...groups.values()].sort((a, b) => b.length - a.length)) {
    if (adj.size - holders.size <= threshold) break;
    const shown = members.filter((m) => !holders.has(m));
    if (shown.length < 2) continue;
    const byLinks = (a: string, b: string) => ((adj.get(b)?.length ?? 0) > (adj.get(a)?.length ?? 0) ? b : a);
    const target = shown.reduce(byLinks);
    const folded = ringFold(adj, holders, members, target, isProtected);
    const inCommunity = new Set(members);
    const island = !members.some((m) => (adj.get(m) ?? []).some((u) => !inCommunity.has(u)));
    if (island && folded.length) holders.delete(folded.reduce(byLinks));
  }
  return holders;
}

function peelLeaves(adj: Adjacency, threshold: number, isProtected: (id: string) => boolean, communityOf: CommunityOf): Map<string, string> {
  const holders = new Map<string, string>();
  let shown = adj.size;
  if (!(threshold > 0) || shown <= threshold) return holders;
  const degree = new Map<string, number>([...adj].map(([id, ns]) => [id, ns.length]));
  let layer = [...adj.keys()].filter((id) => degree.get(id) === 1 && !isProtected(id));
  while (layer.length && shown > threshold) {
    const next: string[] = [];
    for (const v of layer) {
      if (shown <= threshold) break;
      if (holders.has(v) || degree.get(v) !== 1 || isProtected(v)) continue;
      const u = adj.get(v)!.find((n) => !holders.has(n));
      if (!u || (communityOf(v) != null && communityOf(u) !== communityOf(v))) continue;
      if (degree.get(u) === 1) continue;   // v is u's last link: folding would leave u a solo planet — the pair stays
      holders.set(v, u); shown--;
      degree.set(v, 0);
      const du = degree.get(u)! - 1; degree.set(u, du);
      if (du === 1 && !isProtected(u)) next.push(u);
    }
    layer = next;
  }
  return holders;
}

// holder → its directly folded nodes
export function childrenOf(holders: Holders): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [v, h] of holders) (out.get(h) ?? out.set(h, []).get(h)!).push(v);
  return out;
}

// every node folded under `id`, at any depth
export function foldedUnder(holders: Holders, id: string, children = childrenOf(holders)): string[] {
  const out: string[] = [], stack = [...(children.get(id) ?? [])];
  while (stack.length) { const v = stack.pop()!; out.push(v); stack.push(...(children.get(v) ?? [])); }
  return out;
}

// show `id`'s direct folded nodes (their own folded nodes stay folded under them)
export function expandLevel(holders: Holders, id: string): Map<string, string> {
  const next = new Map(holders);
  for (const [v, h] of holders) if (h === id) next.delete(v);
  return next;
}

// show everything folded under `id`
export function expandTree(holders: Holders, id: string): Map<string, string> {
  const next = new Map(holders);
  for (const v of foldedUnder(holders, id)) next.delete(v);
  return next;
}

// the shown node a folded node sits under (itself when shown)
export function shownRoot(holders: Holders, id: string): string {
  let v = id;
  for (let guard = 0; holders.has(v) && guard <= holders.size; guard++) v = holders.get(v)!;
  return v;
}

// make every node in `ids` shown: each folded one brings the whole folded tree it sits in. Returns the same map when
// nothing needed showing.
export function reveal(holders: Holders, ids: Iterable<string>): Holders {
  let next: Map<string, string> | null = null;
  for (const id of ids) {
    const cur: Holders = next ?? holders;
    if (!cur.has(id)) continue;
    next = expandTree(cur, shownRoot(cur, id));
  }
  return next ?? holders;
}

// The graph as DRAWN: the shown nodes, each linked to the shown nodes holding the other ends of its own links and of the
// links of everything folded under it (a folded node's links are its holder's). Folding works on this graph, so what
// a fold takes in is what the user sees attached to the node.
export function drawnAdjacency(adj: Adjacency, holders: Holders): Adjacency {
  if (!holders.size) return adj;
  const rootOf = rootLookup(holders);
  const sets = new Map<string, Set<string>>();
  for (const [v, ns] of adj) {
    const rv = rootOf(v), s = sets.get(rv) ?? sets.set(rv, new Set()).get(rv)!;
    for (const u of ns) { const ru = rootOf(u); if (ru !== rv) s.add(ru); }
  }
  return new Map([...sets].map(([k, s]) => [k, [...s]]));
}

// a node's community (null / undefined = none: no community ring)
export type CommunityOf = (id: string) => string | number | null | undefined;
const sameCommunity = (communityOf: CommunityOf, a: string, b: string) => { const c = communityOf(a); return c != null && communityOf(b) === c; };

// NO SOLO PLANETS: a fold never leaves `target` without a drawn link when it had one. If `next` would, the folded node
// that kept `target` linked best (the most links to nodes outside the fold) is shown again, with what it held.
// whether `id`, with everything folded under it, has a link to a node outside that group
const linkedOutward = (adj: Adjacency, holders: Holders, id: string): boolean => {
  const inside = new Set([id, ...foldedUnder(holders, id)]);
  for (const v of inside) for (const u of adj.get(v) ?? []) if (!inside.has(u)) return true;
  return false;
};
function keepLinked(adj: Adjacency, holders: Holders, next: Map<string, string>, target: string): Map<string, string> {
  if (!linkedOutward(adj, holders, target) || linkedOutward(adj, next, target)) return next;   // had no link, or still has one
  const inside = new Set([target, ...foldedUnder(next, target)]);
  const newly = [...inside].filter((v) => v !== target && !holders.has(v));
  if (!newly.length) return next;
  // (nothing in the fold links outward now: show the newly folded node that held the target's links — the most links)
  const keep = newly.reduce((a, b) => ((adj.get(b)?.length ?? 0) > (adj.get(a)?.length ?? 0) ? b : a));
  const out = new Map(next);
  out.delete(keep);
  return out;
}

// fold into `id`, on the drawn graph: its unprotected neighbours in its own community — one ring per fold, so repeated
// folds collapse the community into `id` and never reach beyond it; never leaving `id` without a link (keepLinked)
export function foldInto(adj: Adjacency, holders: Holders, id: string, isProtected: (id: string) => boolean,
  communityOf: CommunityOf, drawn: Adjacency = drawnAdjacency(adj, holders)): Map<string, string> {
  const next = new Map(holders);
  for (const n of drawn.get(id) ?? []) if (!isProtected(n) && sameCommunity(communityOf, id, n)) next.set(n, id);
  return next.size === holders.size ? next : keepLinked(adj, holders, next, id);
}

// whether folding into `id` would fold anything (the fold icon's condition)
export function canFold(adj: Adjacency, holders: Holders, id: string, isProtected: (id: string) => boolean,
  communityOf: CommunityOf, drawn: Adjacency): boolean {
  const ring = (drawn.get(id) ?? []).filter((n) => !isProtected(n) && sameCommunity(communityOf, id, n));
  return ring.length > 1 || (ring.length === 1 && foldInto(adj, holders, id, isProtected, communityOf, drawn).size > holders.size);
}

// fold the shown `members` of one community into `target`, ring by ring: a breadth-first walk from `target` over links
// between members puts each member under the member it was reached from; a member it cannot reach that way goes
// straight under `target`. Protected members stay shown (the walk still passes through them); `target` keeps a link.
export function foldCommunity(adj: Adjacency, holders: Holders, members: readonly string[], target: string, isProtected: (id: string) => boolean): Map<string, string> {
  const next = new Map(holders);
  ringFold(adj, next, members, target, isProtected);
  return keepLinked(adj, holders, next, target);
}

// foldCommunity's walk, writing into `holders` in place: returns the members it folded
function ringFold(adj: Adjacency, holders: Map<string, string>, members: readonly string[], target: string, isProtected: (id: string) => boolean): string[] {
  const inside = new Set(members.filter((m) => !holders.has(m))), folded: string[] = [];
  const reached = new Set([target]), queue = [target];
  for (let k = 0; k < queue.length; k++) {
    const v = queue[k];
    for (const u of adj.get(v) ?? []) if (inside.has(u) && !reached.has(u)) {
      reached.add(u); queue.push(u);
      if (!isProtected(u)) { holders.set(u, v); folded.push(u); }
    }
  }
  for (const m of inside) if (!reached.has(m) && m !== target && !isProtected(m)) { holders.set(m, target); folded.push(m); }
  return folded;
}

// memoised shownRoot over many lookups
const rootLookup = (holders: Holders) => {
  const root = new Map<string, string>();
  return (id: string) => { let r = root.get(id); if (r === undefined) { r = shownRoot(holders, id); root.set(id, r); } return r; };
};

// the links each shown node HOLDS: every link with an end in it or in a node folded under it, counted once per shown
// node (a link inside one holder's fold counts once). With nothing folded this is each node's link count.
export function linksHeld(links: readonly { source: string; target: string }[], holders: Holders): Map<string, number> {
  const rootOf = rootLookup(holders), out = new Map<string, number>();
  for (const l of links) {
    const a = rootOf(l.source), b = rootOf(l.target);
    out.set(a, (out.get(a) ?? 0) + 1);
    if (b !== a) out.set(b, (out.get(b) ?? 0) + 1);
  }
  return out;
}

// the links to draw: each link between the shown nodes holding its two ends (a folded end is drawn at its holder);
// one link per pair of shown nodes, none from a node to itself
export function linksBetweenShown<L extends { source: string; target: string }>(links: readonly L[], holders: Holders): L[] {
  if (!holders.size) return [...links];
  const rootOf = rootLookup(holders);
  const seen = new Set<string>(), out: L[] = [];
  for (const l of links) {
    const a = rootOf(l.source), b = rootOf(l.target);
    if (a === b) continue;
    const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a === l.source && b === l.target ? l : { ...l, source: a, target: b });
  }
  return out;
}
