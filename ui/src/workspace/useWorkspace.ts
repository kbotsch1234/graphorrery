import { useCallback, useEffect, useState } from "react";
import { complete, leaf, move, setRatio as setTreeRatio, split, type Node, type Side } from "./layoutTree";

// useWorkspace — the user's screen arrangement, kept in this browser (a workspace preference, never graph data or a
// saved file): which views are switched on, how the deck is split between them (a split tree — layoutTree), the two
// rails (collapsed, width), and how panels move — "drawer" (a quick slide) or "snap" (instant).

export type ViewId = "graph" | "search" | "inspector" | "code";
export const VIEW_IDS: readonly ViewId[] = ["graph", "search", "inspector", "code"];
export type Motion = "drawer" | "snap";
export interface RailState { collapsed: boolean; width: number }
export interface Workspace {
  on: Record<ViewId, boolean>;
  tree: Node<ViewId>;
  rails: { left: RailState; right: RailState };
  motion: Motion;
}

const KEY = "graphorrery-workspace";
export const MOTION_MS = 180;
// default: the graph over the search on the left, the inspector over the code on the right (search starts off)
const defaultTree = (): Node<ViewId> =>
  split("row", 0.6, split("col", 0.65, leaf("graph"), leaf("search")), split("col", 0.45, leaf("inspector"), leaf("code")));
const DEFAULT = (): Workspace => ({
  on: { graph: true, search: false, inspector: true, code: true },
  tree: defaultTree(),
  rails: { left: { collapsed: false, width: 240 }, right: { collapsed: false, width: 240 } },
  motion: "drawer",
});

function load(): Workspace {
  const d = DEFAULT();
  try {
    const w = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Workspace> | null;
    if (!w) return d;
    return { ...d, ...w, on: { ...d.on, ...w.on }, rails: { ...d.rails, ...w.rails }, tree: w.tree ? complete(w.tree, VIEW_IDS) : d.tree };
  } catch { return d; }
}

export function useWorkspace() {
  const [ws, setWs] = useState<Workspace>(load);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(ws)); }, [ws]);

  const toggleView = useCallback((id: ViewId) => setWs((w) => ({ ...w, on: { ...w.on, [id]: !w.on[id] } })), []);
  const hideView = useCallback((id: ViewId) => setWs((w) => ({ ...w, on: { ...w.on, [id]: false } })), []);
  const showView = useCallback((id: ViewId) => setWs((w) => (w.on[id] ? w : { ...w, on: { ...w.on, [id]: true } })), []);
  // drag-and-drop: put `id` on `side` of `target` ("center" swaps them)
  const moveView = useCallback((id: ViewId, target: ViewId, side: Side) => setWs((w) => ({ ...w, tree: move(w.tree, id, target, side) })), []);
  const setRatio = useCallback((splitId: string, ratio: number) => setWs((w) => ({ ...w, tree: setTreeRatio(w.tree, splitId, ratio) })), []);
  const setRail = useCallback((side: "left" | "right", patch: Partial<RailState>) =>
    setWs((w) => ({ ...w, rails: { ...w.rails, [side]: { ...w.rails[side], ...patch } } })), []);
  const setMotion = useCallback((motion: Motion) => setWs((w) => ({ ...w, motion })), []);
  const resetWorkspace = useCallback(() => setWs(DEFAULT()), []);

  return { ws, toggleView, hideView, showView, moveView, setRatio, setRail, setMotion, resetWorkspace };
}
export type WorkspaceApi = ReturnType<typeof useWorkspace>;
