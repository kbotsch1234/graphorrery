// model/neighbourhood — walking the graph model: each node's links grouped by relation and direction (the inspector),
// and the n-hop neighbourhood of a set of seed nodes (the focus). Links are treated as undirected for the walk; the
// inspector keeps their direction. React-free.
import type { CodeLink, GraphModel } from "./graphifyModel";

export interface NodeLinks {
  // relation → the links of that relation, outgoing (this node is the source) and incoming
  byRelation: { relation: string; out: CodeLink[]; in: CodeLink[] }[];
  total: number;
}

export interface Neighbourhood {
  adjacency: ReadonlyMap<string, readonly string[]>;
  linksOf: ReadonlyMap<string, readonly CodeLink[]>;
}

export function buildNeighbourhood(model: GraphModel): Neighbourhood {
  const adjacency = new Map<string, string[]>(), linksOf = new Map<string, CodeLink[]>();
  const push = <T,>(m: Map<string, T[]>, k: string, v: T) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
  for (const l of model.links) {
    push(linksOf, l.source, l);
    if (l.target === l.source) continue;
    push(linksOf, l.target, l);
    push(adjacency, l.source, l.target);
    push(adjacency, l.target, l.source);
  }
  return { adjacency, linksOf };
}

export function linksByRelation(nb: Neighbourhood, id: string): NodeLinks {
  const groups = new Map<string, { relation: string; out: CodeLink[]; in: CodeLink[] }>();
  const links = nb.linksOf.get(id) ?? [];
  for (const l of links) {
    const g = groups.get(l.relation) ?? { relation: l.relation, out: [], in: [] };
    (l.source === id ? g.out : g.in).push(l);
    groups.set(l.relation, g);
  }
  const byRelation = [...groups.values()].sort((a, b) => (b.out.length + b.in.length) - (a.out.length + a.in.length) || a.relation.localeCompare(b.relation));
  return { byRelation, total: links.length };
}

// every node within `depth` hops of any seed (seeds included)
export function nHop(nb: Neighbourhood, seeds: Iterable<string>, depth: number): Set<string> {
  const out = new Set(seeds);
  let frontier = [...out];
  for (let h = 0; h < depth && frontier.length; h++) {
    const next: string[] = [];
    for (const id of frontier) for (const m of nb.adjacency.get(id) ?? []) if (!out.has(m)) { out.add(m); next.push(m); }
    frontier = next;
  }
  return out;
}
