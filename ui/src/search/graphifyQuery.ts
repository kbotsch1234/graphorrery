// search/graphifyQuery — a port of graphify's `graphify query` (graphify 0.9.23, graphify/serve.py: _query_terms,
// _compute_idf, _score_query, _pick_seeds, the context filters, _bfs / _dfs and _subgraph_to_text; MIT, © 2026 Safi
// Shamsi — see THIRD-PARTY-NOTICES.md). It runs over graph.json exactly as the CLI loads it (an undirected graph built
// from the node-link data, neighbours in link order) so the same question finds the same seeds and the same subgraph;
// a parity script checks this against graphify itself. Keyword search, not language understanding: the question is
// split into words, filler words dropped, nodes scored by IDF-weighted exact > prefix > substring label matches (plus
// source-path matches), the top-scoring seeds picked, then a BFS or DFS to `depth` (not expanding through hub nodes).
// Differences: no token budget (the viewer shows the whole subgraph; `toText` can still render graphify's text);
// Chinese terms use graphify's no-jieba fallback (character pairs). React-free.

type Attrs = Record<string, unknown>;

// ---- the graph, as networkx's node_link_graph builds it ----
export interface QueryGraph {
  ids: string[];                                   // node insertion order
  attrs: Map<string, Attrs>;
  adj: Map<string, Map<string, Attrs>>;            // neighbour -> edge attributes, in insertion order
  idf: Map<string, number>;                        // per-term IDF cache (graph lifetime)
}

const ensureNode = (g: QueryGraph, id: string, a?: Attrs) => {
  const cur = g.attrs.get(id);
  if (cur) { if (a) Object.assign(cur, a); return; }
  g.ids.push(id); g.attrs.set(id, { ...(a ?? {}) }); g.adj.set(id, new Map());
};
const addEdge = (g: QueryGraph, u: string, v: string, a: Attrs) => {
  ensureNode(g, u); ensureNode(g, v);
  const cur = g.adj.get(u)!.get(v);
  if (cur) { Object.assign(cur, a); return; }
  const data = { ...a };
  g.adj.get(u)!.set(v, data);
  g.adj.get(v)!.set(u, data);
};

export function buildQueryGraph(raw: { nodes: Attrs[]; links: Attrs[] }): QueryGraph {
  const g: QueryGraph = { ids: [], attrs: new Map(), adj: new Map(), idf: new Map() };
  for (const n of raw.nodes) { const { id, ...rest } = n; ensureNode(g, String(id), rest); }
  for (const l of raw.links) { const { source, target, ...rest } = l; addEdge(g, String(source), String(target), rest); }
  return g;
}

const degree = (g: QueryGraph, n: string): number => { const a = g.adj.get(n); return a ? a.size + (a.has(n) ? 1 : 0) : 0; };

// ---- text helpers (Python semantics) ----
const stripDiacritics = (t: unknown): string => (t == null ? "" : String(t)).normalize("NFKD").replace(/\p{Mn}/gu, "");
const WORD = /[\p{L}\p{N}_]+/gu;                                     // Python's \w
const searchTokens = (t: unknown): string[] => stripDiacritics(t).toLowerCase().match(WORD) ?? [];
const hasChinese = (t: string) => [...t].some((c) => c >= "一" && c <= "鿿");
const isSearchable = (t: string) => (/^[a-z]+$/.test(t) ? t.length > 2 : true);
const pyLen = (s: string) => Array.from(s).length;
const pyStr = (v: unknown): string => (v === null || v === undefined ? "None" : typeof v === "boolean" ? (v ? "True" : "False") : String(v));
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const get = (a: Attrs, k: string, dflt: unknown) => (k in a ? a[k] : dflt);
const normLabel = (a: Attrs) => (typeof a.norm_label === "string" && a.norm_label ? a.norm_label : stripDiacritics(a.label ?? "").toLowerCase());

