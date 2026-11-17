import { lazy, Suspense, useState } from "react";
import type { CodeNode } from "../model/graphifyModel";
import { useSourceFile } from "../hooks/useSourceFile";

// CodePanel — the picked node's source file, scrolled to its line: read-only by default; Edit makes it editable, Save
// writes it only if the file on disk is unchanged since it was opened (else the conflict is shown and Reload discards
// the edits); Open in IDE opens the file at the line in the developer's own editor. Not an IDE: no git, formatting or
// project tooling — the IDE and git pick a saved change up like any other edit. While a file has unsaved edits it stays
// open even if the selection moves on. The editor (CodeMirror) is loaded on first use.
const CodeView = lazy(() => import("./CodeView").then((m) => ({ default: m.CodeView })));

export function CodePanel({ node }: { node: CodeNode | null }) {
  const f = useSourceFile(node?.sourceFile ?? null);
  const [editing, setEditing] = useState(false);
  const line = node && node.sourceFile === f.path ? node.line : null;
  if (!f.path) return <div className="go-code-panel go-muted go-pad">{node ? "This node has no source file." : "Pick a node to see its source."}</div>;
  const held = f.dirty && node?.sourceFile !== f.path;
  return (
    <div className="go-code-panel">
      <div className="go-code-bar">
        <span className="go-code-path" title={f.path}>{f.path}{line ? `:${line}` : ""}{f.dirty ? " •" : ""}</span>
        <span className="go-spacer" />
        {editing ? (
          <>
            <button type="button" disabled={!f.dirty || f.saving} onClick={() => void f.save()} title="Write the file (only if unchanged on disk since it was opened)">Save</button>
            <button type="button" disabled={!f.dirty} onClick={f.discard} title="Drop your edits and reload the file">Discard</button>
            <button type="button" disabled={f.dirty} onClick={() => setEditing(false)} title={f.dirty ? "Save or discard first" : "Back to read-only"}>Done</button>
          </>
        ) : (
          <button type="button" onClick={() => setEditing(true)} disabled={f.loading || !!f.error && !f.sha} title="Edit this file here (saved through the dev server)">Edit</button>
        )}
        <button type="button" onClick={() => void f.openInIde(line)} title="Open the file at this line in your editor">Open in IDE</button>
      </div>
      {held && <div className="go-note">Unsaved edits — save or discard to follow the selection.</div>}
      {f.conflict && (
        <div className="go-error">The file changed on disk since it was opened; your edits were not saved.
          <button type="button" onClick={f.discard}>Reload</button></div>
      )}
      {f.error && !f.conflict && <div className="go-error">{f.error}</div>}
      {f.loading ? <div className="go-muted go-pad">Loading…</div> : f.sha && (
        <Suspense fallback={<div className="go-muted go-pad">Loading editor…</div>}>
          <CodeView key={f.path} path={f.path} value={f.draft} line={line} editable={editing} onChange={f.setDraft} />
        </Suspense>
      )}
    </div>
  );
}
