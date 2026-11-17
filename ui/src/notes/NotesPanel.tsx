import { useEffect, useState } from "react";
import { CYPHER_NOTE_TEMPLATE, KIND_LABEL, NOTE_KINDS, STATUS_LABEL, newNote, noteTitle, type NoteKind } from "./noteModel";
import { NoteEditor } from "./NoteEditor";
import type { NotesApi, ResolvedNote } from "./useNotes";
import type { GraphorreryState } from "../hooks/useGraphorreryState";

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
type StatusFilter = "unresolved" | "resolved" | "all";
type ScopeFilter = "all" | "private" | "shared";

// NotesPanel — the Notes tab: notes on the graph's nodes and groups, for you, your team and agents. New note puts a note
// on the current selection (one node = a node note; several, a community or a shown search result = a group note).
// New Cypher question asks for a query in plain words (on the selection, or on the whole graph), for an agent to answer
// with the Cypher. The list filters by kind, status, folder and author. A card is collapsed to one row (kind, first line, folder, a ⚠
// when its anchor moved / is partial / lost after a graphify rebuild or its files changed since it was written); click
// it to open the details (anchor, status, author) and the editor. A file that is not a valid note is listed with its
// error.
interface NotesPanelProps {
  s: GraphorreryState;
  api: NotesApi;
  open: string | null;                         // the expanded note's id (a click on its marker in the graph opens it too)
  setOpen: (id: string | null) => void;
  noteFocus: boolean;                          // light only the noted nodes in the graph
  setNoteFocus: (on: boolean) => void;
}

