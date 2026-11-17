import { useCallback, useEffect, useMemo, useState } from "react";
import type { GraphorreryState } from "../hooks/useGraphorreryState";
import { CypherEditor } from "./CypherEditor";
import { PickTable } from "./PickTable";
import { SchemaView } from "./SchemaView";
import { ALGORITHMS, loadVocabulary, nodeIdsIn, runAlgorithm, runQuery, type AlgorithmName, type QueryResult, type Vocabulary } from "./cypherClient";

// CypherPanel — the Search view's Cypher tab: Cypher over the graph as the dev server's graph database holds it
// (devServer/cypherEngine), with autocomplete and a Schema table from the engine's own catalogue. Examples and the
// algorithms (over the whole graph) sit on the top row. Every result is a PickTable: click a row to pick its nodes in the
// graph (Ctrl adds, Shift picks a range), or Pick all in graph for the whole result — so a New note anchors them.
// The query is kept in this browser. Default-exported so the Search view loads it on first use.

const STORE = "graphorrery.cypher.query";
const MAX_ROWS = 200, MAX_GROUPS = 100, MAX_RANKED = 50;
const EXAMPLES: { label: string; query: string }[] = [
  { label: "Most-imported symbols", query: "MATCH (a:CodeNode)-[l:LINK]->(b:CodeNode)\nWHERE l.relation = 'imports'\nRETURN b AS symbol, b.source_file AS file, count(*) AS importers\nORDER BY importers DESC LIMIT 25" },
  { label: "Calls between communities", query: "MATCH (a:CodeNode)-[l:LINK]->(b:CodeNode)\nWHERE l.relation = 'calls' AND a.community <> b.community\nRETURN a.community_name AS caller, b.community_name AS callee, count(*) AS calls\nORDER BY calls DESC LIMIT 25" },
  { label: "Links graphify inferred", query: "MATCH (a:CodeNode)-[l:LINK]->(b:CodeNode)\nWHERE l.confidence <> 'EXTRACTED'\nRETURN a, l.relation AS relation, l.confidence AS confidence, l.confidence_score AS score, b\nORDER BY score LIMIT 50" },
  { label: "Nodes with no links", query: "MATCH (n:CodeNode)\nWHERE NOT EXISTS { MATCH (n)-[:LINK]-() }\nRETURN n AS node, n.source_file AS file ORDER BY file" },
];

const fmt = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(4);
  if (typeof v !== "object") return String(v);
  const o = v as Record<string, unknown>;
  if ("_src" in o && "_dst" in o) return `—${String(o.relation ?? o._label ?? "")}→`;   // a link
  if ("_label" in o && "label" in o) return String(o.label);                              // a node
  return JSON.stringify(v);
};
const numericCols = (rows: Record<string, unknown>[], cols: string[]) => cols.flatMap((c, j) => (rows.length && rows.every((r) => r[c] == null || typeof r[c] === "number") ? [j] : []));

