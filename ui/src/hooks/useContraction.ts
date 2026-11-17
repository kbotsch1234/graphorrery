import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GraphModel } from "../model/graphifyModel";
import { adjacencyOf, canFold, childrenOf, contractOnLoad, drawnAdjacency, expandLevel, expandTree, foldCommunity, foldInto, foldedUnder, reveal, shownRoot, type Holders } from "../model/contraction";

// useContraction — which nodes of the graph are folded into a neighbour (model/contraction), for the session:
//   - on load (and on ↺ refresh graph, or a new graph.json) a graph with more than `threshold` nodes folds its
//     single-link nodes into their own community, once the notes and the saved settings are in (a noted node never
//     folds);
//   - every node in `mustShow` (picks, search hits, notes) is shown, with the whole folded tree it sits in;
//   - expand (one level / the whole tree), fold-on-demand (the node's community ring), folding whole communities and
//     unfolding a set of nodes change it; nothing re-folds by itself.
// `ready` = the first contraction is done (the graph is drawn from then on, never unfolded first); `icons` = the tree
// icon on every shown node that holds folded nodes, and the fold icon on the hovered / picked nodes that have something
// to fold. `cameFrom` = for a node shown again, the shown node it was folded under (the view starts it there);
// `acted` = the node the last expand / fold acted on (the view keeps it where it is while the layout settles).
const FOLD_CANDIDATES_MAX = 200;   // fold icons are checked for at most this many hovered / picked nodes

export type NodeIcon = { id: string; kind: "tree" | "fold" };

export function useContraction(model: GraphModel | null, threshold: number, noted: ReadonlySet<string>, inputsLoaded: boolean,
  mustShow: ReadonlySet<string>, picked: ReadonlySet<string>, hover: string | null) {
  const adj = useMemo(() => (model ? adjacencyOf(model.nodes.map((n) => n.id), model.links) : new Map<string, string[]>()), [model]);
  const communityOf = useMemo(() => { const m = new Map((model?.nodes ?? []).map((n) => [n.id, n.community] as const)); return (id: string) => m.get(id); }, [model]);
  const [holders, setHoldersRaw] = useState<Holders>(new Map());
  const [epoch, setEpoch] = useState(0);
  const done = useRef<{ model: GraphModel; epoch: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [acted, setActed] = useState<{ id: string; nonce: number } | null>(null);
  const cameFrom = useRef(new Map<string, string>());
  const notedRef = useRef(noted); notedRef.current = noted;
  const thresholdRef = useRef(threshold); thresholdRef.current = threshold;

  // every change goes through here: a node that becomes shown remembers the shown node it was folded under
  const setHolders = useCallback((next: (h: Holders) => Holders) => setHoldersRaw((h) => {
    const n = next(h);
    if (n !== h) for (const v of h.keys()) if (!n.has(v)) cameFrom.current.set(v, shownRoot(h, v));
    return n;
  }), []);

  // the load-time contraction: once per graph and per refresh, when the notes and settings are in
  useEffect(() => {
    if (!model || !inputsLoaded) return;
    if (done.current?.model === model && done.current.epoch === epoch) return;
    done.current = { model, epoch };
    cameFrom.current.clear();
    setHoldersRaw(reveal(contractOnLoad(adj, thresholdRef.current, (id) => notedRef.current.has(id), communityOf), mustShow));
    setReady(true);
  }, [model, inputsLoaded, epoch, adj]);  // eslint-disable-line react-hooks/exhaustive-deps

  // a node that must be shown brings its folded tree
  useEffect(() => { setHolders((h) => reveal(h, mustShow)); }, [mustShow, setHolders]);

  const isProtected = useCallback((id: string) => notedRef.current.has(id) || picked.has(id), [picked]);
  const drawn = useMemo(() => drawnAdjacency(adj, holders), [adj, holders]);
  const act = (id: string) => setActed((a) => ({ id, nonce: (a?.nonce ?? 0) + 1 }));
  const expand = useCallback((id: string, tree: boolean) => { act(id); setHolders((h) => (tree ? expandTree(h, id) : expandLevel(h, id))); }, [setHolders]);
  const fold = useCallback((id: string) => { act(id); setHolders((h) => foldInto(adj, h, id, isProtected, communityOf)); }, [adj, isProtected, communityOf, setHolders]);
  // whole communities, each into its `target`, in one update (the caller drops the folded members from the pick); only
  // noted members stay shown
  const foldCommunitiesInto = useCallback((groups: readonly { members: readonly string[]; target: string }[]) => {
    if (!groups.length) return;
    if (groups.length === 1) act(groups[0].target);
    setHolders((h) => groups.reduce<Holders>((acc, g) => foldCommunity(adj, acc, g.members, g.target, (id) => notedRef.current.has(id)), h));
  }, [adj, setHolders]);
  // show every one of `ids` that is folded (each comes back where it was folded under)
  const unfoldNodes = useCallback((ids: Iterable<string>) => {
    setHolders((h) => { const next = new Map(h); for (const id of ids) next.delete(id); return next.size === h.size ? h : next; });
  }, [setHolders]);

  const children = useMemo(() => childrenOf(holders), [holders]);
  const icons = useMemo<NodeIcon[]>(() => {
    const out: NodeIcon[] = [...children.keys()].filter((id) => !holders.has(id)).map((id) => ({ id, kind: "tree" as const }));
    const candidates = [...new Set([...(hover ? [hover] : []), ...picked])].slice(0, FOLD_CANDIDATES_MAX);
    for (const id of candidates) if (!holders.has(id) && canFold(adj, holders, id, isProtected, communityOf, drawn)) out.push({ id, kind: "fold" });
    return out;
  }, [children, holders, hover, picked, adj, drawn, isProtected, communityOf]);
  const foldedCount = useCallback((id: string) => foldedUnder(holders, id, children).length, [holders, children]);

  return {
    holders, ready, icons, expand, fold, foldCommunitiesInto, unfoldNodes, foldedCount, acted, cameFrom: cameFrom.current,
    refold: () => setEpoch((e) => e + 1),   // ↺ refresh graph: contract afresh
  };
}
export type ContractionApi = ReturnType<typeof useContraction>;
