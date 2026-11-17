import { useMemo } from "react";
import { CODE_NODE_PROPERTIES } from "../model/codeNodeSchema";
import { linksByRelation } from "../model/neighbourhood";
import type { GraphorreryState } from "../hooks/useGraphorreryState";

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
const MAX_LIST = 200;

// Inspector — the picked node: its label, its Properties (every field of the Cypher CodeNode table, by the names a query
// uses — model/codeNodeSchema), number of links, and its links grouped by relation,
// outgoing (→) and incoming (←), each with graphify's confidence. Clicking a linked node picks it and eases the camera
// onto it. Focus keeps the picked nodes and everything within Depth hops (0 = the picked nodes alone) lit and fades the rest. Several picked nodes
// are listed instead (click one to go to it).
export function Inspector({ s }: { s: GraphorreryState }) {
  const id = s.picked.size === 1 ? [...s.picked][0] : null;
  const n = id ? s.byId.get(id) : undefined;
  const links = useMemo(() => (id && s.neighbourhood ? linksByRelation(s.neighbourhood, id) : null), [id, s.neighbourhood]);
  const swatch = (nodeId: string) => { const c = s.byId.get(nodeId)?.community; return hex(c == null ? 0 : s.colors.get(c) ?? 0); };
  const go = (nodeId: string, sub?: string) => (
    <button type="button" className="go-link" onClick={() => s.goTo(nodeId, "inspector")} title={s.byId.get(nodeId)?.sourceFile ?? ""}>
      <span className="go-swatch" style={{ background: swatch(nodeId) }} />
      <span className="go-cname">{s.byId.get(nodeId)?.label ?? nodeId}</span>
      {sub && <span className="go-muted">{sub}</span>}
    </button>
  );
  return (
    <div className="go-inspector">
      <div className="go-focus">
        <label title="Keep the picked nodes and their neighbourhood lit; fade the rest">
          <input type="checkbox" checked={s.focus.on} onChange={(e) => s.setFocus((f) => ({ ...f, on: e.target.checked }))} /> Focus
        </label>
        <label className="go-focus-depth" title="How many hops from the picked nodes stay lit (0: only the picked nodes)">
          Depth <input type="range" min={0} max={4} step={1} value={s.focus.depth}
            onChange={(e) => s.setFocus((f) => ({ ...f, depth: Number(e.target.value) }))} /> {s.focus.depth}
        </label>
        {s.focusSet && <span className="go-muted">{s.focusSet.size} lit</span>}
      </div>
      {n && links ? (
        <>
          <div className="go-readout-title">{n.label}</div>
          <table className="go-props" aria-label="properties">
            <tbody>
              {CODE_NODE_PROPERTIES.map((p) => { const v = p.fromModel(n); return (
                <tr key={p.name}><th>{p.name}</th><td title={v == null ? "" : String(v)}>{v == null ? <span className="go-muted">null</span> : String(v)}</td></tr>
              ); })}
            </tbody>
          </table>
          <div className="go-muted">{links.total} links</div>
          {links.byRelation.map((g) => (
            <section key={g.relation} className="go-rel">
              <h3>{g.relation} <span className="go-muted">{g.out.length + g.in.length}</span></h3>
              <ul>
                {g.out.slice(0, MAX_LIST).map((l, i) => <li key={`o${i}`}><span className="go-dir">→</span>{go(l.target, l.confidence)}</li>)}
                {g.in.slice(0, MAX_LIST).map((l, i) => <li key={`i${i}`}><span className="go-dir">←</span>{go(l.source, l.confidence)}</li>)}
              </ul>
            </section>
          ))}
        </>
      ) : s.picked.size > 1 ? (
        <>
          <div className="go-readout-title">{s.picked.size} nodes picked</div>
          <ul>{[...s.picked].slice(0, MAX_LIST).map((p) => <li key={p}>{go(p)}</li>)}</ul>
          {s.picked.size > MAX_LIST && <div className="go-muted">… and {s.picked.size - MAX_LIST} more</div>}
        </>
      ) : <div className="go-muted">Pick a node to inspect it.</div>}
    </div>
  );
}
