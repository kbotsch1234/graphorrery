// cypher/cypherClient — the page side of the dev server's /__cypher (devServer/cypherEngine): run a Cypher query, run one
// of the bundled graph algorithms, find the shortest paths between two nodes, and build the editor's autocomplete
// vocabulary from the engine's own catalogue
// (show_tables / table_info / show_functions, plus the values of each STRING property that has only a few), so a schema
// change reaches the editor with no edit here. React-free.

import { cypherString } from "./cypherBuilder";

export type Row = Record<string, unknown>;
export interface QueryResult { columns: string[]; rows: Row[]; ms: number; total?: number; truncated?: boolean }
export interface AlgoResult { rows: { id: string; value: number }[]; ms: number }
// a property as the Schema and the autocomplete see it: for a STRING with few distinct values, every value (`values`,
// sorted, for the autocomplete) with its row count (`counts`, most rows first); else how many distinct values it has; a
// number's range; and how many rows have no value
export interface VocabProperty {
  name: string; type: string; primaryKey?: boolean;
  values?: string[]; counts?: { value: string; n: number }[];
  distinct?: number; range?: [number, number]; nulls?: number;
}
export interface VocabFunction { name: string; kind: "table" | "scalar"; signature?: string; callSuffix?: string }
export interface Vocabulary {
  nodeLabels: string[]; relLabels: string[];
  properties: Record<string, VocabProperty[]>;
  connections: Record<string, { from: string; to: string }[]>;   // a link table's endpoint node tables
  functions: VocabFunction[];
}

// the algorithms the dev server runs over the whole graph (every CodeNode, every LINK); a partition puts each node in a
// group, a score ranks the nodes
export const ALGORITHMS = [
  { name: "louvain", label: "Louvain communities", kind: "partition", noun: "community", summary: "Groups that link densely inside and sparsely between (modularity)." },
  { name: "page_rank", label: "PageRank", kind: "score", noun: "rank", summary: "How central a node is: linked from nodes that are themselves linked to." },
  { name: "components", label: "Connected components", kind: "partition", noun: "component", summary: "Groups of nodes that reach each other through any links." },
  { name: "k_core", label: "k-core", kind: "partition", noun: "k", summary: "The largest k such that the node sits in a subgraph where every node has at least k links." },
] as const;
export type AlgorithmName = (typeof ALGORITHMS)[number]["name"];

// a STRING property's values are offered by the autocomplete only when it has at most this many distinct values
const VOCAB_VALUE_CAP = 64;