const STOPWORDS = new Set([
  "how", "what", "why", "when", "where", "which", "who", "whom", "whose", "does", "did", "is", "are", "was", "were", "be", "been", "being",
  "can", "could", "should", "would", "will", "shall", "may", "might", "must", "has", "have", "had", "the", "and", "but", "not", "for", "from",
  "with", "without", "into", "onto", "off", "that", "this", "these", "those", "there", "here", "its", "their", "them", "they", "about", "any",
  "all", "some", "work", "works", "working",
  "der", "die", "das", "den", "dem", "ein", "eine", "und", "oder", "nicht", "wie", "wer", "wann", "wo", "warum", "wieso", "welche", "welcher",
  "welches", "ist", "sind", "wird", "wurde", "hat", "haben", "kann", "koennen", "können", "soll", "muss", "sich", "bei", "mit", "von", "fuer",
  "für", "ueber", "über", "nach", "aus", "gibt", "es", "funktioniert", "geaendert", "geändert", "aendert", "ändert",
  "pourquoi", "quand", "quel", "quelle", "quels", "quelles", "quoi", "qui", "que", "est", "sont", "fonctionne", "cette", "dans", "avec", "où",
  "cómo", "como", "qué", "cuál", "cuáles", "cuándo", "dónde", "donde", "porque", "por", "para", "funciona", "está", "están", "hay",
  "qual", "quais", "quando", "onde", "são", "estão", "tem", "uma", "não",
  "perché", "cosa", "quale", "quali", "dove", "funziona", "sono", "che", "della",
]);

function segmentChinese(t: string): string[] {
  const c = Array.from(t);
  const segs = c.length > 1 ? c.slice(0, -1).map((_, i) => c[i] + c[i + 1]) : [t];
  if (c.length > 1 && !segs.includes(t)) segs.push(t);
  return segs;
}

export function queryTerms(question: string): string[] {
  const terms: string[] = [];
  for (const raw of question.split(/\s+/).filter(Boolean)) {
    if (hasChinese(raw)) { for (const s of segmentChinese(raw.toLowerCase().trim())) { const x = s.trim(); if (x && isSearchable(x)) terms.push(x); } }
    else for (const tok of raw.toLowerCase().match(WORD) ?? []) if (isSearchable(tok)) terms.push(tok);
  }
  const content = terms.filter((t) => !STOPWORDS.has(t));
  return content.length ? content : terms;
}

// ---- scoring ----
const EXACT = 1000, PREFIX = 100, SUBSTRING = 1, SOURCE = 0.5;

function computeIdf(g: QueryGraph, terms: string[]): Map<string, number> {
  const N = g.ids.length || 1;
  const missing = terms.filter((t) => !g.idf.has(t));
  if (missing.length) {
    const df = new Map(missing.map((t) => [t, 0]));
    for (const id of g.ids) { const nl = normLabel(g.attrs.get(id)!).toLowerCase(); for (const t of missing) if (nl.includes(t)) df.set(t, df.get(t)! + 1); }
    for (const t of missing) g.idf.set(t, Math.log(1 + N / (1 + df.get(t)!)));
  }
  return new Map(terms.map((t) => [t, g.idf.get(t) ?? Math.log(1 + N)]));
}

const rstripParens = (s: string) => s.replace(/[()]+$/, "");
type Key = [number, number, number, string];
const keyLess = (a: Key, b: Key) => a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] < b[1] : a[2] !== b[2] ? a[2] < b[2] : a[3] < b[3];

