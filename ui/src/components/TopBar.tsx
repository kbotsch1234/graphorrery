import { useSyncExternalStore } from "react";
import { getTheme, setTheme, subscribeTheme } from "../engine/theme";
import type { GraphorreryState } from "../hooks/useGraphorreryState";
import type { ViewId, WorkspaceApi } from "../workspace/useWorkspace";

// the views' show / hide toggles (the inspector and code views appear while something is picked)
const VIEW_TOGGLES: { id: ViewId; glyph: string; title: string; needsPick?: boolean }[] = [
  { id: "graph", glyph: "◈", title: "the graph" },
  { id: "search", glyph: "🔍", title: "search (graphify's question search, Cypher and graph algorithms)" },
  { id: "inspector", glyph: "◎", title: "the inspector (links and focus of the picked node)", needsPick: true },
  { id: "code", glyph: "</>", title: "the code of the picked node", needsPick: true },
];

// TopBar — the title, the graph's size (and how many nodes are shown / folded), the label search (matches light up in
// the view), the view toggles, 2D / 3D, refresh graph (fold afresh and re-run its layout), the theme toggle and the
// frame-rate readout.
export function TopBar({ s, fps, settleLeft, wsApi }: { s: GraphorreryState; fps: number; settleLeft: number | null; wsApi: WorkspaceApi }) {
  const theme = useSyncExternalStore(subscribeTheme, getTheme);
  const m = s.model;
  return (
    <header className="go-top">
      <h1>GraphOrrery</h1>
      {m && (() => {
        // at a glance: the whole graph, or a folded view (how much is shown of how much, and how many nodes are folded)
        const folded = s.contraction.holders.size, n = (k: number) => k.toLocaleString();
        return (
          <span className="go-muted go-graph-size" data-folded={folded > 0 || undefined}
            title={folded ? "Some single-link nodes are folded into their neighbours (tree icon). Double-click a node or click its tree icon to unfold; ↺ refresh graph folds afresh." : "Every node and link is shown."}>
            {folded
              ? <><strong>Folded view</strong> · {n(m.nodes.length - folded)} of {n(m.nodes.length)} nodes shown{" "}
                <button type="button" className="go-folded-count" aria-pressed={s.holdersLit} onClick={s.toggleHolderFocus}
                  title={s.holdersLit ? "Stop lighting the nodes holding folded nodes" : `Light the ${n(s.holding.size)} nodes holding folded nodes (the rest fade)`}>({n(folded)} folded)</button>
                {" "}· {n(s.forceLinks.length)} of {n(m.links.length)} links</>
              : <><strong>Whole graph</strong> · {n(m.nodes.length)} nodes · {n(m.links.length)} links</>}
            {` · ${n(m.communities.length)} communities`}
            {m.danglingLinks ? ` · ${m.danglingLinks} links to missing nodes skipped` : ""}
          </span>
        );
      })()}
      <input type="search" className="go-search" placeholder="Filter labels and paths…" aria-label="filter labels and paths"
        value={s.search} onChange={(e) => s.setSearch(e.target.value)} />
      {s.search && <span className="go-muted">{s.searchHits.size} match{s.searchHits.size === 1 ? "" : "es"}</span>}
      {s.source && <span className="go-muted go-source" title={`Reading ${s.source}${s.loadedAt ? ` (loaded ${new Date(s.loadedAt).toLocaleTimeString()})` : ""} — set GRAPHORRERY_GRAPH in graphorrery/.env to read another`}>{s.source}</span>}
      <span className="go-spacer" />
      <div className="go-seg" role="group" aria-label="views">
        {VIEW_TOGGLES.map((v) => {
          // on, but no node picked yet this session: the inspector / code view waits (shown dashed, not lit)
          const waiting = wsApi.ws.on[v.id] && v.needsPick && !s.hadPick;
          return (
            <button key={v.id} type="button" className="go-icon go-icon-wide" aria-pressed={wsApi.ws.on[v.id]} data-waiting={waiting || undefined}
              onClick={() => wsApi.toggleView(v.id)}
              title={waiting ? `${v.title} — on; appears when a node is picked (click to switch off)` : `${wsApi.ws.on[v.id] ? "Hide" : "Show"} ${v.title}`}>{v.glyph}</button>
          );
        })}
      </div>
      <div className="go-seg" role="group" aria-label="dimensions">
        {([2, 3] as const).map((d) => (
          <button key={d} type="button" aria-pressed={s.dims === d} onClick={() => s.setDims(d)}>{d}D</button>
        ))}
      </div>
      <button type="button" onClick={s.resetLayout} title="Refresh the graph: unpin every node, fold a large graph afresh and re-run its force layout (the page's panels stay as they are)">↺ refresh graph</button>
      <button type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title="Toggle light / dark">
        {theme === "dark" ? "☾" : "☀"}
      </button>
      <span className="go-muted go-settle" data-moving={settleLeft !== null || undefined}
        title="The layout's settle countdown (Settings → Large graphs → Settle within): it restarts whenever the layout is set moving — a load, ↺ refresh graph, a settings change, a drop">
        {settleLeft === null ? "settled" : settleLeft === Infinity ? "settling · no limit" : `settling · ${settleLeft} s`}</span>
      <span className="go-muted go-fps" title="Browser frames per second (low while the layout settles = the main thread is busy)">{fps} fps</span>
    </header>
  );
}
