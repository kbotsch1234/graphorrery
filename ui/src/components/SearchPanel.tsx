import { lazy, Suspense, useEffect, useState } from "react";
import type { GraphorreryState } from "../hooks/useGraphorreryState";
import { contextHintWords } from "../search/graphifyQuery";

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
const MAX_LIST = 300;
const CypherPanel = lazy(() => import("../cypher/CypherPanel"));

// SearchPanel — the Search view: two tabs, graphify's question search and Cypher (cypher/CypherPanel, loaded on first
// use and kept mounted after, so switching tabs keeps its result).
export function SearchPanel({ s }: { s: GraphorreryState }) {
  const [tab, setTab] = useState<"graphify" | "cypher">("graphify");
  const [cypherOpened, setCypherOpened] = useState(false);
  const open = (t: "graphify" | "cypher") => { setTab(t); if (t === "cypher") setCypherOpened(true); };
  // a query sent to the Cypher tab (a Cypher note's Run in Cypher) opens it
  useEffect(() => { if (s.cypherRequest) { setTab("cypher"); setCypherOpened(true); } }, [s.cypherRequest]);
  return (
    <div className="go-search-panel">
      <span className="go-tabs" role="tablist" aria-label="search kind">
        <button type="button" role="tab" aria-selected={tab === "graphify"} onClick={() => open("graphify")}
          title="graphify's question search — keywords, then follow links">graphify</button>
        <button type="button" role="tab" aria-selected={tab === "cypher"} onClick={() => open("cypher")}
          title="Cypher queries and graph algorithms over the whole graph">Cypher</button>
      </span>
      {tab === "graphify" && <GraphifySearch s={s} />}
      {cypherOpened && (
        <div className="go-cypher-tab" hidden={tab !== "cypher"}>
          <Suspense fallback={<div className="go-muted">Loading the Cypher editor…</div>}><CypherPanel s={s} /></Suspense>
        </div>
      )}
    </div>
  );
}

// GraphifySearch — graphify's question search (search/graphifyQuery, the same answers as `graphify query`): type a
// question as you would to graphify. Its words find the best-matching nodes (the seeds); the search then follows links
// out from them, Depth hops, BFS or DFS. The link-type chips limit which links it follows: "any" follows every type,
// unless the question names one (e.g. "calls" → call), which graphify then follows alone — the Following line says
// which and why; choosing chips overrides that. Show in graph (or Enter) lights the subgraph, picks the seeds and flies
// to it; Clear empties the search. Clicking a result picks it. Copy answer copies graphify's text answer.
function GraphifySearch({ s }: { s: GraphorreryState }) {
  const q = s.searchApi, r = q.result;
  const hints = contextHintWords(q.question);
  const [copied, setCopied] = useState(false);
  const label = (id: string) => s.byId.get(id)?.label ?? id;
  const swatch = (id: string) => { const c = s.byId.get(id)?.community; return hex(c == null ? 0 : s.colors.get(c) ?? 0); };
  const copy = async () => { await navigator.clipboard.writeText(q.asText()); setCopied(true); setTimeout(() => setCopied(false), 1200); };
  return (
    <>
      <input type="search" className="go-search go-search-q" placeholder="Ask as you would graphify — e.g. what calls the force engine"
        aria-label="question" value={q.question} onChange={(e) => q.setQuestion(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") s.showSearch(); }} />
      <div className="go-row go-search-opts">
        <span className="go-seg" role="group" aria-label="traversal">
          {(["bfs", "dfs"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={q.mode === m} onClick={() => q.setMode(m)}
              title={m === "bfs" ? "Breadth-first: everything within Depth hops of the seeds" : "Depth-first: follow paths from the seeds up to Depth"}>{m.toUpperCase()}</button>
          ))}
        </span>
        <label className="go-focus-depth" title="How many hops from the seeds (graphify's CLI uses 2)">
          Depth <input type="range" min={1} max={4} step={1} value={q.depth} onChange={(e) => q.setDepth(Number(e.target.value))} /> {q.depth}
        </label>
      </div>
      <div className="go-muted">Link types to follow from the matches</div>
      <div className="go-chips" role="group" aria-label="link types to follow">
        <button type="button" className="go-chip" aria-pressed={!q.contexts.length} onClick={q.clearContexts}
          title="Follow every link type (graphify still narrows to a type when the question names one — see Following)">any</button>
        {q.contextOptions.map((c) => {
          const auto = !q.contexts.length && hints.some((h) => h.context === c);
          return (
            <button key={c} type="button" className="go-chip" aria-pressed={q.contexts.includes(c)} data-auto={auto || undefined}
              onClick={() => q.toggleContext(c)} title={auto ? `${c} — picked from your question; click to choose types yourself` : `Follow only ${c} links (add more to follow several)`}>
              {c}{auto ? " (auto)" : ""}</button>
          );
        })}
      </div>
      <div className="go-following">
        <span className="go-muted">Following: </span>
        {q.contexts.length ? <>only <b>{q.contexts.join(", ")}</b> links — your choice</>
          : hints.length ? <>only <b>{hints.map((h) => h.context).join(", ")}</b> links — from the word{hints.length > 1 ? "s" : ""} {hints.map((h) => `“${h.word}”`).join(", ")} in your question (choose a type to override)</>
          : <>every link type</>}
      </div>
      <div className="go-row">
        <button type="button" disabled={!r} onClick={s.showSearch} title="Light the subgraph in the graph, pick the seeds, fly to it (Enter)">Show in graph</button>
        <button type="button" disabled={!q.question && !q.applied} onClick={s.clearSearch} title="Empty the search and stop showing its result in the graph">Clear</button>
        <button type="button" disabled={!q.question.trim()} onClick={() => void copy()} title="Copy graphify's text answer">{copied ? "Copied" : "Copy answer"}</button>
      </div>
      {!q.question.trim() ? <div className="go-muted">Keyword search over labels and paths — graphify's own scoring, no model, offline.</div>
        : !r ? <div className="go-muted">No matching nodes found.</div> : (
        <>
          <div className="go-muted">
            {r.nodes.length} nodes · {r.edges.length} links · words: {r.terms.join(", ") || "—"}
            {r.contexts.length ? ` · context: ${r.contexts.join(", ")} (${r.contextSource === "heuristic" ? "auto" : "chosen"})` : ""}
          </div>
          <ul className="go-results">
            {r.nodes.slice(0, MAX_LIST).map((id) => (
              <li key={id}>
                <button type="button" className="go-link" onClick={() => s.goTo(id, "search")} title={s.byId.get(id)?.sourceFile ?? ""}>
                  <span className="go-swatch" style={{ background: swatch(id) }} />
                  <span className="go-cname">{r.seeds.includes(id) ? <strong>{label(id)}</strong> : label(id)}</span>
                  <span className="go-muted">{r.seeds.includes(id) ? "seed" : `${r.hops.get(id) ?? "—"} hop`}</span>
                </button>
              </li>
            ))}
          </ul>
          {r.nodes.length > MAX_LIST && <div className="go-muted">… and {r.nodes.length - MAX_LIST} more (all lit in the graph)</div>}
        </>
      )}
    </>
  );
}
