import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { toGraphModel, matchesSearch, type GraphModel } from "../model/graphifyModel";
import { godNodes, nodeDegrees } from "../model/godNodes";
import { buildNeighbourhood, nHop } from "../model/neighbourhood";
import { communityColors, cssColor, hslToHex, mixHex, UNASSIGNED_COLOR } from "../model/palette";
import type { FlySource } from "../model/viewSliders";
import { useGraphSearch } from "../search/useGraphSearch";
import { useNotes } from "../notes/useNotes";
import { useViewSettings } from "./useViewSettings";
import { useContraction } from "./useContraction";
import { linksBetweenShown, linksHeld } from "../model/contraction";

type RawGraph = { nodes: Record<string, unknown>[]; links: Record<string, unknown>[] };
// graph.json's node and link records as graphify wrote them (the search runs on these, as graphify's CLI does)
const rawGraph = (body: unknown): RawGraph => {
  const g = body as Record<string, unknown>;
  return { nodes: g.nodes as Record<string, unknown>[], links: (g.links ?? g.edges) as Record<string, unknown>[] };
};
import { getTheme, subscribeTheme } from "../engine/theme";
import type { ForceViewNode, ForceViewLink } from "../engine/forceGraphView";
import type { ForceDims } from "../engine/forceLayout";

const FOCUS_FADE = 0.85;   // how far a node / link outside the focus fades toward the background

