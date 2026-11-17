// cypher/cypherBuilder — the Cypher tab's click-to-insert: the text a click in the Schema (a table's pattern, a property,
// one of its values) or Insert picked puts into the editor. A property is written on the variable the query already binds
// to its table ((n:CodeNode), [l:LINK]), else on the variable the pattern would bind; a condition after another one in a
// WHERE gets an AND. React-free; works from the engine's vocabulary, naming no table or property itself.
import type { Vocabulary } from "./cypherClient";

// a Cypher string literal (the engine takes backslash escapes, not doubled quotes)
export const cypherString = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

const DEFAULT_NODE_VAR = "n", DEFAULT_LINK_VAR = "l";
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// the variable `query` binds to `table`, else the default for a node / link table
export function varFor(query: string, table: string, rel: boolean): string {
  const m = new RegExp(rel ? `\\[\\s*(\\w+)\\s*:\\s*${esc(table)}\\b` : `\\(\\s*(\\w+)\\s*:\\s*${esc(table)}\\b`).exec(query);
  return m?.[1] ?? (rel ? DEFAULT_LINK_VAR : DEFAULT_NODE_VAR);
}

// a MATCH for the table: a node table on its own, a link table between its endpoint tables
export function patternFor(vocab: Vocabulary, table: string, rel: boolean): string {
  if (!rel) return `MATCH (${DEFAULT_NODE_VAR}:${table})\nWHERE `;
  const c = vocab.connections[table]?.[0];
  return `MATCH (a:${c?.from ?? ""})-[${DEFAULT_LINK_VAR}:${table}]->(b:${c?.to ?? ""})\nWHERE `;
}

// a condition, with AND when it follows another condition of a WHERE (`before` = the query up to the cursor)
export function condition(before: string, expr: string): string {
  const tail = before.trimEnd();
  const afterCondition = /['"\w)\]]$/.test(tail) && !/\b(WHERE|AND|OR|NOT|XOR)$/i.test(tail);
  const inWhere = /\bWHERE\b(?![\s\S]*\b(RETURN|WITH|MATCH)\b)/i.test(tail);
  return afterCondition && inWhere ? `AND ${expr}` : expr;
}

export const propertyExpr = (variable: string, prop: string) => `${variable}.${prop}`;
export const valueExpr = (variable: string, prop: string, value: string) => `${variable}.${prop} = ${cypherString(value)}`;

// whether a query (strings and comments aside) contains a statement that changes or loads data — a query from a note is
// only loaded, not run, when it does
export function writesData(query: string): boolean {
  const code = query.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, "''").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
  return /\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|DROP|ALTER|COPY|INSTALL|LOAD|ATTACH|IMPORT|EXPORT)\b/i.test(code);
}

// the picked nodes as a condition on the node table's primary key: = for one, IN [...] for several
export function pickedExpr(vocab: Vocabulary, query: string, ids: readonly string[]): string | null {
  const table = vocab.nodeLabels.find((t) => vocab.properties[t]?.some((p) => p.primaryKey));
  const key = table ? vocab.properties[table].find((p) => p.primaryKey)!.name : null;
  if (!table || !key || !ids.length) return null;
  const v = varFor(query, table, false);
  return ids.length === 1 ? `${v}.${key} = ${cypherString(ids[0])}` : `${v}.${key} IN [${ids.map(cypherString).join(", ")}]`;
}
