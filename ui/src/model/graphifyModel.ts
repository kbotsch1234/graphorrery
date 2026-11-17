// model/graphifyModel — the ONE adapter from graphify's graph.json (networkx node-link: nodes, links, hyperedges) to
// GraphOrrery's viewer model. Every panel reads this model, never the raw JSON, so a graphify format change is one file.
// Read-only: graphify makes the graph; this only reads it. A malformed file throws (shown to the user); links naming a
// node that is not in the file are counted in `danglingLinks`, never dropped silently. React-free.

export interface CodeNode {
  id: string;
  label: string;
  fileType: string;            // graphify's file_type (code, document, …)
  sourceFile: string | null;   // repo-relative path
  line: number | null;         // from source_location "L<n>"
  community: number | null;
  communityName: string | null;
}
export interface CodeLink {
  source: string;
  target: string;
  relation: string;            // contains, calls, imports, …
  confidence: string;          // EXTRACTED / INFERRED / …
  weight: number;
}
export interface Community { id: number; name: string; size: number }
export interface GraphModel {
  nodes: CodeNode[];
  links: CodeLink[];
  communities: Community[];    // sorted by size, largest first
  relations: string[];         // distinct link relations, sorted
  hyperedgeCount: number;
  danglingLinks: number;       // links whose source or target is not a node in the file
  builtAtCommit: string | null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function toGraphModel(raw: unknown): GraphModel {
  if (!raw || typeof raw !== "object") throw new Error("graph.json is not a JSON object");
  const g = raw as Record<string, unknown>;
  const rawNodes = g.nodes, rawLinks = g.links ?? g.edges;
  if (!Array.isArray(rawNodes)) throw new Error("graph.json has no `nodes` array");
  if (!Array.isArray(rawLinks)) throw new Error("graph.json has no `links` (or `edges`) array");

  const nodes: CodeNode[] = [];
  const ids = new Set<string>();
  for (const n of rawNodes as Record<string, unknown>[]) {
    const id = str(n?.id);
    if (!id) throw new Error("a node in graph.json has no string `id`");
    if (ids.has(id)) continue;
    ids.add(id);
    const loc = str(n.source_location);
    const line = loc ? Number(/^L(\d+)/.exec(loc)?.[1] ?? NaN) : NaN;
    nodes.push({
      id, label: str(n.label) ?? id, fileType: str(n.file_type) ?? "unknown",
      sourceFile: str(n.source_file), line: Number.isFinite(line) ? line : null,
      community: num(n.community), communityName: str(n.community_name),
    });
  }

  const links: CodeLink[] = [];
  let danglingLinks = 0;
  for (const l of rawLinks as Record<string, unknown>[]) {
    const source = str(l?.source), target = str(l?.target);
    if (!source || !target || !ids.has(source) || !ids.has(target)) { danglingLinks++; continue; }
    links.push({ source, target, relation: str(l.relation) ?? "related", confidence: str(l.confidence) ?? "unknown", weight: num(l.weight) ?? 1 });
  }

  const byCommunity = new Map<number, Community>();
  for (const n of nodes) {
    if (n.community == null) continue;
    const c = byCommunity.get(n.community) ?? { id: n.community, name: n.communityName ?? `community ${n.community}`, size: 0 };
    c.size++;
    byCommunity.set(n.community, c);
  }
  return {
    nodes, links,
    communities: [...byCommunity.values()].sort((a, b) => b.size - a.size || a.id - b.id),
    relations: [...new Set(links.map((l) => l.relation))].sort(),
    hyperedgeCount: Array.isArray(g.hyperedges) ? g.hyperedges.length : 0,
    danglingLinks,
    builtAtCommit: str(g.built_at_commit),
  };
}

// a node matches a label search when every typed word occurs in its label or source path (case-insensitive)
export function matchesSearch(n: CodeNode, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  const hay = `${n.label} ${n.sourceFile ?? ""}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}
