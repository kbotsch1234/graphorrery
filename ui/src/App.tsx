import { useCallback, useEffect, useRef, useState } from "react";
import { ForceGraphView, type GuardEvent } from "./engine/forceGraphView";
import { useCpuPressure } from "./hooks/useCpuPressure";
import { ControlsPanel } from "./components/ControlsPanel";
import { useGraphorreryState } from "./hooks/useGraphorreryState";
import { useFrameRate } from "./hooks/useFrameRate";
import { TopBar } from "./components/TopBar";
import { CommunityPanel } from "./components/CommunityPanel";
import { NodeReadout } from "./components/NodeReadout";
import { Inspector } from "./components/Inspector";
import { CodePanel } from "./components/CodePanel";
import { SearchPanel } from "./components/SearchPanel";
import { NotesPanel } from "./notes/NotesPanel";
import { useWorkspace } from "./workspace/useWorkspace";
import { Deck, type DeckView } from "./workspace/Deck";
import { Rail } from "./workspace/Rail";

// App — GraphOrrery's page: a thin orchestrator over useGraphorreryState (the graph, its view, its notes — drawn as
// markers — and which nodes are folded — tree / fold icons) and useWorkspace (the user's arrangement). The graph is
// drawn once its first contraction is done. A Nodes rail (god nodes, communities) and
// a Settings / Notes rail, each collapsible to the browser edge,
// around the DECK of views — the graph, the inspector (links, focus) and the picked node's code — which the user
// shows / hides from the top bar, drags into any arrangement (⠿ onto any edge of another view) and resizes border by
// border.
export function App() {
  const s = useGraphorreryState();
  const wsApi = useWorkspace();
  const fps = useFrameRate();
  const [fitNonce, setFitNonce] = useState(0);
  const [rightTab, setRightTab] = useState<"settings" | "notes">("notes");
  const { notes, contraction } = s;
  const openNotes = notes.notes.filter((n) => !n.error && n.header.status !== "resolved" && !n.header.suggested).length;
  const [openNote, setOpenNote] = useState<string | null>(null);
  const [noteFocus, setNoteFocus] = useState(false);
  // "Focus noted nodes": the graph lights the nodes that carry an unresolved note, following the notes as they change
  const { setExtraFocus } = s;
  useEffect(() => { setExtraFocus(noteFocus ? new Set(notes.markers.map((m) => m.id)) : null); }, [noteFocus, notes.markers, setExtraFocus]);
  // a click on a node's note marker opens that node's (most pressing) note in the Notes tab
  const openNoteOn = (nodeId: string) => {
    const n = notes.notes.find((x) => !x.error && x.header.status !== "resolved" && !x.header.suggested && x.anchorState.nodes.some((a) => a.id === nodeId));
    if (!n) return;
    setRightTab("notes"); setOpenNote(n.header.id);
    if (ws.rails.right.collapsed) wsApi.setRail("right", { collapsed: false });
  };
  const { ws } = wsApi;
  // a query sent to the Cypher tab (Run in Cypher on a Cypher note) shows the Search view if it is hidden
  const { showView } = wsApi;
  useEffect(() => { if (s.cypherRequest) showView("search"); }, [s.cypherRequest, showView]);
  const sel = s.view.selection;
  // FAILSAFES: what tripped (one banner at a time, the latest), resuming after the slow-frame guard, pausing the layout
  // under CPU pressure, and the settle countdown shown beside the frame rate
  const [guard, setGuard] = useState<{ kind: GuardEvent["kind"] | "cpu"; message: string } | null>(null);
  const [guardResume, setGuardResume] = useState(0);
  const [freezeNonce, setFreezeNonce] = useState(0);
  const [settleLeft, setSettleLeft] = useState<number | null>(null);
  const onPressure = useCallback((state: string) => {
    setFreezeNonce((n) => n + 1);
    setGuard({ kind: "cpu", message: `The browser has reported the CPU under ${state} load for 10 s while the layout ran, so the layout was paused.` });
  }, []);
  const onRelief = useCallback(() => setGuard((g) => (g?.kind === "cpu" ? null : g)), []);
  const settleLeftRef = useRef(settleLeft); settleLeftRef.current = settleLeft;
  useCpuPressure(s.view.performance.cpuPressure, () => settleLeftRef.current !== null, onPressure, onRelief);
  const resume = () => { setGuard(null); setGuardResume((n) => n + 1); };
  const foldMore = () => {
    const shown = s.forceNodes.length;
    s.setView((v) => ({ ...v, graph: { ...v.graph, contractAbove: Math.max(500, Math.floor(shown / 2)) } }));
    s.contraction.refold(); resume();
  };
  const single = s.picked.size === 1 ? s.byId.get([...s.picked][0]) ?? null : null;

  const views: DeckView[] = [
    {
      id: "graph", label: "Graph", visible: ws.on.graph, overlay: true,
      tools: <button type="button" className="go-icon" onClick={() => setFitNonce((n) => n + 1)} title="Recenter the camera on the whole graph">⌖</button>,
      node: (
        <main className="go-view">
          {s.model && contraction.ready ? (
            <ForceGraphView nodes={s.forceNodes} links={s.forceLinks} dims={s.dims} params={s.view.params}
              selected={s.selected} highlight={s.highlight} highlightMix={sel.tint / 100} nodeScale={s.view.nodeSize}
              resetNonce={s.resetNonce} ticketHops={s.view.ticketHops} dragHops={s.view.graph.dragHops} settleSeconds={s.view.graph.settleSeconds} seedSpacing={s.view.graph.seedSpacing} edgeOpacity={s.edgeOpacity}              halo={{ opacity: sel.haloOpacity / 100, scale: sel.haloSize }} flyTo={s.flyTo} fitNonce={fitNonce}
              flightStyle={{ landDistance: s.view.camera.flyDistance * s.view.params.linkDistance, arc: s.view.camera.flyArc / 100, frameGroups: s.view.camera.frameGroups }}
              markers={notes.markers} onMarkerPick={openNoteOn}
              icons={contraction.icons} iconColor={s.iconColor}
              onIconPick={(id, kind) => (kind === "tree" ? contraction.expand(id, true) : contraction.fold(id))}
              onNodeDoubleClick={(id) => contraction.expand(id, s.view.graph.expandTree)} anchor={contraction.acted}
              controlSpeeds={{ rotate: s.view.camera.rotate, pan: s.view.camera.pan, zoom: s.view.camera.zoom }}
              onPick={s.pick} onHover={s.setHover}
              maxFps={s.view.performance.maxFps} maxPixelRatio={s.view.performance.maxPixelRatio} slowFrameMs={s.view.performance.slowFrameMs}
              workerTimeoutS={s.view.performance.workerTimeoutS} onGuard={setGuard} guardResume={guardResume} freezeNonce={freezeNonce}
              onSettleClock={setSettleLeft} />
          ) : !s.error && <div className="go-muted go-loading">Loading graphify-out/graph.json…</div>}
          {guard && (
            <div className="go-guard" role="alert">
              <span>
                {guard.kind === "slow" && <>The view was slowing the page ({guard.message}), so the layout was paused and links are hidden.</>}
                {guard.kind === "worker" && <>The layout stopped: {guard.message}.</>}
                {guard.kind === "gpu" && <>The GPU was reset ({guard.message}); the graph cannot be drawn until the page reloads.</>}
                {guard.kind === "cpu" && guard.message}
              </span>
              <span className="go-row">
                {guard.kind === "slow" && <><button type="button" onClick={resume}>Resume</button>
                  <button type="button" onClick={foldMore} title="Fold the graph to half of what is shown now, and resume">Fold more</button></>}
                {(guard.kind === "worker" || guard.kind === "gpu") && <button type="button" onClick={() => location.reload()}>Reload page</button>}
                {guard.kind === "cpu" && <button type="button" onClick={() => setGuard(null)}>OK</button>}
              </span>
            </div>
          )}
          {s.overCeiling && s.model && (
            <div className="go-guard" role="status">
              <span>This graph has {s.model.nodes.length.toLocaleString()} nodes — more than the size ceiling
                ({s.view.performance.sizeCeiling.toLocaleString()}, Settings → Performance) — so it opens folded to that many.</span>
              <span className="go-row"><button type="button" onClick={s.drawAllAnyway}>Draw all {s.model.nodes.length.toLocaleString()} anyway</button></span>
            </div>
          )}
          <NodeReadout s={s} />
        </main>
      ),
    },
    { id: "search", label: "Search", visible: ws.on.search, node: <SearchPanel s={s} /> },
    { id: "inspector", label: "Inspector", visible: ws.on.inspector && s.hadPick, node: <Inspector s={s} /> },
    { id: "code", label: "Code", visible: ws.on.code && s.hadPick, node: <CodePanel node={single} /> },
  ];

  return (
    <div className="go-page">
      <TopBar s={s} fps={fps} settleLeft={settleLeft} wsApi={wsApi} />
      {s.error && <div className="go-error">{s.error}</div>}
      <div className="go-body">
        <Rail side="left" title="Nodes" state={ws.rails.left} motion={ws.motion} onChange={(p) => wsApi.setRail("left", p)}>
          <CommunityPanel s={s} />
        </Rail>
        <Deck views={views} wsApi={wsApi} empty={
          <div className="go-muted">Every view is hidden — switch one on with ◈ 🔍 ◎ {"</>"} in the top bar.</div>
        } />
        <Rail side="right" title="Notes · Settings" state={ws.rails.right} motion={ws.motion} onChange={(p) => wsApi.setRail("right", p)}
          tabs={[{ id: "notes", label: `Notes${openNotes ? ` (${openNotes})` : ""}` }, { id: "settings", label: "Settings" }]}
          activeTab={rightTab} onTab={(t) => setRightTab(t as "notes" | "settings")}>
          {rightTab === "settings" ? <ControlsPanel s={s} wsApi={wsApi} />
            : <NotesPanel s={s} api={notes} open={openNote} setOpen={setOpenNote} noteFocus={noteFocus} setNoteFocus={setNoteFocus} />}
        </Rail>
      </div>
    </div>
  );
}
