import { useEffect, useState, type ReactNode } from "react";
import { useStoredHeight } from "../hooks/useStoredHeight";
import type { Vocabulary, VocabProperty } from "./cypherClient";

// SchemaView — the graph's schema as the engine reports it (cypherClient.loadVocabulary: show_tables, table_info,
// show_connection, and the data itself), for writing queries: each node table and link table with its pattern, then
// its properties — name, type, primary key — and what a WHERE clause can test: every value of a property with few (the
// first few shown, the rest one click away), a number's range, and whether some rows have no value. Counts (off by
// default) adds how many rows carry each value, how many have none and how many distinct values the rest have. Given
// `onInsert` (Settings → Search → Cypher shortcuts), a click on a pattern, a property or a value puts it into the query
// at the cursor (the Cypher tab writes it — see cypherBuilder). The frame is resized from its bottom-right corner; its
// height and Counts are kept in this browser. Nothing here names a table or property.

const PREVIEW = 8;
const COUNTS_STORE = "graphorrery.cypher.schemaCounts";

export type SchemaInsert =
  | { kind: "pattern"; table: string; rel: boolean }
  | { kind: "property"; table: string; rel: boolean; prop: string }
  | { kind: "value"; table: string; rel: boolean; prop: string; value: string };

// a pattern, property or value: a button that inserts it when shortcuts are on, else plain text
function Item({ onClick, title, children }: { onClick?: () => void; title: string; children: ReactNode }) {
  return onClick
    ? <button type="button" className="go-schema-val" onClick={onClick} title={title}>{children}</button>
    : <span className="go-schema-val">{children}</span>;
}

function Values({ p, counts, open, onToggle, onValue }: { p: VocabProperty; counts: boolean; open: boolean; onToggle: () => void; onValue?: (v: string) => void }) {
  const none = p.nulls ? <span className="go-muted"> · {counts ? `none on ${p.nulls.toLocaleString()}` : "or none"}</span> : null;
  if (p.counts) {
    const shown = open ? p.counts : p.counts.slice(0, PREVIEW);
    return (
      <>
        {shown.map((c) => (
          <Item key={c.value} onClick={onValue && (() => onValue(c.value))} title={`Insert ${p.name} = '${c.value}' at the cursor`}>
            <code>{c.value}</code>{counts && <span className="go-muted"> {c.n.toLocaleString()}</span>}
          </Item>
        ))}
        {p.counts.length > PREVIEW && (
          <button type="button" className="go-schema-more" aria-expanded={open} onClick={onToggle}>
            {open ? "fewer" : `all ${p.counts.length}`}</button>
        )}
        {none}
      </>
    );
  }
  const range = p.range ? `${p.range[0].toLocaleString()} – ${p.range[1].toLocaleString()}` : "";
  const distinct = counts ? `${(p.distinct ?? 0).toLocaleString()} distinct` : "";
  return <span className="go-muted">{[range, distinct].filter(Boolean).join(" · ") || "many"}{none}</span>;
}

export function SchemaView({ vocab, onInsert }: { vocab: Vocabulary; onInsert?: (x: SchemaInsert) => void }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [counts, setCounts] = useState(() => localStorage.getItem(COUNTS_STORE) === "1");
  useEffect(() => { localStorage.setItem(COUNTS_STORE, counts ? "1" : "0"); }, [counts]);
  const frame = useStoredHeight<HTMLDivElement>("graphorrery.cypher.schemaHeight");
  const toggle = (key: string) => setOpen((cur) => { const next = new Set(cur); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const tables = [...vocab.nodeLabels.map((name) => ({ name, rel: false })), ...vocab.relLabels.map((name) => ({ name, rel: true }))];
  return (
    <div className="go-schema" ref={frame.ref} style={frame.style}>
      <div className="go-schema-opts">
        <span className="go-muted">{onInsert ? "Click a pattern, property or value to put it in the query." : ""}</span>
        <label title="Show how many rows carry each value, how many have none, and how many distinct values a property has">
          <input type="checkbox" checked={counts} onChange={(e) => setCounts(e.target.checked)} /> Counts
        </label>
      </div>
      {tables.map(({ name, rel }) => (
        <div key={name}>
          <div className="go-schema-head">
            <Item onClick={onInsert && (() => onInsert({ kind: "pattern", table: name, rel }))} title="Insert a MATCH for this table at the cursor">
              <code>{rel ? (vocab.connections[name] ?? []).map((c) => `(:${c.from})-[:${name}]->(:${c.to})`).join("  ") : `(:${name})`}</code>
            </Item>
            <span className="go-muted">{rel ? "link" : "node"}</span>
          </div>
          <table className="go-table go-schema-table">
            <thead><tr><th>property</th><th>type</th><th>values</th></tr></thead>
            <tbody>{(vocab.properties[name] ?? []).map((p) => (
              <tr key={p.name}>
                <td>
                  <Item onClick={onInsert && (() => onInsert({ kind: "property", table: name, rel, prop: p.name }))} title={`Insert ${p.name} at the cursor`}>
                    <code>{p.name}</code></Item>
                  {p.primaryKey ? <span className="go-muted"> · key</span> : null}
                </td>
                <td className="go-muted">{p.type}</td>
                <td className="go-schema-vals">
                  <Values p={p} counts={counts} open={open.has(`${name}.${p.name}`)} onToggle={() => toggle(`${name}.${p.name}`)}
                    onValue={onInsert && ((value) => onInsert({ kind: "value", table: name, rel, prop: p.name, value }))} />
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
