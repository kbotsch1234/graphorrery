// adapted from ui/src/ds/DockPanel.tsx (ProteinGraph viewer); GraphOrrery's own from here on.
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { MOTION_MS, type Motion, type RailState } from "./useWorkspace";

// Rail — an edge-docked panel: expanded = a header (title + collapse ‹ / ›) over a scrolling body, with a drag handle
// on its inner edge to resize; collapsed = a narrow strip at the browser edge with the title written vertically (click
// to expand). Collapsing slides (drawer motion) or snaps.

interface RailProps {
  side: "left" | "right";
  title: string;
  state: RailState;
  motion: Motion;
  onChange: (patch: Partial<RailState>) => void;
  // tabs in the header (the header IS the tab bar, so it stays put while the body scrolls); the strip lists them all
  tabs?: { id: string; label: string }[];
  activeTab?: string;
  onTab?: (id: string) => void;
  children: ReactNode;
}

const STRIP_PX = 24, MIN_W = 180, MAX_W = 480;

export function Rail({ side, title, state, motion, onChange, tabs, activeTab, onTab, children }: RailProps) {
  const stripTitle = tabs ? tabs.map((t) => t.label).join(" · ") : title;
  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX, startW = state.width;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      onChange({ width: Math.max(MIN_W, Math.min(MAX_W, side === "left" ? startW + dx : startW - dx)) });
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <aside className={`go-rail go-rail-${side}${state.collapsed ? " go-rail-collapsed" : ""}`} aria-label={title}
      style={{ width: state.collapsed ? STRIP_PX : state.width, transition: motion === "drawer" ? `width ${MOTION_MS}ms ease` : "none" }}>
      {state.collapsed ? (
        <button type="button" className="go-rail-strip" onClick={() => onChange({ collapsed: false })} title={`Show ${stripTitle}`}>
          <span className="go-rail-strip-label">{stripTitle}</span>
        </button>
      ) : (
        <>
          <header className="go-rail-head">
            {tabs ? (
              <span className="go-rail-tabs" role="tablist">
                {tabs.map((t) => (
                  <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} onClick={() => onTab?.(t.id)}>{t.label}</button>
                ))}
              </span>
            ) : <span>{title}</span>}
            <button type="button" className="go-icon" onClick={() => onChange({ collapsed: true })} title={`Collapse ${title} to the edge`}>
              {side === "left" ? "‹" : "›"}
            </button>
          </header>
          <div className="go-rail-body">{children}</div>
          <div className={`go-rail-resize go-rail-resize-${side}`} onPointerDown={startResize} role="separator" aria-orientation="vertical" title="Drag to resize" />
        </>
      )}
    </aside>
  );
}
