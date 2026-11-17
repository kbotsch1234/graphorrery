import { useEffect, useState, type ReactNode } from "react";
import { FLY_SOURCES, SLIDERS, SECTIONS, POSITIONS, positionOf, valueAt, type SliderSection, type SliderSpec } from "../model/viewSliders";
import { hslToHex } from "../model/palette";
import { useSliderPrefs, type SliderPrefs } from "../hooks/useSliderPrefs";
import { SliderRangesDialog } from "./SliderRangesDialog";
import type { GraphorreryState } from "../hooks/useGraphorreryState";
import type { WorkspaceApi } from "../workspace/useWorkspace";

// ControlsPanel — the live view controls (model/viewSliders), in sections shown as cards that open from their header
// (which are open is kept in this browser; all start closed): Layout (the physics, the wall and its drag
// tickets), Nodes (size, size by links), Edges (opacity and colour, kept per theme), Selection (highlight colour,
// halo, tint), Camera, Large graphs (folding on load, what double-click expands, drag reach), Performance, and Search
// (the Cypher tab's click-to-insert shortcuts, off by default). Every change applies
// to the running view (no layout restart) and is saved to GraphOrrery's settings folder; Defaults restores them all.
// "Slider ranges…" re-ranges any slider (min, max, response curve) for this browser. Workspace: how panels move
// (drawer or snap) and a reset of the layout.

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

// a slider whose last position is Infinity (spec.infinite) asks for a confirmation there before it applies
function ViewSlider({ spec, s, prefs }: { spec: SliderSpec; s: GraphorreryState; prefs: SliderPrefs }) {
  const range = prefs.rangeOf(spec.key);
  const value = spec.read(s.view, s.theme);
  const [asking, setAsking] = useState(false);
  const shown = spec.format ? spec.format(value) : String(value);
  const write = (x: number) => s.setView((v) => spec.write(v, x, s.theme));
  // (with an Infinity position, the finite range spans the positions below the last; with an off position, those above
  // the first)
  const pos = spec.infinite ? (value === Infinity ? POSITIONS : Math.round((positionOf(value, range) * (POSITIONS - 1)) / POSITIONS))
    : spec.offAtMin ? (value === 0 ? 0 : 1 + Math.round((positionOf(value, range) * (POSITIONS - 1)) / POSITIONS))
    : positionOf(value, range);
  return (
    <div className="go-slider-wrap">
      <label className="go-slider" title={spec.hint}>
        <span className="go-slider-head"><span>{spec.label}</span><span className="go-muted">{asking ? "∞ ?" : shown}</span></span>
        <input type="range" min={0} max={POSITIONS} step={1} value={asking ? POSITIONS : pos}
          onChange={(e) => {
            const p = Number(e.target.value);
            if (spec.infinite && p >= POSITIONS) { if (value !== Infinity) setAsking(true); return; }
            setAsking(false);
            if (spec.offAtMin) { write(p <= 0 ? 0 : valueAt(((p - 1) * POSITIONS) / (POSITIONS - 1), range, spec.integer)); return; }
            write(valueAt(spec.infinite ? (p * POSITIONS) / (POSITIONS - 1) : p, range, spec.integer));
          }} />
      </label>
      {asking && spec.infinite && (
        <div className="go-confirm" role="alertdialog" aria-label={`${spec.label}: confirm infinity`}>
          <span>{spec.infinite.confirm}</span>
          <span className="go-row">
            <button type="button" onClick={() => { write(Infinity); setAsking(false); }}>Use ∞</button>
            <button type="button" onClick={() => setAsking(false)}>Cancel</button>
          </span>
        </div>
      )}
    </div>
  );
}

// the colour a section's sliders make, shown beside its heading
function sectionSwatch(section: SliderSection, s: GraphorreryState): string | null {
  if (section === "Edges") { const e = s.view.edges[s.theme]; return hex(hslToHex(e.h, e.s / 100, e.l / 100)); }
  if (section === "Selection") return hex(s.highlight);
  return null;
}

// a settings section as a CARD: only its header shows until it is opened (the native disclosure element — keyboard and
// screen readers work as they do for any <details>)
function SettingsCard({ title, open, onToggle, children }: { title: ReactNode; open: boolean; onToggle: (open: boolean) => void; children: ReactNode }) {
  return (
    <details className="go-card" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary className="go-card-head">{title}</summary>
      <div className="go-card-body">{children}</div>
    </details>
  );
}

// which cards are open, kept in this browser (all start closed)
const OPEN_STORE = "graphorrery.settings.open";
function useOpenCards() {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(OPEN_STORE) ?? "[]") as string[]); } catch { return new Set(); }
  });
  useEffect(() => { localStorage.setItem(OPEN_STORE, JSON.stringify([...open])); }, [open]);
  const toggle = (id: string, on: boolean) => setOpen((cur) => {
    if (cur.has(id) === on) return cur;
    const next = new Set(cur); if (on) next.add(id); else next.delete(id); return next;
  });
  return { isOpen: (id: string) => open.has(id), toggle };
}