export function scoreQuery(g: QueryGraph, terms: string[]): { ranked: [number, string][]; bestSeedByTerm: Map<string, string> } {
  const normTerms = [...new Set(terms.flatMap((t) => searchTokens(t)))];
  const nTerms = normTerms.length;
  const idf = computeIdf(g, normTerms);
  const joined = normTerms.join(" ");
  const joinedW = normTerms.length ? Math.max(...normTerms.map((t) => idf.get(t) ?? 1)) : 1;
  const scored: [number, string][] = [];
  const best = new Map<string, [Key, string]>();
  for (const nid of g.ids) {
    const d = g.attrs.get(nid)!;
    const nl = normLabel(d), bare = rstripParens(nl);
    const labelTokens = searchTokens(d.label ?? "").join(" ");
    const source = String(d.source_file ?? "").toLowerCase();
    const nidLower = nid.toLowerCase();
    let score = 0;
    if (joined) {
      if ([nl, bare, labelTokens, nidLower].includes(joined)) score += EXACT * 10 * joinedW;
      else if (nl.startsWith(joined) || bare.startsWith(joined) || labelTokens.startsWith(joined)) score += PREFIX * 10 * joinedW;
    }
    let matched = 0, tiered = 0;
    for (const t of normTerms) {
      const w = idf.get(t) ?? 1;
      let tier = 0, substr = 0, src = 0;
      if (t === nl || t === bare) { tier = EXACT * w; matched += 1; }
      else if (nl.startsWith(t) || bare.startsWith(t)) { tier = PREFIX * w; matched += 1; }
      else if (nl.includes(t)) { substr = SUBSTRING * w; score += substr; matched += 1; }
      if (source.includes(t)) { src = SOURCE * w; score += src; }
      tiered += tier;
      let single = [nl, bare, labelTokens, nidLower].includes(t) ? EXACT * 10 * w
        : nl.startsWith(t) || bare.startsWith(t) || labelTokens.startsWith(t) ? PREFIX * 10 * w : 0;
      single += tier + substr + src;
      if (single > 0) {
        const key: Key = [-single, -degree(g, nid), pyLen(String(d.label || nid)), nid];
        const cur = best.get(t);
        if (!cur || keyLess(key, cur[0])) best.set(t, [key, nid]);
      }
    }
    if (tiered) score += tiered * (matched / nTerms) ** 2;
    if (score > 0) scored.push([score, nid]);
  }
  const lab = (nid: string) => pyLen(String(g.attrs.get(nid)!.label || nid));
  scored.sort((a, b) => b[0] - a[0] || lab(a[1]) - lab(b[1]) || cmp(a[1], b[1]));
  return { ranked: scored, bestSeedByTerm: new Map([...best].map(([t, [, nid]]) => [t, nid])) };
}

export function pickSeeds(g: QueryGraph, scored: [number, string][], bestSeedByTerm: Map<string, string>, maxK = 3, gapRatio = 0.2): string[] {
  if (!scored.length) return [];
  const key = (nid: string) => normLabel(g.attrs.get(nid)!) || nid;
  const top = scored[0][0], seeds: string[] = [], seen = new Set<string>();
  for (const [score, nid] of scored) {
    if (seeds.length >= maxK) break;
    if (seeds.length && score < top * gapRatio) break;
    const k = key(nid);
    if (seen.has(k)) continue;
    seen.add(k); seeds.push(nid);
  }
  for (const term of [...bestSeedByTerm.keys()].sort(cmp)) {
    const nid = bestSeedByTerm.get(term)!, k = key(nid);
    if (!seeds.includes(nid) && !seen.has(k)) { seen.add(k); seeds.push(nid); }
  }
  return seeds;
}