// useGraphorreryState — all of the page's state: the graph model (fetched from the dev server's /__graph, i.e. graphify's
// graph.json, and re-fetched whenever graphify rewrites it), the label filter, the graphify search, the picked nodes,
// the hovered node, the camera flights, the notes (useNotes), the saved view settings (useViewSettings: layout physics,
// node size, edge colour per theme, selection highlight, camera, large graphs) and which nodes are folded
// (useContraction), plus the force-view inputs derived from them — only the SHOWN nodes and the links between them. A
// failed load is shown, never swallowed.
export function useGraphorreryState() {
  const [model, setModel] = useState<GraphModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [source, setSource] = useState<string | null>(null);   // the graph file being read (repo-relative when inside it)
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [hover, setHover] = useState<string | null>(null);
  const [dims, setDims] = useState<ForceDims>(3);
  const [resetNonce, setResetNonce] = useState(0);
  const settings = useViewSettings();
  const { view, setView } = settings;
  const [focus, setFocus] = useState<{ on: boolean; depth: number }>({ on: false, depth: 1 });
  const [flyTo, setFlyTo] = useState<{ ids: readonly string[]; nonce: number } | null>(null);
  const [raw, setRaw] = useState<RawGraph | null>(null);
  // a node has been picked this session: the inspector and code views open on the first pick and then stay open (a
  // deselect empties them, it does not close them)
  const [hadPick, setHadPick] = useState(false);
  // how the current pick was made, for a note's anchor label ("community 4 — …", "search: …"); "" = picked by hand
  const [pickLabel, setPickLabel] = useState("");
  useEffect(() => { if (picked.size) setHadPick(true); }, [picked]);
  const theme = useSyncExternalStore(subscribeTheme, getTheme);
  const searchApi = useGraphSearch(raw);
  const notes = useNotes(model, theme);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/__graph");
      const body: unknown = await r.json();
      if (!r.ok) {
        const b = body as { error?: string; tried?: string[] };
        throw new Error(`${b.error ?? `HTTP ${r.status}`}${b.tried?.length ? ` Looked in: ${b.tried.join(" · ")}` : ""}`);
      }
      const m = toGraphModel(body);   // validates the shape (throws on a malformed file)
      const src = r.headers.get("x-graphorrery-source");
      setModel(m); setRaw(rawGraph(body)); setSource(src ? decodeURIComponent(src) : null); setError(null); setLoadedAt(Date.now());
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // graphify rewrote graph.json → reload; the force view keeps the positions of nodes that survive
  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return;
    const onChange = () => { void load(); };
    hot.on("graphorrery:graph-changed", onChange);
    return () => hot.off("graphorrery:graph-changed", onChange);
  }, [load]);

  const colors = useMemo(() => (model ? communityColors(model.communities) : new Map<number, number>()), [model]);
  const byId = useMemo(() => new Map((model?.nodes ?? []).map((n) => [n.id, n] as const)), [model]);
  const degree = useMemo(() => (model ? nodeDegrees(model) : new Map<string, number>()), [model]);
  const gods = useMemo(() => (model ? godNodes(model, degree) : []), [model, degree]);
  const searchHits = useMemo(() => new Set((model?.nodes ?? []).filter((n) => matchesSearch(n, search)).map((n) => n.id)), [model, search]);
  const selected = useMemo(() => new Set([...picked, ...searchHits]), [picked, searchHits]);
  const neighbourhood = useMemo(() => (model ? buildNeighbourhood(model) : null), [model]);
  // FOCUS: a search result shown in the graph lights its subgraph; else, with Focus on, the picked nodes and everything
  // within `depth` hops stay lit. The rest fades toward the background.
  const sr = searchApi.applied ? searchApi.result : null;
  // (a set given by the caller — e.g. "focus the noted nodes" — comes next, then the n-hop focus)
  const [extraFocus, setExtraFocus] = useState<ReadonlySet<string> | null>(null);
  // (SHORTEST PATHS, the Cypher tab's button: every node on a shortest route between the two picked nodes stays lit and
  // shown, until a click on empty space, its Clear, the next run or a new graph)
  const [paths, setPaths] = useState<{ ids: ReadonlySet<string>; from: string; to: string } | null>(null);
  useEffect(() => { setPaths(null); }, [model]);
  // (the top bar's folded count lights the nodes holding folded nodes — read live, so it follows every fold)
  const [holderFocus, setHolderFocus] = useState(false);
  const background = useMemo(() => cssColor("--bg"), [theme]);  // eslint-disable-line react-hooks/exhaustive-deps
  const iconColor = useMemo(() => cssColor("--text"), [theme]);  // eslint-disable-line react-hooks/exhaustive-deps
  // LARGE GRAPHS: the nodes that must be shown (picked, matching the label filter, in the shown search result, noted)
  // bring their folded trees; the view gets only the shown nodes, once the first contraction is done
  const mustShow = useMemo<ReadonlySet<string>>(() => new Set([...picked, ...searchHits, ...(sr?.nodes ?? []), ...(paths?.ids ?? []), ...notes.notedIds]),
    [picked, searchHits, sr, paths, notes.notedIds]);
  // the SIZE CEILING (Settings → Performance): a graph above it opens folded to it whatever Fold above allows, until the user
  // confirms drawing it all (for this graph, this session)
  const [drawAll, setDrawAll] = useState(false);
  useEffect(() => { setDrawAll(false); }, [model]);
  const ceiling = view.performance.sizeCeiling;
  const overCeiling = !!model && model.nodes.length > ceiling && view.graph.contractAbove > ceiling && !drawAll;
  const contraction = useContraction(model, overCeiling ? ceiling : view.graph.contractAbove, notes.notedIds, notes.loaded && settings.loaded, mustShow, picked, hover);
  const { holders } = contraction;
  const holding = useMemo<ReadonlySet<string>>(() => new Set([...holders.values()].filter((id) => !holders.has(id))), [holders]);
  const holdersLit = holderFocus && holding.size > 0;
  const focusSet = useMemo(() => (sr ? new Set(sr.nodes) : paths ? paths.ids : holdersLit ? holding : extraFocus ? extraFocus
    : focus.on && neighbourhood && picked.size ? nHop(neighbourhood, picked, focus.depth) : null), [sr, paths, holdersLit, holding, extraFocus, focus, neighbourhood, picked]);
  // the links each shown node holds (its own and those of the nodes folded under it) — a holder grows as it folds more in
  const held = useMemo(() => (holders.size ? linksHeld(model?.links ?? [], holders) : degree), [model, holders, degree]);
  // radius factor per node: links held^(k/2), k = sizeByLinks / 100 — 0 keeps every node the same, 100 is √links
  const forceNodes = useMemo<ForceViewNode[]>(() => {
    if (!contraction.ready) return [];
    const k = view.sizeByLinks / 200;
    return (model?.nodes ?? []).filter((n) => !holders.has(n.id)).map((n) => {
      const base = n.community == null ? UNASSIGNED_COLOR : colors.get(n.community) ?? UNASSIGNED_COLOR;
      return { id: n.id, group: n.community, size: Math.pow(Math.max(1, held.get(n.id) ?? 0), k), near: contraction.cameFrom.get(n.id),
        color: focusSet && !focusSet.has(n.id) ? mixHex(base, background, FOCUS_FADE) : base };
    });
  }, [model, colors, held, view.sizeByLinks, focusSet, background, holders, contraction.ready]);
  const edgeStyle = view.edges[theme];
  const edgeColor = hslToHex(edgeStyle.h, edgeStyle.s / 100, edgeStyle.l / 100);
  // a link with a folded end is drawn from the shown node holding it (one link per pair of shown nodes)
  const shownLinks = useMemo(() => (contraction.ready ? linksBetweenShown(model?.links ?? [], holders) : []), [model, holders, contraction.ready]);
  const forceLinks = useMemo<ForceViewLink[]>(() => {
    const faded = mixHex(edgeColor, background, FOCUS_FADE);
    return shownLinks.map((l) => ({ source: l.source, target: l.target,
      color: focusSet && !(focusSet.has(l.source) && focusSet.has(l.target)) ? faded : edgeColor }));
  }, [shownLinks, edgeColor, focusSet, background]);
  const sel = view.selection;
  const highlight = hslToHex(sel.h, sel.s / 100, sel.l / 100);

  // fly the camera to `ids` when the pick's source is switched on in Settings → Camera
  const flyFor = useCallback((source: FlySource, ids: readonly string[]) => {
    if (ids.length && view.camera.fly[source]) setFlyTo((f) => ({ ids, nonce: (f?.nonce ?? 0) + 1 }));
  }, [view.camera.fly]);
  // a click in the graph picks a node (shift / ctrl adds or removes); a click on empty space clears the picks and stops
  // showing a search result in the graph
  const { setApplied } = searchApi;
  const pick = useCallback((id: string | null, mods: { shift: boolean; toggle: boolean }) => {
    if (id === null) { setApplied(false); setPaths(null); }
    setPickLabel("");
    setPicked((cur) => {
      if (id === null) return new Set();
      if (mods.shift || mods.toggle) { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; }
      return new Set([id]);
    });
    if (id !== null && !mods.shift && !mods.toggle) flyFor("canvas", [id]);
  }, [flyFor, setApplied]);
  const pickCommunity = useCallback((community: number) => {
    const ids = (model?.nodes ?? []).filter((n) => n.community === community).map((n) => n.id);
    const name = model?.communities.find((c) => c.id === community)?.name;
    setPicked(new Set(ids)); setPickLabel(`community ${community}${name ? ` — ${name}` : ""}`);
    flyFor("communities", ids);
  }, [model, flyFor]);
  // per community: how many of its members are shown (the rail's visible / total)
  const communityShown = useMemo(() => {
    const out = new Map<number, number>();
    for (const n of model?.nodes ?? []) if (n.community != null && !holders.has(n.id)) out.set(n.community, (out.get(n.community) ?? 0) + 1);
    return out;
  }, [model, holders]);
  // each community's member ids
  const membersOf = useMemo(() => {
    const out = new Map<number, string[]>();
    for (const n of model?.nodes ?? []) if (n.community != null) (out.get(n.community) ?? out.set(n.community, []).get(n.community)!).push(n.id);
    return out;
  }, [model]);
  // fold whole communities (Nodes rail: one, or every listed one) completely — also after partial folds — each into its
  // picked shown member if it has one, else its shown member holding the most links (so a node the user has been folding
  // into keeps everything); the folded members leave the pick (a picked node would otherwise be shown again at once)
  const collapseCommunities = useCallback((communities: Iterable<number>) => {
    const groups: { members: string[]; target: string }[] = [], gone = new Set<string>();
    for (const c of communities) {
      const members = membersOf.get(c) ?? [];
      const shown = members.filter((id) => !holders.has(id));
      if (!shown.length) continue;
      const target = shown.find((id) => picked.has(id)) ?? shown.reduce((a, b) => ((held.get(b) ?? 0) > (held.get(a) ?? 0) ? b : a));
      groups.push({ members, target });
      for (const id of members) if (id !== target) gone.add(id);
    }
    setPicked((cur) => (gone.size && [...cur].some((id) => gone.has(id)) ? new Set([...cur].filter((id) => !gone.has(id))) : cur));
    contraction.foldCommunitiesInto(groups);
  }, [membersOf, picked, holders, held, contraction]);
  const collapseCommunity = useCallback((community: number) => collapseCommunities([community]), [collapseCommunities]);
  // show every member of the given communities
  const unfoldCommunities = useCallback((communities: Iterable<number>) => {
    contraction.unfoldNodes([...communities].flatMap((c) => membersOf.get(c) ?? []));
  }, [membersOf, contraction]);
  // pick one node from a list (god nodes, the inspector's links, search results) and fly to it if that source flies
  const goTo = useCallback((id: string, source: FlySource) => { setPicked(new Set([id])); setPickLabel(""); flyFor(source, [id]); }, [flyFor]);
  // pick a set of nodes (a note's anchor) and fly to them if that source flies
  const pickSet = useCallback((ids: readonly string[], label: string, source: FlySource) => {
    setPicked(new Set(ids)); setPickLabel(label); flyFor(source, ids);
  }, [flyFor]);
  // show the search result in the graph: its subgraph lit, its seeds picked, the camera to the subgraph. The pick is
  // the whole result subgraph's seeds; a note made now anchors the result's nodes (pickLabel = the question).
  const showSearch = useCallback(() => {
    const r = searchApi.result; if (!r) return;
    searchApi.setApplied(true); setPicked(new Set(r.seeds)); setPickLabel(`search: ${searchApi.question.trim()}`);
    flyFor("search", r.nodes);
  }, [searchApi, flyFor]);
  // light the nodes of the shortest routes between `from` and `to` (the two picks stay picked) and fly to them
  const showPaths = useCallback((from: string, to: string, ids: readonly string[]) => {
    setPaths({ ids: new Set(ids), from, to }); flyFor("search", ids);
  }, [flyFor]);
  const clearPaths = useCallback(() => setPaths(null), []);
  // a query sent to the Cypher tab from elsewhere (a Cypher note's Run in Cypher): the page shows the Search view's Cypher
  // tab, which loads the query and runs it unless `run` is false; `nonce` makes a repeat a new request
  const [cypherRequest, setCypherRequest] = useState<{ query: string; run: boolean; nonce: number } | null>(null);
  const requestCypher = useCallback((query: string, run: boolean) => setCypherRequest((r) => ({ query, run, nonce: (r?.nonce ?? 0) + 1 })), []);
  // Clear: empty the question and stop showing the result (the picks the result made are cleared with it)
  const clearSearch = useCallback(() => {
    if (searchApi.applied) setPicked(new Set());
    searchApi.setApplied(false); searchApi.setQuestion("");
  }, [searchApi]);

  return {
    model, error: error ?? settings.error, loadedAt, source, reload: load, byId, colors, degree, held, gods, theme, neighbourhood,
    focus, setFocus, focusSet, setExtraFocus, flyTo, goTo, pickSet, pickLabel, searchApi, showSearch, clearSearch, hadPick,
    search, setSearch, searchHits, picked, pick, pickCommunity, collapseCommunity, collapseCommunities, unfoldCommunities,
    communityShown, selected, hover, setHover, paths, showPaths, clearPaths, cypherRequest, requestCypher,
    holding, holdersLit, toggleHolderFocus: () => setHolderFocus((on) => !(on && holding.size > 0)),
    overCeiling, drawAllAnyway: () => { setDrawAll(true); contraction.refold(); },
    // ↺ refresh graph: re-run the layout and fold the graph afresh
    dims, setDims, resetNonce, resetLayout: () => { setResetNonce((n) => n + 1); contraction.refold(); },
    view, setView, resetView: settings.resetView, notes, contraction,
    forceNodes, forceLinks, edgeOpacity: edgeStyle.a / 100, highlight, iconColor,
  };
}
export type GraphorreryState = ReturnType<typeof useGraphorreryState>;
