// ported from ui/src/components/design/advanced/cypherComplete.ts (ProteinGraph viewer); GraphOrrery's own from here on.
// cypher/cypherComplete — the Cypher editor's autocomplete, built ONLY from the engine's Vocabulary (labels, properties
// and their values, functions), so a schema change reaches the editor with no edit here. The cursor context is read from
// the text before the cursor; variable → label bindings from the whole query ("(a:Label" / "[e:Label"). Contexts: a label
// after "(x:" / "[x:"; a property after "x." or inside "(x:Label {"; a value after "x.prop = '" (or "x.prop = ") or
// "{prop: '"; a table function after CALL; otherwise keywords, scalar functions and the query's variables. React-free.

import { snippetCompletion, type Completion, type CompletionContext, type CompletionResult, type CompletionSource } from "@codemirror/autocomplete";
import type { Vocabulary, VocabProperty } from "./cypherClient";

// the read-only Cypher clause / operator words (the language, not the schema)
const KEYWORDS = [
  "MATCH", "OPTIONAL MATCH", "WHERE", "RETURN", "WITH", "UNWIND", "ORDER BY", "SKIP", "LIMIT", "DISTINCT", "AS",
  "AND", "OR", "XOR", "NOT", "IN", "IS NULL", "IS NOT NULL", "CONTAINS", "STARTS WITH", "ENDS WITH",
  "CASE", "WHEN", "THEN", "ELSE", "END", "CALL", "YIELD", "UNION", "UNION ALL", "EXISTS", "ASC", "DESC",
  "TRUE", "FALSE", "NULL",
];
const WORD = /^\w*$/;

// variable → label, from every "(v:Label" / "[v:Label" in the query
function bindings(doc: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of doc.matchAll(/[([]\s*(\w+)\s*:\s*`?(\w+)`?/g)) out.set(m[1], m[2]);
  return out;
}

// the properties a variable can carry: its bound label's, or (unbound) every label's, de-duplicated by name
function propsOf(v: Vocabulary, label: string | undefined): VocabProperty[] {
  if (label && v.properties[label]) return v.properties[label];
  const seen = new Map<string, VocabProperty>();
  for (const ps of Object.values(v.properties)) for (const p of ps) if (!seen.has(p.name)) seen.set(p.name, p);
  return [...seen.values()];
}

const propOptions = (ps: VocabProperty[]): Completion[] =>
  ps.map((p) => ({ label: p.name, type: "property", detail: p.type.toLowerCase(),
    info: p.values?.length ? `${p.values.length} value${p.values.length === 1 ? "" : "s"}: ${p.values.slice(0, 12).join(", ")}${p.values.length > 12 ? ", …" : ""}` : undefined }));

// inside an open string literal on this line (odd count of unescaped single / double quotes)
function inString(line: string): boolean {
  let q: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "\\") { i++; continue; }
    if (q) { if (c === q) q = null; } else if (c === "'" || c === '"') q = c;
  }
  return q !== null;
}

export function cypherCompletionSource(vocab: Vocabulary | null): CompletionSource {
  return (ctx: CompletionContext): CompletionResult | null => {
    if (!vocab) return null;
    const doc = ctx.state.doc.toString();
    const before = doc.slice(0, ctx.pos);
    const line = before.slice(before.lastIndexOf("\n") + 1);
    if (/\/\//.test(line.replace(/'[^']*'|"[^"]*"/g, ""))) return null;   // in a line comment
    const bound = bindings(doc);

    // a VALUE: x.prop = '<partial>   (inside the quote)  or  x.prop =   (offers quoted values)
    const valQuoted = /(\w+)\.(\w+)\s*(?:=|<>|IN\s*\[[^\]]*)\s*(['"])([^'"]*)$/i.exec(line);
    if (valQuoted) {
      const p = propsOf(vocab, bound.get(valQuoted[1])).find((x) => x.name === valQuoted[2]);
      if (!p?.values?.length) return null;
      return { from: ctx.pos - valQuoted[4].length, options: p.values.map((val) => ({ label: val, type: "constant", detail: p.name })),
        validFor: /^[^'"]*$/ };
    }
    // a VALUE in a pattern map: (x:Label {prop: '<partial>
    const mapVal = /[([]\s*\w*\s*:\s*`?(\w+)`?\s*\{(?:[^}]*,)?\s*(\w+)\s*:\s*(['"])([^'"]*)$/.exec(line);
    if (mapVal) {
      const p = propsOf(vocab, mapVal[1]).find((x) => x.name === mapVal[2]);
      if (!p?.values?.length) return null;
      return { from: ctx.pos - mapVal[4].length, options: p.values.map((val) => ({ label: val, type: "constant", detail: p.name })),
        validFor: /^[^'"]*$/ };
    }
    if (inString(line)) return null;
    const valBare = /(\w+)\.(\w+)\s*(?:=|<>)\s*$/.exec(line);
    if (valBare) {
      const p = propsOf(vocab, bound.get(valBare[1])).find((x) => x.name === valBare[2]);
      if (!p?.values?.length) return null;
      return { from: ctx.pos, options: p.values.map((val) => ({ label: `'${val}'`, type: "constant", detail: p.name })) };
    }

    // a LABEL: (x:<partial>  /  [x:<partial>  /  (:<partial>
    const lab = /([([])\s*\w*\s*:\s*(\w*)$/.exec(line);
    if (lab) {
      const labels = lab[1] === "(" ? vocab.nodeLabels : vocab.relLabels;
      return { from: ctx.pos - lab[2].length, options: labels.map((l) => ({ label: l, type: "type", detail: lab[1] === "(" ? "node" : "link" })),
        validFor: WORD };
    }

    // a PROPERTY key in a pattern map: (x:Label {<partial>   /   (x:Label {a: 1, <partial>
    const mapKey = /[([]\s*\w*\s*:\s*`?(\w+)`?\s*\{(?:[^}]*,)?\s*(\w*)$/.exec(line);
    if (mapKey) return { from: ctx.pos - mapKey[2].length, options: propOptions(propsOf(vocab, mapKey[1])), validFor: WORD };

    // a PROPERTY: x.<partial>
    const prop = /(\w+)\.(\w*)$/.exec(line);
    if (prop) {
      if (/^\d+$/.test(prop[1])) return null;   // a decimal number, not a variable
      return { from: ctx.pos - prop[2].length, options: propOptions(propsOf(vocab, bound.get(prop[1]))), validFor: WORD };
    }

    // a TABLE FUNCTION after CALL
    const call = /\bCALL\s+(\w*)$/i.exec(line);
    if (call) {
      return { from: ctx.pos - call[1].length, validFor: WORD,
        options: vocab.functions.filter((f) => f.kind === "table").map((f) => snippetCompletion(`${f.name}(#{})${f.callSuffix ?? ""}`, { label: f.name, type: "function", detail: "table function", info: f.signature })) };
    }

    // otherwise: keywords, scalar functions, the query's variables — only once a word is started (or on Ctrl+Space)
    const word = ctx.matchBefore(/\w+/);
    if (!word && !ctx.explicit) return null;
    const from = word ? word.from : ctx.pos;
    const options: Completion[] = [
      ...KEYWORDS.map((k) => ({ label: k, type: "keyword", boost: 1 })),
      ...[...bound.keys()].map((name) => ({ label: name, type: "variable", detail: bound.get(name), boost: 2 })),
      ...vocab.functions.filter((f) => f.kind === "scalar").map((f) => snippetCompletion(`${f.name}(#{})`, { label: f.name, type: "function", info: f.signature })),
    ];
    return { from, options, validFor: WORD };
  };
}