export function NotesPanel({ s, api, open, setOpen, noteFocus, setNoteFocus }: NotesPanelProps) {
  const [kinds, setKinds] = useState<NoteKind[]>([]);
  const [status, setStatus] = useState<StatusFilter>("unresolved");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [author, setAuthor] = useState("");
  // the open card scrolls into view (e.g. after a click on its marker in the graph)
  useEffect(() => { if (open) document.getElementById(`note-${open}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [open]);
  const sel = s.searchApi.applied && s.searchApi.result ? s.searchApi.result.nodes : [...s.picked];
  const authors = [...new Set(api.notes.map((n) => n.header.author))].sort();

  const create = async () => {
    if (!s.model || !sel.length || !api.author.trim()) return;
    const h = newNote(sel, s.model, s.pickLabel, api.author.trim());
    await api.save(h, "", "private", true);
    setOpen(h.id);
  };
  // a Cypher question: on the selection if there is one, else on the whole graph (no nodes); its text starts with the
  // pointer to the agent's answer contract
  const createCypher = async () => {
    if (!s.model || !api.author.trim()) return;
    const h = { ...newNote(sel, s.model, sel.length ? s.pickLabel : "the whole graph", api.author.trim()), kind: "cypher" as const };
    await api.save(h, CYPHER_NOTE_TEMPLATE, "private", true);
    setOpen(h.id);
  };
  // suggestions (an agent's or the graph's notes) wait above the list until accepted or dismissed
  const suggestions = api.notes.filter((n) => !n.error && n.header.suggested && n.header.status !== "resolved");
  const coreSuggested = api.notes.some((n) => !n.error && n.header.kind === "core" && n.header.author === "graphify" && n.header.status !== "resolved");
  const suggestCore = async () => {
    if (!s.model || !s.gods.length) return;
    const h = { ...newNote(s.gods.map((g) => g.id), s.model, "graphify's god nodes", "graphify"), kind: "core" as const, suggested: true };
    await api.save(h, `graphify's god nodes — the ${s.gods.length} most-connected real entities (the list in GRAPH_REPORT.md):\n\n${
      s.gods.map((g) => `- ${g.label} (${g.degree} links)`).join("\n")}\n`, "private", true);
    setOpen(h.id);
  };
  const shown = api.notes.filter((n) => n.error || (!n.header.suggested &&
    (!kinds.length || kinds.includes(n.header.kind)) &&
    (status === "all" || (status === "resolved") === (n.header.status === "resolved")) &&
    (scope === "all" || n.scope === scope) && (!author || n.header.author === author)));

  return (
    <div className="go-notes">
      {!api.author.trim() && (
        <label className="go-slider" title="Your name on the notes you write (kept in this browser)">
          <span className="go-muted">Your name for notes</span>
          <input className="go-search" defaultValue="" onBlur={(e) => api.setAuthor(e.target.value.trim())} placeholder="e.g. kyle" />
        </label>
      )}
      <button type="button" disabled={!sel.length || !api.author.trim()} onClick={() => void create()}
        title={sel.length ? `A note on ${s.pickLabel || `${sel.length} picked node${sel.length === 1 ? "" : "s"}`}` : "Pick a node, a community or show a search result first"}>
        New note on {sel.length ? (s.pickLabel || `${sel.length} node${sel.length === 1 ? "" : "s"}`) : "the selection"}</button>
      <button type="button" disabled={!api.author.trim()} onClick={() => void createCypher()}
        title="Ask for a query in plain words; your agent answers with the Cypher (AGENT_NOTES.md, Cypher notes) and Run in Cypher runs it">
        New Cypher question{sel.length ? ` on ${s.pickLabel || `${sel.length} node${sel.length === 1 ? "" : "s"}`}` : ""}</button>
      <label className="go-checks" title="Light only the nodes that carry an unresolved note; fade the rest">
        <span><input type="checkbox" checked={noteFocus} onChange={(e) => setNoteFocus(e.target.checked)} /> Focus noted nodes</span>
      </label>
      <div className="go-chips" role="group" aria-label="kinds">
        {NOTE_KINDS.map((k) => (
          <button key={k} type="button" className="go-chip" aria-pressed={kinds.includes(k)}
            onClick={() => setKinds((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]))}>
            <span className="go-swatch" style={{ background: hex(api.kindColors[k]) }} /> {KIND_LABEL[k]}</button>
        ))}
      </div>
      <div className="go-row">
        <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="status filter">
          <option value="unresolved">open + in progress</option><option value="resolved">resolved</option><option value="all">all</option>
        </select>
        <select value={scope} onChange={(e) => setScope(e.target.value as ScopeFilter)} aria-label="folder filter">
          <option value="all">private + shared</option><option value="private">private</option><option value="shared">shared</option>
        </select>
        <select value={author} onChange={(e) => setAuthor(e.target.value)} aria-label="author filter">
          <option value="">everyone</option>{authors.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      {api.error && <div className="go-error">{api.error}</div>}
      {suggestions.length > 0 && (
        <section className="go-section" aria-label="suggestions">
          <h2 title="Notes written by an agent or offered from the graph — accept to keep them, dismiss to delete them">Suggestions ({suggestions.length})</h2>
          <ul className="go-note-list">
            {suggestions.map((n) => <NoteRow key={`${n.scope}/${n.file}`} n={n} s={s} api={api} open={open === n.header.id} onOpen={() => setOpen(open === n.header.id ? null : n.header.id)} />)}
          </ul>
        </section>
      )}
      <div className="go-row" title="Notes offered from graphify's own analysis, as suggestions">
        <span className="go-muted">From graphify:</span>
        <button type="button" disabled={coreSuggested || !s.gods.length} onClick={() => void suggestCore()}
          title={coreSuggested ? "A Core note on the god nodes is already open" : "Suggest a Core note on graphify's god nodes"}>Core ({s.gods.length})</button>
      </div>
      {!shown.length && <div className="go-muted">{api.notes.length ? "No notes match the filters." : "No notes yet — pick nodes, then New note."}</div>}
      <ul className="go-note-list">
        {shown.map((n) => <NoteRow key={`${n.scope}/${n.file}`} n={n} s={s} api={api} open={open === n.header.id} onOpen={() => setOpen(open === n.header.id ? null : n.header.id)} />)}
      </ul>
      <div className="go-muted go-note-folders" title="Where the note files are">private: {api.folders.private ?? "—"}<br />shared: {api.folders.shared ?? "—"}</div>
    </div>
  );
}

function NoteRow({ n, s, api, open, onOpen }: { n: ResolvedNote; s: GraphorreryState; api: NotesApi; open: boolean; onOpen: () => void }) {
  if (n.error) return <li className="go-note-row" data-error><b>{n.file}</b> <span className="go-muted">({n.scope})</span> — not a valid note: {n.error}</li>;
  const h = n.header, a = n.anchorState;
  const moved = a.nodes.some((x) => x.state === "moved");
  const anchorText = a.state === "lost" ? "lost — re-anchor it" : a.state === "partial" ? `${a.attached} of ${a.nodes.length} nodes` : moved ? "moved (found by name)" : "";
  // collapsed: the top row only (a ⚠ when the anchor or its files need attention); expanded: the anchor details and the editor
  const warn = !!anchorText || n.changed.length > 0;
  return (
    <li id={`note-${h.id}`} className="go-note-row" data-resolved={h.status === "resolved" || undefined} data-open={open || undefined}>
      <button type="button" className="go-note-head" onClick={onOpen} aria-expanded={open}
        title={`${h.anchor.label} · ${h.author} · ${h.created}${h.made_at_commit ? ` · at ${h.made_at_commit.slice(0, 7)}` : ""}${warn ? " · needs attention" : ""}`}>
        <span className="go-swatch" style={{ background: hex(api.kindColors[h.kind]) }} />
        <span className="go-cname"><b>{KIND_LABEL[h.kind]}</b> {noteTitle(n.body) ?? "(no text)"}</span>
        <span className="go-note-badges">
          {warn && <span className="go-note-warn" aria-label="needs attention">⚠</span>}
          {h.suggested && <span className="go-badge go-badge-suggested" title={`Suggested by ${h.author}`}>suggested</span>}
          <span className="go-badge">{n.scope}</span>
          <span className="go-muted">{open ? "▾" : "▸"}</span>
        </span>
      </button>
      {open && (
        <>
          <div className="go-muted go-note-meta">
            {h.anchor.label}{anchorText && <span data-warn> · {anchorText}</span>}
            {n.changed.length > 0 && <span data-warn title={n.changed.join("\n")}> · changed since ({n.changed.length} file{n.changed.length === 1 ? "" : "s"})</span>}
            {h.status !== "open" && <> · {STATUS_LABEL[h.status]}{h.resolved_by ? ` by ${h.resolved_by.slice(0, 9)}` : ""}</>} · {h.author}
          </div>
          <NoteEditor note={n} s={s} api={api} onClose={onOpen} />
        </>
      )}
    </li>
  );
}
