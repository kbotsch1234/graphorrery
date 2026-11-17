// ported from ui/src/ds/CodeEditor.tsx + ui/src/components/design/advanced/CypherEditor.tsx (ProteinGraph viewer);
// GraphOrrery's own from here on.
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { EditorView, keymap, placeholder as cmPlaceholder } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, completionStatus, currentCompletions,
  startCompletion, type CompletionSource } from "@codemirror/autocomplete";
import { bracketMatching, HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { cypher } from "@codemirror/legacy-modes/mode/cypher";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { tags as t } from "@lezer/highlight";
import { useStoredHeight } from "../hooks/useStoredHeight";
import { cypherCompletionSource } from "./cypherComplete";
import type { Vocabulary } from "./cypherClient";

// CypherEditor — the Cypher tab's query input (CodeMirror 6): Cypher highlighting, the autocomplete built from the
// engine's vocabulary, history, bracket matching, shell-style Tab completion and Ctrl/⌘+Enter to run. The value is
// controlled; colours are the token classes in styles.css. Its frame is resized from the bottom-right corner and keeps
// that height in this browser.

const cypherLanguage = StreamLanguage.define(cypher);
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword], class: "go-tok-kw" },
  { tag: [t.string, t.special(t.string)], class: "go-tok-str" },
  { tag: [t.number, t.bool, t.null, t.atom], class: "go-tok-num" },
  { tag: [t.comment, t.lineComment, t.blockComment], class: "go-tok-comment" },
  { tag: [t.function(t.variableName), t.standard(t.variableName), t.propertyName], class: "go-tok-fn" },
  { tag: [t.typeName, t.className, t.labelName], class: "go-tok-type" },
]);

// SHELL-STYLE TAB COMPLETION. With the suggestion list open, Tab extends the word before the cursor to the longest
// prefix every remaining suggestion shares (case-insensitively, taking the suggestions' spelling) and keeps the list
// open; when nothing more is shared, or one suggestion is left, Tab accepts the highlighted one (snippets included).
// With no list open, Tab after a word opens the suggestions; anywhere else Tab is left to the browser (focus moves on).
function tabComplete(view: EditorView): boolean {
  const { state } = view;
  const pos = state.selection.main.head;
  if (completionStatus(state) === "active") {
    const labels = currentCompletions(state).map((c) => c.label);
    if (labels.length <= 1) return acceptCompletion(view);
    let lcp = labels[0];
    for (const l of labels) { let i = 0; while (i < lcp.length && i < l.length && lcp[i].toLowerCase() === l[i].toLowerCase()) i++; lcp = lcp.slice(0, i); }
    const line = state.doc.lineAt(pos);
    const typed = /[\w.]*$/.exec(state.sliceDoc(line.from, pos))![0].split(".").pop() ?? "";
    if (lcp.length > typed.length && lcp.toLowerCase().startsWith(typed.toLowerCase())) {
      view.dispatch({ changes: { from: pos - typed.length, to: pos, insert: lcp }, selection: { anchor: pos - typed.length + lcp.length } });
      return true;
    }
    return acceptCompletion(view);
  }
  if (/\w$/.test(state.sliceDoc(Math.max(0, pos - 1), pos))) return startCompletion(view);
  return false;
}

// what the panel can do to the editor: put text at the cursor (replacing a selection), with a space before it when it
// would otherwise run into the word before, and focus the editor; read the query up to the cursor
export interface CypherEditorApi { insert: (text: string) => void; textBefore: () => string }

interface CypherEditorProps {
  value: string;
  onChange: (value: string) => void;
  onRun: () => void;
  vocabulary: Vocabulary | null;
  apiRef?: MutableRefObject<CypherEditorApi | null>;
}

export function CypherEditor({ value, onChange, onRun, vocabulary, apiRef }: CypherEditorProps) {
  const frame = useStoredHeight<HTMLDivElement>("graphorrery.cypher.editorHeight");
  const hostRef = frame.ref;
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange;
  const onRunRef = useRef(onRun); onRunRef.current = onRun;
  const completions = useMemo(() => cypherCompletionSource(vocabulary), [vocabulary]);
  const completionsRef = useRef<CompletionSource>(completions); completionsRef.current = completions;

  // the editor is built once per mount; value / callbacks / completions are read through refs or synced below
  useEffect(() => {
    if (!hostRef.current) return;
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(), bracketMatching(), closeBrackets(), syntaxHighlighting(highlight), cypherLanguage,
          autocompletion({ override: [(ctx) => completionsRef.current(ctx)], icons: false }),
          keymap.of([
            { key: "Mod-Enter", run: () => { onRunRef.current(); return true; } },
            { key: "Tab", run: tabComplete },
            ...closeBracketsKeymap, ...completionKeymap, ...historyKeymap, ...defaultKeymap,
          ]),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": "Cypher query", spellcheck: "false" }),
          cmPlaceholder("MATCH (n:CodeNode) RETURN n.label LIMIT 10   — Ctrl+Enter runs, Tab completes"),
          EditorView.updateListener.of((u) => { if (u.docChanged) onChangeRef.current(u.state.doc.toString()); }),
        ],
      }),
    });
    viewRef.current = view;
    if (apiRef) apiRef.current = {
      insert: (text) => {
        const { from, to } = view.state.selection.main;
        const pad = from > 0 && /\S/.test(view.state.sliceDoc(from - 1, from)) ? " " : "";
        view.dispatch({ changes: { from, to, insert: pad + text }, selection: { anchor: from + pad.length + text.length }, scrollIntoView: true });
        view.focus();
      },
      textBefore: () => view.state.sliceDoc(0, view.state.selection.main.from),
    };
    return () => { view.destroy(); viewRef.current = null; if (apiRef) apiRef.current = null; };
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  // an external value change (an example loaded into the editor) replaces the document
  useEffect(() => {
    const view = viewRef.current; if (!view) return;
    const cur = view.state.doc.toString();
    if (cur !== value) view.dispatch({ changes: { from: 0, to: cur.length, insert: value } });
  }, [value]);

  return <div ref={hostRef} className="go-cypher-editor" style={frame.style} />;
}