// ---- context filters (graphify's link `context`: call, import, field, …) ----
const CONTEXT_HINTS: [string, string[]][] = [
  ["call", ["call", "calls", "called", "invoke", "invokes", "invoked"]],
  ["import", ["import", "imports", "imported", "module", "modules"]],
  ["field", ["field", "fields", "member", "members", "property", "properties"]],
  ["parameter_type", ["parameter", "parameters", "param", "params", "argument", "arguments"]],
  ["return_type", ["return", "returns", "returned"]],
  ["generic_arg", ["generic", "generics", "template", "templates"]],
];
const CONTEXT_ALIASES: Record<string, string> = {
  param: "parameter_type", params: "parameter_type", parameter: "parameter_type", parameters: "parameter_type", argument: "parameter_type",
  arguments: "parameter_type", arg: "parameter_type", args: "parameter_type", return: "return_type", returns: "return_type",
  returned: "return_type", generic: "generic_arg", generics: "generic_arg", template: "generic_arg", templates: "generic_arg",
  annotation: "attribute", annotations: "attribute", decorator: "attribute", decorators: "attribute", calls: "call", called: "call",
  invoke: "call", invocation: "call", fields: "field", property: "field", properties: "field", member: "field", members: "field",
  imports: "import", imported: "import", module: "import", modules: "import", exports: "export", exported: "export",
};
// for each context graphify would infer from the question, the word in it that triggered it
export function contextHintWords(question: string): { context: string; word: string }[] {
  const words = question.replace(/\?/g, " ").replace(/,/g, " ").split(/\s+/).filter(Boolean).map((t) => stripDiacritics(t).toLowerCase());
  return CONTEXT_HINTS.flatMap(([c, hints]) => { const w = words.find((x) => hints.includes(x)); return w ? [{ context: c, word: w }] : []; });
}
export function normalizeContexts(filters: readonly string[]): string[] {
  const out: string[] = [];
  for (const v of filters) { const k0 = stripDiacritics(v).trim().toLowerCase(); if (!k0) continue; const k = CONTEXT_ALIASES[k0] ?? k0; if (!out.includes(k)) out.push(k); }
  return out;
}
export function resolveContexts(question: string, explicit: readonly string[]): { filters: string[]; source: "explicit" | "heuristic" | null } {
  const n = normalizeContexts(explicit);
  if (n.length) return { filters: n, source: "explicit" };
  const words = new Set(question.replace(/\?/g, " ").replace(/,/g, " ").split(/\s+/).filter(Boolean).map((t) => stripDiacritics(t).toLowerCase()));
  const inferred = CONTEXT_HINTS.filter(([, hints]) => hints.some((h) => words.has(h))).map(([c]) => c);
  return inferred.length ? { filters: inferred, source: "heuristic" } : { filters: [], source: null };
}
// the graph with only the links whose context is in `filters` (edges added in networkx's G.edges() order)
function filterByContext(g: QueryGraph, filters: string[]): QueryGraph {
  if (!filters.length) return g;
  const keep = new Set(filters);
  const h: QueryGraph = { ids: [...g.ids], attrs: g.attrs, adj: new Map(g.ids.map((id) => [id, new Map()])), idf: g.idf };
  const seen = new Set<string>();
  for (const n of g.ids) {
    for (const [nbr, data] of g.adj.get(n)!) {
      if (seen.has(nbr)) continue;
      if (keep.has(data.context as string)) { h.adj.get(n)!.set(nbr, data); h.adj.get(nbr)!.set(n, data); }
    }
    seen.add(n);
  }
  return h;
}

// ---- traversal ----
function hubThreshold(g: QueryGraph): number {
  const deg = g.ids.map((n) => degree(g, n)).sort((a, b) => a - b);
  return deg.length ? Math.max(50, deg[Math.floor(deg.length * 0.99)]) : 50;
}
function bfs(g: QueryGraph, start: string[], depth: number): { nodes: Set<string>; edges: [string, string][] } {
  const hub = hubThreshold(g), seeds = new Set(start), visited = new Set(start), edges: [string, string][] = [];
  let frontier = new Set(start);
  for (let i = 0; i < depth; i++) {
    const next = new Set<string>();
    for (const n of frontier) {
      if (!seeds.has(n) && degree(g, n) >= hub) continue;
      for (const nb of g.adj.get(n)!.keys()) if (!visited.has(nb)) { next.add(nb); edges.push([n, nb]); }
    }
    for (const v of next) visited.add(v);
    frontier = next;
  }
  return { nodes: visited, edges };
}
function dfs(g: QueryGraph, start: string[], depth: number): { nodes: Set<string>; edges: [string, string][] } {
  const hub = hubThreshold(g), seeds = new Set(start), visited = new Set<string>(), edges: [string, string][] = [];
  const stack: [string, number][] = [...start].reverse().map((n) => [n, 0]);
  while (stack.length) {
    const [node, d] = stack.pop()!;
    if (visited.has(node) || d > depth) continue;
    visited.add(node);
    if (!seeds.has(node) && degree(g, node) >= hub) continue;
    for (const nb of g.adj.get(node)!.keys()) if (!visited.has(nb)) { stack.push([nb, d + 1]); edges.push([node, nb]); }
  }
  return { nodes: visited, edges };
}

// ---- the whole query ----
export interface QueryOptions { mode: "bfs" | "dfs"; depth: number; contexts: readonly string[] }
export interface QueryResult {
  terms: string[];
  seeds: string[];
  contexts: string[]; contextSource: "explicit" | "heuristic" | null;
  nodes: string[];                                 // seeds first, then by hops from the seeds, busiest first (graphify's order)
  hops: Map<string, number>;                       // hop distance from the nearest seed
  edges: [string, string][];
  traversal: QueryGraph;
}