export function ControlsPanel({ s, wsApi }: { s: GraphorreryState; wsApi: WorkspaceApi }) {
  const prefs = useSliderPrefs();
  const [rangesOpen, setRangesOpen] = useState(false);
  const cards = useOpenCards();
  return (
    <div className="go-rail-content">
      {SECTIONS.map((section) => {
        const swatch = sectionSwatch(section, s);
        return (
          <SettingsCard key={section} open={cards.isOpen(section)} onToggle={(on) => cards.toggle(section, on)} title={<>
            {section}
            {section === "Edges" && <span className="go-muted"> · {s.theme} theme</span>}
            {swatch && <span className="go-swatch" style={{ background: swatch }} />}
          </>}>
            {SLIDERS.filter((x) => x.section === section).map((spec) => <ViewSlider key={spec.key} spec={spec} s={s} prefs={prefs} />)}
            {section === "Edges" && (
              <div className="go-row">
                <button type="button" title={`Set this theme's links to a plain 50 % grey (no saturation, lightness 50); hue and opacity stay`}
                  onClick={() => s.setView((v) => ({ ...v, edges: { ...v.edges, [s.theme]: { ...v.edges[s.theme], s: 0, l: 50 } } }))}>50 % grey</button>
              </div>
            )}
            {section === "Camera" && (
              <fieldset className="go-checks" title="Which picks fly the camera to what they picked">
                <legend className="go-muted">Fly to</legend>
                {FLY_SOURCES.map((f) => (
                  <label key={f.key}>
                    <input type="checkbox" checked={s.view.camera.fly[f.key]}
                      onChange={(e) => s.setView((v) => ({ ...v, camera: { ...v.camera, fly: { ...v.camera.fly, [f.key]: e.target.checked } } }))} />
                    {f.label}
                  </label>
                ))}
                <label title="On: a flight to more than 3 nodes lands far enough out to show them all. Off: it lands at the fly-in distance on their centre.">
                  <input type="checkbox" checked={s.view.camera.frameGroups}
                    onChange={(e) => s.setView((v) => ({ ...v, camera: { ...v.camera, frameGroups: e.target.checked } }))} />
                  Frame a whole group
                </label>
              </fieldset>
            )}
            {section === "Large graphs" && (
              <fieldset className="go-checks">
                <label title="Off: double-clicking a node that holds folded nodes shows the next level. On: it shows its whole folded tree (as its tree icon does).">
                  <input type="checkbox" checked={s.view.graph.expandTree}
                    onChange={(e) => s.setView((v) => ({ ...v, graph: { ...v.graph, expandTree: e.target.checked } }))} />
                  Double-click expands the whole tree
                </label>
              </fieldset>
            )}
            {section === "Performance" && (
              <fieldset className="go-checks">
                <label title="Off by default. On: when the browser has reported the CPU under serious or critical load for 10 s while the layout runs, the layout pauses; the notice goes as soon as the load eases (Chrome and Edge only; the browser's own judgement of load, which may not match Task Manager)">
                  <input type="checkbox" checked={s.view.performance.cpuPressure}
                    onChange={(e) => s.setView((v) => ({ ...v, performance: { ...v.performance, cpuPressure: e.target.checked } }))} />
                  Pause the layout under sustained CPU load
                </label>
              </fieldset>
            )}
            {section === "Search" && (
              <fieldset className="go-checks">
                <label title="Off by default. On: in the Cypher tab, a click on a pattern, property or value in the Schema writes it into the query at the cursor (on the variable the query already uses for that table), and Insert picked writes the picked nodes' ids. For people who write Cypher; to ask in plain words, use a Cypher note instead.">
                  <input type="checkbox" checked={s.view.search.cypherShortcuts}
                    onChange={(e) => s.setView((v) => ({ ...v, search: { ...v.search, cypherShortcuts: e.target.checked } }))} />
                  Cypher shortcuts
                </label>
              </fieldset>
            )}
          </SettingsCard>
        );
      })}
      <div className="go-row">
        <button type="button" onClick={s.resetView} title="Restore every control to its default value">Defaults</button>
        <button type="button" onClick={() => setRangesOpen(true)} title="Set each slider's min, max and response">Slider ranges…</button>
      </div>
      <SettingsCard title="Workspace" open={cards.isOpen("Workspace")} onToggle={(on) => cards.toggle("Workspace", on)}>
        <div className="go-row" role="group" aria-label="panel motion" title="How views and rails open and close">
          <span className="go-muted">Panels</span>
          <span className="go-seg">
            {(["drawer", "snap"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={wsApi.ws.motion === m} onClick={() => wsApi.setMotion(m)}>
                {m === "drawer" ? "Drawer" : "Snap"}</button>
            ))}
          </span>
        </div>
        <div className="go-row">
          <button type="button" onClick={wsApi.resetWorkspace} title="Back to the default layout: graph over search on the left, inspector over code on the right; rails open">Reset workspace</button>
        </div>
      </SettingsCard>
      {rangesOpen && <SliderRangesDialog prefs={prefs} onClose={() => setRangesOpen(false)} />}
    </div>
  );
}
