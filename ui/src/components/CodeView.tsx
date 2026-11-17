// ported from ui/src/ds/CodeEditor.tsx (ProteinGraph viewer); GraphOrrery's own copy from here on.
import { useEffect, useRef } from "react";
import { EditorView, highlightActiveLine, keymap, lineNumbers, Decoration, type DecorationSet } from "@codemirror/view";
import { Compartment, EditorState, StateEffect, StateField } from "@codemirror/state";
import { bracketMatching, HighlightStyle, LanguageDescription, syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { tags as t } from "@lezer/highlight";

// CodeView — a source file in CodeMirror 6: line numbers, syntax colours chosen from the file name (the language loads
// on demand from @codemirror/language-data, bundled — no network), read-only unless `editable`. A new `path` / `line`
// scrolls to the line and marks it. The file's own line ending (LF or CRLF) is kept, so a save does not rewrite every
// line. All colours are tokens (styles.css).

interface CodeViewProps {
  path: string;
  value: string;
  line: number | null;
  editable: boolean;
  onChange: (value: string) => void;
}

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword], class: "go-tok-kw" },
  { tag: [t.string, t.special(t.string), t.regexp], class: "go-tok-str" },
  { tag: [t.number, t.bool, t.null, t.atom], class: "go-tok-num" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], class: "go-tok-comment" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.standard(t.variableName)], class: "go-tok-fn" },
  { tag: [t.typeName, t.className, t.labelName, t.namespace], class: "go-tok-type" },
]);

// the marked line (the node's source_location)
const setMark = StateEffect.define<number | null>();
const markField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) if (e.is(setMark)) {
      if (e.value == null || e.value > tr.state.doc.lines) return Decoration.none;
      return Decoration.set([Decoration.line({ class: "go-code-mark" }).range(tr.state.doc.line(e.value).from)]);
    }
    return deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function CodeView({ path, value, line, editable, onChange }: CodeViewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange;
  const lang = useRef(new Compartment()).current;
  const edit = useRef(new Compartment()).current;

  // the editor is rebuilt per file (its line ending and language belong to the file)
  useEffect(() => {
    if (!hostRef.current) return;
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          EditorState.lineSeparator.of(value.includes("\r\n") ? "\r\n" : "\n"),
          lineNumbers(), highlightActiveLine(), history(), bracketMatching(), markField,
          syntaxHighlighting(highlight),
          lang.of([]),
          edit.of([EditorState.readOnly.of(!editable), EditorView.editable.of(editable)]),
          keymap.of([...historyKeymap, ...defaultKeymap]),
          EditorView.contentAttributes.of({ "aria-label": `source of ${path}`, spellcheck: "false" }),
          // sliceDoc joins lines with the file's own line ending (doc.toString() always uses LF)
          EditorView.updateListener.of((u) => { if (u.docChanged) onChangeRef.current(u.state.sliceDoc()); }),
        ],
      }),
    });
    viewRef.current = view;
    const desc = LanguageDescription.matchFilename(languages, path);
    if (desc) void desc.load().then((support) => { if (viewRef.current === view) view.dispatch({ effects: lang.reconfigure(support) }); });
    return () => { view.destroy(); viewRef.current = null; };
  }, [path]);  // eslint-disable-line react-hooks/exhaustive-deps

  // an external value change (a reload / discard) replaces the document
  useEffect(() => {
    const view = viewRef.current; if (!view) return;
    const cur = view.state.sliceDoc();
    if (cur !== value) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }, [value]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: edit.reconfigure([EditorState.readOnly.of(!editable), EditorView.editable.of(editable)]) });
  }, [editable, edit]);

  // scroll to the node's line and mark it
  useEffect(() => {
    const view = viewRef.current; if (!view) return;
    const n = line != null && line >= 1 && line <= view.state.doc.lines ? line : null;
    view.dispatch({ effects: [setMark.of(n), ...(n ? [EditorView.scrollIntoView(view.state.doc.line(n).from, { y: "center" })] : [])] });
  }, [path, line, value]);

  return <div ref={hostRef} className="go-code" />;
}
