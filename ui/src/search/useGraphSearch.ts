import { useDeferredValue, useMemo, useState } from "react";
import { buildQueryGraph, runQuery, toText, type QueryResult } from "./graphifyQuery";

// useGraphSearch — the search view's state: graphify's own query (search/graphifyQuery) over the raw graph.json, with
// the question, BFS / DFS, depth (1–4, graphify's CLI uses 2) and context filters (graphify's link contexts: call,
// import, field, …; none chosen = graphify infers them from the question's words). The result recomputes as you type.
// `applied` = the result is shown in the graph (its nodes lit as the focus, its seeds picked) until cleared.
type Raw = { nodes: Record<string, unknown>[]; links: Record<string, unknown>[] };

export function useGraphSearch(raw: Raw | null) {
  const graph = useMemo(() => (raw ? buildQueryGraph(raw) : null), [raw]);
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<"bfs" | "dfs">("bfs");
  const [depth, setDepth] = useState(2);
  const [contexts, setContexts] = useState<string[]>([]);
  const [applied, setApplied] = useState(false);
  const q = useDeferredValue(question);
  const result: QueryResult | null = useMemo(
    () => (graph && q.trim() ? runQuery(graph, q, { mode, depth, contexts }) : null), [graph, q, mode, depth, contexts]);
  // the link contexts present in this graph, most used first (the filter chips)
  const contextOptions = useMemo(() => {
    const n = new Map<string, number>();
    for (const l of raw?.links ?? []) if (typeof l.context === "string" && l.context) n.set(l.context, (n.get(l.context) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [raw]);
  const toggleContext = (c: string) => setContexts((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  const clearContexts = () => setContexts([]);
  // graphify's text answer for this result (what `graphify query` prints, without its token budget)
  const asText = () => (graph && result ? toText(graph, result, mode, depth) : "No matching nodes found.");

  return { question, setQuestion, mode, setMode, depth, setDepth, contexts, toggleContext, clearContexts, contextOptions,
    result, applied: applied && !!result, setApplied, asText };
}
export type GraphSearch = ReturnType<typeof useGraphSearch>;
