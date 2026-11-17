// ported from ui/src/ds/Splitter.tsx (ProteinGraph viewer); GraphOrrery's own copy from here on.
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";

// Splitter — a drag handle on a border between two resizable regions. It reports the pointer's TOTAL movement since
// the drag began (px along its axis: x for a vertical bar, y for a horizontal one) so the owner applies it to the
// sizes it captured at onStart; double-click asks the owner to reset. Positioning is the caller's (`style`); the look
// is .go-splitter in styles.css. Keyboard: arrows nudge by 16 px, Enter resets.

interface SplitterProps {
  orientation: "vertical" | "horizontal";   // vertical = a column border (drag left/right)
  onStart?: () => void;
  onDrag: (deltaPx: number) => void;
  onEnd?: () => void;
  onReset?: () => void;
  label?: string;
  style?: CSSProperties;
}

export function Splitter({ orientation, onStart, onDrag, onEnd, onReset, label = "Drag to resize", style }: SplitterProps) {
  const vertical = orientation === "vertical";
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.dataset.dragging = "true";
    const start = vertical ? e.clientX : e.clientY;
    onStart?.();
    const move = (ev: PointerEvent) => onDrag((vertical ? ev.clientX : ev.clientY) - start);
    const up = () => {
      delete el.dataset.dragging;
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      onEnd?.();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = vertical ? { ArrowLeft: -16, ArrowRight: 16 } : { ArrowUp: -16, ArrowDown: 16 };
    const step = steps[e.key];
    if (step) { e.preventDefault(); onStart?.(); onDrag(step); onEnd?.(); }
    else if (e.key === "Enter" && onReset) { e.preventDefault(); onReset(); }
  };
  return (
    <div className={`go-splitter go-splitter-${orientation}`} role="separator" aria-orientation={orientation}
      aria-label={label} title={onReset ? `${label} · double-click to reset` : label} tabIndex={0}
      onPointerDown={down} onDoubleClick={onReset} onKeyDown={key} style={style} />
  );
}
