import { useEffect } from "react";
import { SLIDERS, type SliderRange } from "../model/viewSliders";
import type { SliderPrefs } from "../hooks/useSliderPrefs";
import { NumberField } from "./NumberField";

// a chevron step for a slider's min / max: a round 1-2-5 number near a twentieth of its default span
function stepOf(r: SliderRange): number {
  const raw = (r.max - r.min) / 20, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  return Number(((f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * mag).toPrecision(1));
}

// SliderRangesDialog — re-range the view sliders: per slider its Min, Max and Response (the curve that spreads the
// slider's fixed positions across the range: 1 = linear, > 1 finer near Min, < 1 finer near Max). Changes apply live
// and are kept in this browser. Esc or Close dismisses.
export function SliderRangesDialog({ prefs, onClose }: { prefs: SliderPrefs; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const set = (key: string, r: SliderRange, patch: Partial<SliderRange>) => {
    const next = { ...r, ...patch };
    if (Number.isFinite(next.min) && Number.isFinite(next.max) && next.max > next.min && next.curve > 0) prefs.setRange(key, next);
  };
  return (
    <div className="go-scrim" onMouseDown={onClose}>
      <section className="go-dialog" role="dialog" aria-label="Slider ranges" onMouseDown={(e) => e.stopPropagation()}>
        <header className="go-dialog-head">
          <h2>Slider ranges</h2>
          <span className="go-muted">Response: 1 = linear · above 1 = finer near Min · below 1 = finer near Max</span>
        </header>
        <table className="go-ranges">
          <thead><tr><th>Slider</th><th>Min</th><th>Max</th><th>Response</th><th /></tr></thead>
          <tbody>
            {SLIDERS.map((s) => {
              const r = prefs.rangeOf(s.key);
              return (
                <tr key={s.key}>
                  <td title={s.hint}><span className="go-muted">{s.section} · </span>{s.label}{prefs.isOverridden(s.key) ? " •" : ""}</td>
                  <td><NumberField value={r.min} step={stepOf(s.range)} ariaLabel={`${s.label} min`}
                    onChange={(v) => set(s.key, r, { min: v })} /></td>
                  <td><NumberField value={r.max} step={stepOf(s.range)} ariaLabel={`${s.label} max`}
                    onChange={(v) => set(s.key, r, { max: v })} /></td>
                  <td className="go-curve">
                    <input type="range" min={-2} max={2} step={0.05} value={Math.log2(r.curve)} aria-label={`${s.label} response`}
                      onChange={(e) => set(s.key, r, { curve: Math.round(Math.pow(2, Number(e.target.value)) * 100) / 100 })} />
                    <span className="go-muted">{r.curve.toFixed(2)}</span>
                  </td>
                  <td><button type="button" disabled={!prefs.isOverridden(s.key)} onClick={() => prefs.resetRange(s.key)}>Reset</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <footer className="go-dialog-foot">
          <span className="go-muted">• = your own range (kept in this browser)</span>
          <span className="go-spacer" />
          <button type="button" onClick={prefs.resetAll}>Reset all</button>
          <button type="button" onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>
  );
}
