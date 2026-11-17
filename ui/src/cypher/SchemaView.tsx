import type { Vocabulary } from "./cypherClient";

// SchemaView — the graph's schema as the engine reports it (cypherClient.loadVocabulary: show_tables, table_info,
// show_connection), for writing queries: each node table and link table with its pattern, then its properties — name,
// type, primary key, and the values a property takes when it has only a few. Nothing here names a table or property.

const SHOWN_VALUES = 10;

export function SchemaView({ vocab }: { vocab: Vocabulary }) {
  const tables = [...vocab.nodeLabels.map((name) => ({ name, rel: false })), ...vocab.relLabels.map((name) => ({ name, rel: true }))];
  return (
    <div className="go-schema">
      {tables.map(({ name, rel }) => (
        <div key={name}>
          <div className="go-schema-head">
            <code>{rel ? (vocab.connections[name] ?? []).map((c) => `(:${c.from})-[:${name}]->(:${c.to})`).join("  ") : `(:${name})`}</code>
            <span className="go-muted">{rel ? "link" : "node"}</span>
          </div>
          <table className="go-table">
            <thead><tr><th>property</th><th>type</th><th>values</th></tr></thead>
            <tbody>{(vocab.properties[name] ?? []).map((p) => (
              <tr key={p.name}>
                <td><code>{p.name}</code>{p.primaryKey ? <span className="go-muted"> · key</span> : null}</td>
                <td className="go-muted">{p.type}</td>
                <td title={p.values?.join(", ")}>{p.values ? `${p.values.slice(0, SHOWN_VALUES).join(", ")}${p.values.length > SHOWN_VALUES ? `, … (${p.values.length})` : ""}` : <span className="go-muted">many</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
