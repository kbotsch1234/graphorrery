import { useEffect, useMemo, useState } from "react";
import { writesData } from "../cypher/cypherBuilder";
import { KIND_LABEL, NOTE_KINDS, NOTE_STATUSES, STATUS_LABEL, cypherAnswer, type NoteKind, type NoteStatus } from "./noteModel";
import type { NotesApi, ResolvedNote } from "./useNotes";
import type { GraphorreryState } from "../hooks/useGraphorreryState";

// NoteEditor — one note, opened from the Notes list: its kind, status and text (Save writes the file); Go to picks its
// nodes and flies there; Shared / Private moves the file between the tracked and the private folder; Resolve records
// the commit that addressed it; Re-anchor puts the note on the current selection (a lost or partial anchor);
// Mark seen re-records the anchored files' content (clears "changed since"); Delete removes the file. A Cypher note shows
// its agent's answer (the last ```cypher block and the quoted line above it) with Run in Cypher, which puts the query
// into the Cypher tab and runs it (only opens it when the query would change or load data).
export function NoteEditor({ note, s, api, onClose }: { note: ResolvedNote; s: GraphorreryState; api: NotesApi; onClose: () => void }) {
  const h = note.header;
  const [kind, setKind] = useState<NoteKind>(h.kind);
  const [status, setStatus] = useState<NoteStatus>(h.status);
  const [body, setBody] = useState(note.body);
  const [commit, setCommit] = useState(h.resolved_by ?? "");
  useEffect(() => { setKind(h.kind); setStatus(h.status); setBody(note.body); setCommit(h.resolved_by ?? ""); }, [note]);   // an edit on disk reloads the editor
  const dirty = kind !== h.kind || status !== h.status || body !== note.body;
  const header = { ...h, kind, status };
  const ids = note.anchorState.nodes.map((n) => n.id).filter((x): x is string => !!x);
  const sel = s.searchApi.applied && s.searchApi.result ? s.searchApi.result.nodes : [...s.picked];
  // a Cypher note's answer, from the note as saved (the agent's reply under the question)
  const answer = useMemo(() => (h.kind === "cypher" ? cypherAnswer(note.body) : null), [h.kind, note.body]);
  const writes = !!answer && writesData(answer.query);

  return (
    <div className="go-note-editor">
      {h.suggested && (
        <div className="go-row go-note-suggest">
          <span className="go-muted">Suggested by {h.author}</span>
          <span className="go-spacer" />
          <button type="button" onClick={() => void api.save({ ...header, suggested: false }, body, note.scope)} title="Keep it as one of your notes">Accept</button>
          <button type="button" className="go-danger" onClick={() => void api.remove(h.id)} title="Delete the suggestion">Dismiss</button>
        </div>
      )}
      <div className="go-row">
        <select value={kind} onChange={(e) => setKind(e.target.value as NoteKind)} aria-label="kind">
          {NOTE_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as NoteStatus)} aria-label="status">
          {NOTE_STATUSES.map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
        </select>
      </div>
      <textarea className="go-note-text" value={body} rows={6} onChange={(e) => setBody(e.target.value)} aria-label="note text"
        placeholder={kind === "cypher" ? "Ask in plain words what the query should find — your agent answers with the Cypher (AGENT_NOTES.md)"
          : "What you see, what you would change, a question — markdown"} />
      {h.kind === "cypher" && (answer ? (
        <div className="go-note-answer">
          {answer.explains && <div>{answer.explains}</div>}
          <pre className="go-json">{answer.query}</pre>
          <div className="go-row">
            <button type="button" onClick={() => s.requestCypher(answer.query, !writes)}
              title={writes ? "This query changes or loads data, so it is only put into the Cypher tab, not run" : "Put the query into the Cypher tab and run it"}>
              {writes ? "Open in Cypher" : "Run in Cypher"}</button>
            {writes && <span className="go-muted">changes data — opened, not run</span>}
          </div>
        </div>
      ) : <div className="go-muted">No answer yet — ask your agent to answer the open Cypher notes (AGENT_NOTES.md, Cypher notes).</div>)}
      <div className="go-row">
        <button type="button" disabled={!dirty} onClick={() => void api.save(header, body, note.scope)} title="Write the note's file">Save</button>
        <button type="button" disabled={!ids.length} onClick={() => s.pickSet(ids, h.anchor.label, "notes")} title="Pick the note's nodes (and fly there if Notes fly)">Go to</button>
        <button type="button" onClick={() => void api.move(h.id, note.scope === "private" ? "shared" : "private")}
          title={note.scope === "private" ? "Move to the shared folder (tracked by git — your team and agents see it)" : "Move to your private folder (ignored by git)"}>
          {note.scope === "private" ? "Share" : "Make private"}</button>
        <span className="go-spacer" />
        <button type="button" onClick={onClose} title="Close the editor">Close</button>
      </div>
      <div className="go-row">
        <input className="go-search" value={commit} onChange={(e) => setCommit(e.target.value)} placeholder="commit that addressed it" aria-label="resolving commit" />
        <button type="button" disabled={!commit.trim()} onClick={() => void api.save({ ...header, status: "resolved", resolved_by: commit.trim() }, body, note.scope)}
          title="Mark resolved by this commit">Resolve</button>
      </div>
      <div className="go-row">
        <button type="button" disabled={!sel.length} onClick={() => void api.save(
          { ...header, anchor: { label: s.pickLabel || h.anchor.label, nodes: sel.map((id) => ({ id, label: s.byId.get(id)?.label ?? id, file: s.byId.get(id)?.sourceFile ?? null })) } },
          body, note.scope, true)} title="Put this note on the current selection">Re-anchor to selection ({sel.length})</button>
        <button type="button" disabled={!note.changed.length} onClick={() => void api.save(header, body, note.scope, true)}
          title="Record the anchored files as they are now (clears 'changed since')">Mark seen</button>
        <span className="go-spacer" />
        <button type="button" className="go-danger" onClick={() => { if (window.confirm("Delete this note's file?")) void api.remove(h.id); }}>Delete</button>
      </div>
    </div>
  );
}