export function runQuery(g: QueryGraph, question: string, opt: QueryOptions): QueryResult | null {
  const terms = queryTerms(question);
  const qs = scoreQuery(g, terms);
  const seeds = pickSeeds(g, qs.ranked, qs.bestSeedByTerm);
  if (!seeds.length) return null;
  const { filters, source } = resolveContexts(question, opt.contexts);
  const t = filterByContext(g, filters);
  const { nodes, edges } = opt.mode === "dfs" ? dfs(t, seeds, opt.depth) : bfs(t, seeds, opt.depth);
  const seedHits = seeds.filter((n) => nodes.has(n));
  const hops = new Map<string, number>(seedHits.map((n) => [n, 0]));
  let frontier = seedHits, hop = 0;
  while (frontier.length) {
    hop += 1;
    const nxt: string[] = [];
    for (const n of frontier) for (const nb of t.adj.get(n)!.keys()) if (nodes.has(nb) && !hops.has(nb)) { hops.set(nb, hop); nxt.push(nb); }
    frontier = nxt;
  }
  const seedSet = new Set(seeds), FAR = 1 << 30;
  const rest = [...nodes].filter((n) => !seedSet.has(n))
    .sort((a, b) => (hops.get(a) ?? FAR) - (hops.get(b) ?? FAR) || degree(t, b) - degree(t, a) || cmp(a, b));
  // the subgraph's edges: both ends reached (a DFS also records edges to nodes it pushed past the depth)
  const inside = edges.filter(([u, v]) => nodes.has(u) && nodes.has(v));
  return { terms, seeds, contexts: filters, contextSource: source, nodes: [...seedHits, ...rest], hops, edges: inside, traversal: t };
}

// ---- graphify's text rendering of a result (the CLI's output, without a token budget) ----
const sanitize = (v: unknown): string => { const s = (v == null ? "" : String(v)).replace(/[\x00-\x1f\x7f]/g, ""); const c = Array.from(s); return c.length > 256 ? c.slice(0, 256).join("") : s; };
const pyRepr = (s: string): string => {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  return q + s.replace(/\\/g, "\\\\").replace(new RegExp(q, "g"), `\\${q}`).replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t") + q;
};

export function toText(g: QueryGraph, r: QueryResult, mode: "bfs" | "dfs", depth: number): string {
  const t = r.traversal;
  const header = [`Traversal: ${mode.toUpperCase()} depth=${depth}`,
    `Start: [${r.seeds.map((n) => { const v = get(g.attrs.get(n)!, "label", n); return v == null ? "None" : pyRepr(String(v)); }).join(", ")}]`];
  if (r.contexts.length) header.push(`Context: ${r.contexts.join(", ")} (${r.contextSource})`);
  header.push(`${r.nodes.length} nodes found`);
  const lines: string[] = [];
  for (const nid of r.nodes) {
    const d = t.attrs.get(nid)!;
    lines.push(`NODE ${sanitize(get(d, "label", nid))} [src=${sanitize(pyStr(get(d, "source_file", "")))} loc=${sanitize(pyStr(get(d, "source_location", "")))} community=${sanitize(pyStr(d.community_name || get(d, "community", "")))}]`);
  }
  for (const [u, v] of r.edges) {
    const d = t.adj.get(u)!.get(v)!;
    const ctx = d.context ? ` context=${sanitize(pyStr(d.context))}` : "";
    const loc = d.source_location ? String(d.source_location) : "";
    const at = loc ? ` at=${sanitize(String(d.source_file || ""))}:${sanitize(loc)}` : "";
    lines.push(`EDGE ${sanitize(get(t.attrs.get(u)!, "label", u))} --${sanitize(pyStr(get(d, "relation", "")))} [${sanitize(pyStr(get(d, "confidence", "")))}${ctx}]--> ${sanitize(get(t.attrs.get(v)!, "label", v))}${at}`);
  }
  return `${header.join(" | ")}\n\n${lines.join("\n")}`;
}
