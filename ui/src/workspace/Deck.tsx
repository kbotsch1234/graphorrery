// adapted from ui/src/components/design/ViewportDeck.tsx (ProteinGraph viewer); GraphOrrery's own from here on.
import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Splitter } from "./Splitter";
import { usePresence } from "./usePresence";
import { dropRect, dropSide, layoutRects, type Rect, type Side } from "./layoutTree";
import { MOTION_MS, type ViewId, type WorkspaceApi } from "./useWorkspace";

// Deck — the centre of the page: the views (graph, search, inspector, code) laid out by the workspace's split tree.
// Each border resizes only its own two sides (double-click resets it to half). DRAG a view by its grip (⠿) onto any
// other view: drop on an edge to put it on that side, on the middle to swap the two. Every view stays MOUNTED in a
// FLAT, stable list of absolutely positioned tiles — rearranging changes only their positions, never their DOM
// parent — so the graph's WebGL scene and the code panel's unsaved edits survive any arrangement. Views come and go as
// a quick drawer (their share of the split animates) or snap. With nothing on screen, `empty` is shown.

export interface DeckView {
  id: ViewId;
  label: string;
  visible: boolean;            // switched on AND has something to show
  node: ReactNode;
  tools?: ReactNode;           // view-specific chrome buttons (e.g. recenter), before the layout buttons
  overlay?: boolean;           // the chrome floats over the view's corner (the graph); else a slim title strip above it
}

const MIN_PX = 120;
const pct = (r: Rect) => ({ left: `calc(${r.x * 100}% + 0.5px)`, top: `calc(${r.y * 100}% + 0.5px)`,
  width: `calc(${r.w * 100}% - 1px)`, height: `calc(${r.h * 100}% - 1px)` });

export function Deck({ views, wsApi, empty }: { views: DeckView[]; wsApi: WorkspaceApi; empty: ReactNode }) {
  const { ws } = wsApi;
  const visible = Object.fromEntries(views.map((v) => [v.id, v.visible])) as Record<ViewId, boolean>;
  const { present, weight } = usePresence(visible, ws.motion);
  const mounted = useRef(new Set<ViewId>());
  for (const v of views) if (present[v.id]) mounted.current.add(v.id);
  const layout = layoutRects(ws.tree, (v) => (present[v] ? weight[v] ?? 0 : 0));
  const deckRef = useRef<HTMLDivElement | null>(null);
  const [resizing, setResizing] = useState(false);
  const [drag, setDrag] = useState<{ id: ViewId; target: ViewId | null; side: Side } | null>(null);
  const animate = ws.motion === "drawer" && !resizing && !drag;
  const transition = animate ? `left ${MOTION_MS}ms ease, top ${MOTION_MS}ms ease, width ${MOTION_MS}ms ease, height ${MOTION_MS}ms ease` : "none";

  // ---- drag a view by its grip: the drop target is the view under the pointer and the side of it ----
  const startDrag = (id: ViewId) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget; el.setPointerCapture(e.pointerId);
    setDrag({ id, target: null, side: "center" });
    const at = (ev: PointerEvent) => {
      const box = deckRef.current?.getBoundingClientRect(); if (!box) return null;
      const px = (ev.clientX - box.left) / box.width, py = (ev.clientY - box.top) / box.height;
      for (const [v, r] of layout.leaves) if (v !== id && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return { target: v, side: dropSide(r, px, py) };
      return null;
    };
    let last: { target: ViewId; side: Side } | null = null;
    const move = (ev: PointerEvent) => { last = at(ev); setDrag({ id, target: last?.target ?? null, side: last?.side ?? "center" }); };
    const end = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", esc);
      const hit = at(ev) ?? last;
      if (hit) wsApi.moveView(id, hit.target, hit.side);
      setDrag(null);
    };
    const cancel = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", end); window.removeEventListener("keydown", esc); setDrag(null); };
    const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") { el.releasePointerCapture(e.pointerId); cancel(); } };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", end); el.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", esc);
  };

  // ---- resize one split: its ratio follows the pointer, keeping both sides at least MIN_PX ----
  const splitDrag = useRef<{ ratio: number; px: number } | null>(null);
  const dropHint = drag?.target ? layout.leaves.get(drag.target) : undefined;

  return (
    <div className="go-deck">
      <div ref={deckRef} className="go-deck-grid" data-dragging={drag ? "true" : undefined}>
        {views.map((v) => {
          if (!mounted.current.has(v.id)) return null;
          const r = layout.leaves.get(v.id);
          const label = v.label.toLowerCase();
          const chrome = (
            <>
              <button type="button" className="go-icon go-grip" onPointerDown={startDrag(v.id)}
                title={`Drag the ${label} onto another view: an edge puts it on that side, the middle swaps them`}>⠿</button>
              {v.tools}
              <button type="button" className="go-icon" onClick={() => wsApi.hideView(v.id)}
                title={`Hide the ${label} (its top-bar button brings it back in the same place)`}>⇤</button>
            </>
          );
          return (
            <div key={v.id} className="go-tile" data-dragged={drag?.id === v.id || undefined}
              style={r ? { ...pct(r), transition } : { display: "none" }}>
              {r && (v.overlay ? <div className="go-tile-chrome">{chrome}</div>
                : <div className="go-tile-head"><span>{v.label}</span><span className="go-spacer" />{chrome}</div>)}
              {v.node}
            </div>
          );
        })}
        {!drag && layout.splits.map((sp) => {
          const vertical = sp.dir === "row";
          const at = vertical ? sp.box.x + sp.box.w * sp.ratio : sp.box.y + sp.box.h * sp.ratio;
          const style = vertical
            ? { left: `${at * 100}%`, top: `${sp.box.y * 100}%`, height: `${sp.box.h * 100}%`, transition }
            : { top: `${at * 100}%`, left: `${sp.box.x * 100}%`, width: `${sp.box.w * 100}%`, transition };
          return (
            <Splitter key={sp.id} orientation={vertical ? "vertical" : "horizontal"} label="Drag to resize these two views" style={style}
              onStart={() => {
                const box = deckRef.current?.getBoundingClientRect();
                splitDrag.current = { ratio: sp.ratio, px: Math.max(1, vertical ? (box?.width ?? 1) * sp.box.w : (box?.height ?? 1) * sp.box.h) };
                setResizing(true);
              }}
              onDrag={(d) => {
                const s0 = splitDrag.current; if (!s0) return;
                const min = Math.min(0.45, MIN_PX / s0.px);
                wsApi.setRatio(sp.id, Math.max(min, Math.min(1 - min, s0.ratio + d / s0.px)));
              }}
              onEnd={() => { splitDrag.current = null; setResizing(false); }}
              onReset={() => wsApi.setRatio(sp.id, 0.5)} />
          );
        })}
        {dropHint && drag && <div className="go-drop-hint" style={pct(dropRect(dropHint, drag.side))} />}
      </div>
      {!layout.leaves.size && <div className="go-deck-empty">{empty}</div>}
    </div>
  );
}