export default function CypherPanel({ s }: { s: GraphorreryState }) {
  const [query, setQuery] = useState(() => localStorage.getItem(STORE) ?? EXAMPLES[0].query);
  const [vocab, setVocab] = useState<Vocabulary | null>(null);
  const [showSchema, setShowSchema] = useState(false);
  const [result, setResult] = useState<(QueryResult & { n: number; q: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [view, setView] = useState<"table" | "json">("table");
  const [algo, setAlgo] = useState<{ name: AlgorithmName; rows: { id: string; value: number }[]; ms: number; n: number } | null>(null);
  const [algoBusy, setAlgoBusy] = useState<AlgorithmName | null>(null);
  const [algoError, setAlgoError] = useState<string | null>(null);

  useEffect(() => { localStorage.setItem(STORE, query); }, [query]);
  // the row and time limits the dev server enforces (Settings → Performance)
  const { cypherRows, cypherTimeoutS } = s.view.performance;
  const limits = useMemo(() => ({ maxRows: cypherRows, timeoutS: cypherTimeoutS }), [cypherRows, cypherTimeoutS]);
  // the vocabulary is read once the panel opens (it also loads the graph into the engine on the first open)
  useEffect(() => { loadVocabulary().then(setVocab).catch((e) => setError(`autocomplete unavailable: ${(e as Error).message}`)); }, []);

  const run = useCallback(async () => {
    if (!query.trim()) return;
    setRunning(true); setError(null);
    try { const r = await runQuery(query, limits); setResult((p) => ({ ...r, n: (p?.n ?? 0) + 1, q: query.trim().split("\n")[0].slice(0, 60) })); }
    catch (e) { setResult(null); setError((e as Error).message); }
    finally { setRunning(false); }
  }, [query, limits]);
  const runAlgo = async (name: AlgorithmName) => {
    setAlgoBusy(name); setAlgoError(null);
    try { const r = await runAlgorithm(name, limits); setAlgo((p) => ({ name, rows: r.rows.filter((x) => s.byId.has(x.id)), ms: r.ms, n: (p?.n ?? 0) + 1 })); }
    catch (e) { setAlgo(null); setAlgoError((e as Error).message); }
    finally { setAlgoBusy(null); }
  };
  const pick = (ids: string[], label: string) => s.pickSet(ids, label, "search");
  const label = (id: string) => s.byId.get(id)?.label ?? id;

  // the query result: each row's graph nodes, and every node in it
  const isNode = useCallback((id: string) => s.byId.has(id), [s.byId]);
  // a community-column value (a community number, or its name) → the community's members
  const communityMembers = useMemo(() => {
    const byNum = new Map<number, string[]>(), byName = new Map<string, string[]>();
    const names = new Map((s.model?.communities ?? []).map((c) => [c.id, c.name] as const));
    for (const n of s.model?.nodes ?? []) {
      if (n.community == null) continue;
      (byNum.get(n.community) ?? byNum.set(n.community, []).get(n.community)!).push(n.id);
      const name = names.get(n.community);
      if (name) (byName.get(name) ?? byName.set(name, []).get(name)!).push(n.id);
    }
    return (v: unknown) => (typeof v === "number" ? byNum.get(v) ?? null : typeof v === "string" ? byName.get(v) ?? null : null);
  }, [s.model]);
  const shown = useMemo(() => (result ? result.rows.slice(0, MAX_ROWS) : []), [result]);
  const rowNodes = useMemo(() => shown.map((r) => nodeIdsIn([r], isNode, communityMembers)), [shown, isNode, communityMembers]);
  const allIds = useMemo(() => (result ? nodeIdsIn(result.rows, isNode, communityMembers) : []), [result, isNode, communityMembers]);

  // the algorithm result: a partition's groups (largest first), or a score's top nodes
  const spec = algo ? ALGORITHMS.find((a) => a.name === algo.name)! : null;
  const groups = useMemo(() => (algo && spec?.kind === "partition" ? [...algo.rows.reduce((m, r) => {
    const l = m.get(r.value) ?? []; l.push(r.id); return m.set(r.value, l);
  }, new Map<number, string[]>())].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]).slice(0, MAX_GROUPS) : []), [algo, spec]);
  const ranked = useMemo(() => (algo && spec?.kind === "score" ? [...algo.rows].sort((a, b) => b.value - a.value).slice(0, MAX_RANKED) : []), [algo, spec]);

  return (
    <div className="go-cypher">
      <div className="go-row">
        <select aria-label="example queries" value="" onChange={(e) => { const x = EXAMPLES.find((q) => q.label === e.target.value); if (x) setQuery(x.query); }}>
          <option value="">Examples…</option>
          {EXAMPLES.map((x) => <option key={x.label} value={x.label}>{x.label}</option>)}
        </select>
        {ALGORITHMS.map((a) => (
          <button key={a.name} type="button" disabled={!!algoBusy} aria-pressed={algo?.name === a.name} title={`${a.summary} Runs over the whole graph.`} onClick={() => void runAlgo(a.name)}>
            {algoBusy === a.name ? `${a.label}…` : a.label}</button>
        ))}
        <button type="button" aria-pressed={showSchema} disabled={!vocab} onClick={() => setShowSchema((v) => !v)}
          title="The tables, links and properties to write queries against">Schema</button>
      </div>
      {showSchema && vocab && <SchemaView vocab={vocab} />}
      <CypherEditor value={query} onChange={setQuery} onRun={() => void run()} vocabulary={vocab} />
      <div className="go-row">
        <button type="button" disabled={running || !query.trim()} onClick={() => void run()} title="Run the query (Ctrl+Enter)">{running ? "Running…" : "Run"}</button>
        <button type="button" disabled={!allIds.length} onClick={() => pick(allIds, `cypher: ${result?.q ?? ""}`)}
          title="Pick every node in the result and fly to them (New note then anchors them)">Pick all {allIds.length || ""} in graph</button>
        <span className="go-seg" role="group" aria-label="result view">
          {(["table", "json"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v === "table" ? "Table" : "JSON"}</button>)}
        </span>
        {result && <span className="go-muted">{result.rows.length} row{result.rows.length === 1 ? "" : "s"}
          {result.truncated ? ` of ${(result.total ?? 0).toLocaleString()} (Settings → Performance → Cypher row limit)` : ""} · {result.ms.toFixed(0)} ms</span>}
      </div>
      {error && <div className="go-error go-cypher-error">{error}</div>}
      {result && (view === "json" ? <pre className="go-json">{JSON.stringify(shown, null, 1)}</pre> : shown.length ? (
        <PickTable key={`q${result.n}`} columns={result.columns} rows={shown.map((r) => result.columns.map((c) => fmt(r[c])))} rowNodes={rowNodes}
          numeric={numericCols(shown, result.columns)} onPick={pick} picked={s.picked}
          pickLabel={(rs) => `cypher: ${result.q}${rs.length === 1 ? ` · row ${rs[0] + 1}` : ` · ${rs.length} rows`}`} />
      ) : <div className="go-muted">No rows.</div>)}
      {result && result.rows.length > MAX_ROWS && <div className="go-muted">Showing {MAX_ROWS} of {result.rows.length} rows.</div>}

      {algoError && <div className="go-error go-cypher-error">{algoError}</div>}
      {algo && spec && (
        <section className="go-section">
          <div className="go-muted">{spec.label} over the whole graph: {spec.kind === "partition" ? `${new Set(algo.rows.map((r) => r.value)).size} groups` : `${algo.rows.length} nodes ranked`} · {algo.ms.toFixed(0)} ms</div>
          {spec.kind === "partition" ? (
            <PickTable key={`a${algo.n}`} columns={[spec.noun, "nodes", "members"]} numeric={[0, 1]} onPick={pick} picked={s.picked}
              rows={groups.map(([value, members]) => [value, members.length, `${members.slice(0, 5).map(label).join(", ")}${members.length > 5 ? ", …" : ""}`])}
              rowNodes={groups.map(([, members]) => members)}
              pickLabel={(rs) => `${spec.label}: ${spec.noun} ${rs.map((i) => groups[i][0]).join(", ")}`} />
          ) : (
            <PickTable key={`a${algo.n}`} columns={["#", "node", "file", spec.noun]} numeric={[0, 3]} onPick={pick} picked={s.picked}
              rows={ranked.map((r, i) => [i + 1, label(r.id), s.byId.get(r.id)?.sourceFile ?? "", r.value.toFixed(4)])}
              rowNodes={ranked.map((r) => [r.id])}
              pickLabel={(rs) => rs.length === 1 ? label(ranked[rs[0]].id) : `${spec.label}: ${rs.length} nodes`} />
          )}
          {spec.kind === "partition" && groups.length === MAX_GROUPS && <div className="go-muted">The {MAX_GROUPS} largest groups are shown.</div>}
        </section>
      )}
    </div>
  );
}
