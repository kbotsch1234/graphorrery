import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GraphorreryState } from "../hooks/useGraphorreryState";
import { condition, patternFor, pickedExpr, propertyExpr, valueExpr, varFor } from "./cypherBuilder";
import { CypherEditor, type CypherEditorApi } from "./CypherEditor";
import { PickTable } from "./PickTable";
import { SchemaView, type SchemaInsert } from "./SchemaView";
import { ALGORITHMS, loadVocabulary, nodeIdsIn, runAlgorithm, runQuery, shortestPaths, type AlgorithmName, type PathRoute, type QueryResult, type Vocabulary } from "./cypherClient";

// CypherPanel — the Search view's Cypher tab: Cypher over the graph as the dev server's graph database holds it
// (devServer/cypherEngine), with autocomplete and a Schema table from the engine's own catalogue. Examples, the
// algorithms (over the whole graph) and Shortest paths sit on the top row. Shortest paths (exactly two nodes picked)
// finds every route of the shortest length between them, links followed either way, lights all their nodes in the graph
// and lists each route step by step. Every result is a PickTable: click a row to pick its nodes in the graph (Ctrl adds,
// Shift picks a range), or Pick all in graph for the whole result — so a New note anchors them. With Settings → Search →
// Cypher shortcuts on, a click in the Schema (a pattern, a property, a value) and Insert picked (the picked nodes' ids)
// write into the query at the cursor (cypherBuilder). A query sent from elsewhere (a Cypher note's Run in Cypher) replaces the query and runs. The query is
// kept in this browser. Default-exported so the Search view loads it on first use.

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
  const [paths, setPaths] = useState<{ from: string; to: string; routes: PathRoute[]; ms: number; total: number; truncated: boolean; n: number } | null>(null);
  const [pathBusy, setPathBusy] = useState(false);
  const [pathError, setPathError] = useState<string | null>(null);

  useEffect(() => { localStorage.setItem(STORE, query); }, [query]);
  // the row and time limits the dev server enforces (Settings → Performance)
  const { cypherRows, cypherTimeoutS } = s.view.performance;
  const limits = useMemo(() => ({ maxRows: cypherRows, timeoutS: cypherTimeoutS }), [cypherRows, cypherTimeoutS]);
  // the vocabulary is read once the panel opens (it also loads the graph into the engine on the first open)
  useEffect(() => { loadVocabulary().then(setVocab).catch((e) => setError(`autocomplete unavailable: ${(e as Error).message}`)); }, []);

  const run = useCallback(async (q: string = query) => {
    if (!q.trim()) return;
    setRunning(true); setError(null);
    try { const r = await runQuery(q, limits); setResult((p) => ({ ...r, n: (p?.n ?? 0) + 1, q: q.trim().split("\n")[0].slice(0, 60) })); }
    catch (e) { setResult(null); setError((e as Error).message); }
    finally { setRunning(false); }
  }, [query, limits]);
  // a query sent from elsewhere (a Cypher note): load it, and run it when asked to
  const consumed = useRef(0);
  useEffect(() => {
    const r = s.cypherRequest;
    if (!r || r.nonce === consumed.current) return;
    consumed.current = r.nonce;
    setQuery(r.query);
    if (r.run) void run(r.query);
  }, [s.cypherRequest, run]);
  // click-to-insert (the Schema, Insert picked) at the editor's cursor — only with Settings → Search → Cypher shortcuts on
  const shortcuts = s.view.search.cypherShortcuts;
  const editor = useRef<CypherEditorApi | null>(null);
  const insert = (x: SchemaInsert) => {
    const ed = editor.current; if (!ed || !vocab) return;
    if (x.kind === "pattern") { ed.insert(patternFor(vocab, x.table, x.rel)); return; }
    const v = varFor(query, x.table, x.rel);
    ed.insert(x.kind === "property" ? propertyExpr(v, x.prop) : condition(ed.textBefore(), valueExpr(v, x.prop, x.value)));
  };
  const insertPicked = () => {
    const ed = editor.current; if (!ed || !vocab) return;
    const expr = pickedExpr(vocab, query, [...s.picked]);
    if (expr) ed.insert(condition(ed.textBefore(), expr));
  };
  const runAlgo = async (name: AlgorithmName) => {
    setAlgoBusy(name); setAlgoError(null);
    try { const r = await runAlgorithm(name, limits); setAlgo((p) => ({ name, rows: r.rows.filter((x) => s.byId.has(x.id)), ms: r.ms, n: (p?.n ?? 0) + 1 })); }
    catch (e) { setAlgo(null); setAlgoError((e as Error).message); }
    finally { setAlgoBusy(null); }
  };
  const pick = (ids: string[], label: string) => s.pickSet(ids, label, "search");
  const label = (id: string) => s.byId.get(id)?.label ?? id;
  // shortest paths between the two picked nodes (in the order they were picked)
  const ends = s.picked.size === 2 ? [...s.picked] : null;
  const runPaths = async () => {
    if (!ends) return;
    const [from, to] = ends;
    setPathBusy(true); setPathError(null);
    try {
      const r = await shortestPaths(from, to, limits);
      setPaths((p) => ({ from, to, ...r, n: (p?.n ?? 0) + 1 }));
      if (r.routes.length) s.showPaths(from, to, [...new Set(r.routes.flatMap((x) => x.ids))]); else s.clearPaths();
    } catch (e) { setPaths(null); s.clearPaths(); setPathError((e as Error).message); }
    finally { setPathBusy(false); }
  };
  const clearPaths = () => { setPaths(null); setPathError(null); s.clearPaths(); };
  const pathRows = useMemo(() => (paths ? paths.routes.flatMap((r, ri) => r.ids.map((id, i) => ({ route: ri + 1, step: i + 1, id, link: r.links[i] ?? "" }))) : []), [paths]);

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
        <button type="button" disabled={!ends || pathBusy} onClick={() => void runPaths()}
          title={ends ? `Every shortest route between ${label(ends[0])} and ${label(ends[1])} (links followed either way): lit in the graph, listed step by step below`
            : "Pick exactly two nodes (Ctrl+click adds a node) to find the shortest paths between them"}>
          {pathBusy ? "Shortest paths…" : "Shortest paths"}</button>
        <button type="button" aria-pressed={showSchema} disabled={!vocab} onClick={() => setShowSchema((v) => !v)}
          title="The tables, links and properties to write queries against">Schema</button>
      </div>
      {showSchema && vocab && <SchemaView vocab={vocab} onInsert={shortcuts ? insert : undefined} />}
      <CypherEditor value={query} onChange={setQuery} onRun={() => void run()} vocabulary={vocab} apiRef={editor} />
      <div className="go-row">
        <button type="button" disabled={running || !query.trim()} onClick={() => void run()} title="Run the query (Ctrl+Enter)">{running ? "Running…" : "Run"}</button>
        <button type="button" disabled={!allIds.length} onClick={() => pick(allIds, `cypher: ${result?.q ?? ""}`)}
          title="Pick every node in the result and fly to them (New note then anchors them)">Pick all {allIds.length || ""} in graph</button>
        {shortcuts && (
          <button type="button" disabled={!s.picked.size || !vocab} onClick={insertPicked}
            title="Put the picked nodes into the query at the cursor: n.id = '…' for one, n.id IN [...] for several">
            Insert picked{s.picked.size ? ` (${s.picked.size})` : ""}</button>
        )}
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

      {pathError && <div className="go-error go-cypher-error">{pathError}</div>}
      {paths && (
        <section className="go-section">
          <div className="go-row">
            <span className="go-muted">
              {paths.routes.length
                ? `${paths.routes.length}${paths.truncated ? ` of ${paths.total.toLocaleString()}` : ""} shortest route${paths.routes.length === 1 ? "" : "s"} of ${paths.routes[0].ids.length - 1} hop${paths.routes[0].ids.length === 2 ? "" : "s"}`
                : "No path within 30 hops"} · {label(paths.from)} → {label(paths.to)} · {paths.ms.toFixed(0)} ms
              {paths.truncated ? " (Settings → Performance → Cypher row limit)" : ""}
            </span>
            <button type="button" onClick={clearPaths} title="Stop lighting the routes in the graph">Clear</button>
          </div>
          {pathRows.length > 0 && (
            <PickTable key={`p${paths.n}`} columns={["route", "step", "node", "file", "next link"]} numeric={[0, 1]} onPick={pick} picked={s.picked}
              rows={pathRows.map((r) => [r.route, r.step, label(r.id), s.byId.get(r.id)?.sourceFile ?? "", r.link])}
              rowNodes={pathRows.map((r) => [r.id])}
              pickLabel={(rs) => rs.length === 1 ? label(pathRows[rs[0]].id) : `shortest paths: ${rs.length} steps`} />
          )}
        </section>
      )}
    </div>
  );
}