async function post<T>(body: object): Promise<T & { ms: number }> {
  const t = performance.now();
  const r = await fetch("/__cypher", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return { ...j, ms: performance.now() - t };
}
// the limits the dev server enforces (Settings → Performance); without them it uses its own defaults
export interface CypherLimits { maxRows?: number; timeoutS?: number }
export const runQuery = (query: string, limits: CypherLimits = {}) =>
  post<{ columns: string[]; rows: Row[]; total?: number; truncated?: boolean }>({ query, ...limits });
export const runAlgorithm = (algorithm: AlgorithmName, limits: CypherLimits = {}) =>
  post<{ rows: { id: string; value: number }[] }>({ algorithm, timeoutS: limits.timeoutS });

const q = cypherString;

// SHORTEST PATHS between two nodes, links followed either way: every route of the shortest length (Ladybug's ALL
// SHORTEST; 30 hops is its variable-length default), each as its node ids in order and, per step, the link's direction
// from that node ('→' it points out, '←' it points in) and relation. The routes count against the row limit. The two
// ends must differ (the engine does not return on a node to itself).
export interface PathRoute { ids: string[]; links: string[] }
export async function shortestPaths(from: string, to: string, limits: CypherLimits = {}) {
  if (from === to) throw new Error("pick two different nodes");
  const r = await runQuery(
    `MATCH p = (a:CodeNode)-[:LINK* ALL SHORTEST 1..30]-(b:CodeNode) WHERE a.id = ${q(from)} AND b.id = ${q(to)} ` +
    "WITH nodes(p) AS ns, rels(p) AS rs RETURN properties(ns, 'id') AS ids, " +
    "list_transform(range(1, size(rs)), i -> CASE WHEN struct_extract(list_extract(rs, i), '_src') = id(list_extract(ns, i)) " +
    "THEN '→ ' ELSE '← ' END + struct_extract(list_extract(rs, i), 'relation')) AS links", limits);
  const routes: PathRoute[] = r.rows.map((row) => ({ ids: (row.ids as unknown[]).map(String), links: (row.links as unknown[]).map(String) }));
  return { routes, ms: r.ms, total: r.total ?? routes.length, truncated: !!r.truncated };
}

export async function loadVocabulary(): Promise<Vocabulary> {
  const tables = (await runQuery("CALL show_tables() RETURN *")).rows;
  const properties: Record<string, VocabProperty[]> = {};
  const connections: Record<string, { from: string; to: string }[]> = {};
  const nodeLabels: string[] = [], relLabels: string[] = [];
  for (const t of tables) {
    const name = String(t.name ?? ""); if (!name) continue;
    const rel = String(t.type ?? "").toUpperCase().includes("REL");
    (rel ? relLabels : nodeLabels).push(name);
    if (rel) connections[name] = (await runQuery(`CALL show_connection(${q(name)}) RETURN *`)).rows
      .map((c) => ({ from: String(c["source table name"] ?? ""), to: String(c["destination table name"] ?? "") }));
    const pattern = rel ? `()-[x:${name}]->()` : `(x:${name})`;
    const props: VocabProperty[] = [];
    for (const c of (await runQuery(`CALL table_info(${q(name)}) RETURN *`)).rows) {
      const p: VocabProperty = { name: String(c.name ?? ""), type: String(c.type ?? ""), ...(c["primary key"] === true ? { primaryKey: true } : {}) };
      if (!p.name || p.name.startsWith("_")) continue;
      const x = `x.${p.name}`, type = p.type.toUpperCase();
      const stats = (await runQuery(`MATCH ${pattern} RETURN count(DISTINCT ${x}) AS d, count(*) - count(${x}) AS nulls` +
        (/INT|DOUBLE|FLOAT|DECIMAL|SERIAL/.test(type) ? `, min(${x}) AS lo, max(${x}) AS hi` : ""))).rows[0] ?? {};
      p.distinct = Number(stats.d ?? 0);
      if (Number(stats.nulls)) p.nulls = Number(stats.nulls);
      if (stats.lo != null && stats.hi != null) p.range = [Number(stats.lo), Number(stats.hi)];
      if (type === "STRING" && p.distinct <= VOCAB_VALUE_CAP) {
        p.counts = (await runQuery(`MATCH ${pattern} WHERE ${x} IS NOT NULL AND ${x} <> '' RETURN ${x} AS v, count(*) AS n ORDER BY n DESC, v`)).rows
          .map((r) => ({ value: String(r.v), n: Number(r.n) }));
        p.values = p.counts.map((c) => c.value).sort();
      }
      props.push(p);
    }
    properties[name] = props;
  }
  // the function catalogue: a TABLE function is CALL-able (bare when STANDALONE, else it needs a RETURN clause); COPY and
  // internal ("_") ones are not offered; one entry per name
  const seen = new Map<string, VocabFunction>();
  for (const r of (await runQuery("CALL show_functions() RETURN *")).rows) {
    const name = String(r.name ?? ""), type = String(r.type ?? "").toUpperCase();
    if (!name || name.startsWith("_") || seen.has(name) || type.includes("COPY")) continue;
    const table = type.includes("TABLE");
    seen.set(name, { name, kind: table ? "table" : "scalar", ...(r.signature ? { signature: String(r.signature) } : {}),
      ...(table && !type.includes("STANDALONE") ? { callSuffix: " RETURN *" } : {}) });
  }
  return { nodeLabels, relLabels, properties, connections, functions: [...seen.values()] };
}

// the graph node ids a result holds: a returned node (a value with `_label` and `id`), or a plain value that is a node
// id; lists and paths are searched through. `isNode` says whether an id is in the graph. A COMMUNITY in a row stands for
// its members (`communityMembers` maps a value to them, or null): a cell whose text is a community's name, under any
// column name (aliases included), or a number in a column whose name contains "community".
export function nodeIdsIn(rows: Row[], isNode: (id: string) => boolean,
  communityMembers?: (value: unknown) => readonly string[] | null): string[] {
  const out = new Set<string>();
  if (communityMembers) for (const r of rows) for (const [k, v] of Object.entries(r)) {
    if (typeof v === "string" || (typeof v === "number" && k.toLowerCase().includes("community"))) communityMembers(v)?.forEach((id) => out.add(id));
  }
  const visit = (v: unknown) => {
    if (typeof v === "string") { if (isNode(v)) out.add(v); return; }
    if (Array.isArray(v)) { v.forEach(visit); return; }
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if ("_src" in o && "_dst" in o) return;   // a link
    if ("_label" in o && typeof o.id === "string") { if (isNode(o.id)) out.add(o.id); return; }
    for (const x of Object.values(o)) visit(x);
  };
  for (const r of rows) for (const v of Object.values(r)) visit(v);
  return [...out];
}
