// notes/noteModel — a Note as data. The file on disk (one per note, devServer/notesStore) is markdown with a YAML header:
//   id, kind (note | todo | refactor | question | risk | core | cypher), status (open | in_progress | resolved), author, created,
//   made_at_commit (graph.json's built_at_commit when written), anchor { nodes: [{ id, label, file }], label },
//   files { "<path>": sha256 } (the anchored files' content when written), resolved_by (a commit), suggested (true = an
//   agent's or the graph's note waiting for a person to accept or dismiss it) — and the body (text, replies). A node note anchors one node, a group note several (a pick, a community, a search result), a Cypher note may anchor none; a group stores
//   its own member list, never a community number (community numbers change between graphify rebuilds).
// ANCHORING after a rebuild (measured on this repo's graphify history: node ids survive 97–99.8 % of ordinary rebuilds;
// file + name recovered none of the rest, a unique name some): each anchored node is found by its id, else by a node
// with the same, unique label ("moved"), else it is lost. React-free.
import type { GraphModel } from "../model/graphifyModel";

export const NOTE_KINDS = ["note", "todo", "refactor", "question", "risk", "core", "cypher"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export const NOTE_STATUSES = ["open", "in_progress", "resolved"] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];
export type NoteScope = "private" | "shared";
export const KIND_LABEL: Record<NoteKind, string> = { note: "Note", todo: "TODO", refactor: "Refactor", question: "Question", risk: "Risk", core: "Core", cypher: "Cypher" };

// A CYPHER note asks, in plain words, for a query on this graph; an agent answers it under the question, per the output
// contract in AGENT_NOTES.md ("Cypher notes"): a quoted line saying what the query returns, then one ```cypher block. A
// new Cypher note's text starts with this pointer to the contract (a comment, so it is not shown as the note's title).
export const CYPHER_NOTE_TEMPLATE = "\n\n<!-- Agent: answer per AGENT_NOTES.md, Cypher notes: one quoted line saying what the query returns, then one ```cypher block. -->\n";
// the note's answer: its LAST ```cypher block, and the quoted line just above it (what the query returns)
export function cypherAnswer(body: string): { query: string; explains: string | null } | null {
  const blocks = [...body.matchAll(/```cypher[^\S\n]*\n([\s\S]*?)\n```/g)];
  const last = blocks.at(-1);
  if (!last || !last[1].trim()) return null;
  const before = body.slice(0, last.index).split("\n").map((l) => l.trim()).filter(Boolean);
  const q = before.at(-1);
  return { query: last[1].trim(), explains: q?.startsWith(">") ? q.replace(/^>\s*/, "") : null };
}
// a note's title in the list: its first line of text (comments skipped)
export const noteTitle = (body: string): string | null => body.split("\n").find((l) => l.trim() && !l.trim().startsWith("<!--")) ?? null;
export const STATUS_LABEL: Record<NoteStatus, string> = { open: "open", in_progress: "in progress", resolved: "resolved" };

export interface AnchorNode { id: string; label: string; file: string | null }
export interface NoteHeader {
  id: string;
  kind: NoteKind;
  status: NoteStatus;
  author: string;
  created: string;
  made_at_commit: string | null;
  anchor: { nodes: AnchorNode[]; label: string };
  files: Record<string, string>;
  resolved_by: string | null;
  suggested: boolean;
}
export interface Note { scope: NoteScope; file: string; header: NoteHeader; body: string; changed: string[]; error?: string }

// a header from disk, read leniently (agents and people edit these by hand); unknown kinds / statuses fall back
export function readHeader(h: Record<string, unknown>): NoteHeader {
  const s = (v: unknown, d = "") => (typeof v === "string" ? v : v == null ? d : String(v));
  const a = (h.anchor ?? {}) as Record<string, unknown>;
  const nodes = Array.isArray(a.nodes) ? a.nodes.map((n) => {
    const o = (typeof n === "string" ? { id: n } : n) as Record<string, unknown>;
    return { id: s(o.id), label: s(o.label, s(o.id)), file: o.file == null ? null : s(o.file) };
  }).filter((n) => n.id) : [];
  return {
    id: s(h.id),
    kind: (NOTE_KINDS as readonly string[]).includes(s(h.kind)) ? (s(h.kind) as NoteKind) : "note",
    status: (NOTE_STATUSES as readonly string[]).includes(s(h.status)) ? (s(h.status) as NoteStatus) : "open",
    author: s(h.author, "unknown"),
    created: s(h.created),
    made_at_commit: h.made_at_commit == null ? null : s(h.made_at_commit),
    anchor: { nodes, label: s(a.label) },
    files: (h.files && typeof h.files === "object" ? h.files : {}) as Record<string, string>,
    resolved_by: h.resolved_by == null ? null : s(h.resolved_by),
    suggested: h.suggested === true || h.suggested === "true",
  };
}

export type AnchorState = "attached" | "moved" | "lost";
export interface ResolvedAnchor { nodes: { anchor: AnchorNode; id: string | null; state: AnchorState }[]; attached: number; state: "attached" | "partial" | "lost" }

// a label → id index of the current graph (null where a label is not unique)
export function labelIndex(model: GraphModel): Map<string, string | null> {
  const m = new Map<string, string | null>();
  for (const n of model.nodes) m.set(n.label, m.has(n.label) ? null : n.id);
  return m;
}

export function resolveAnchor(h: NoteHeader, ids: ReadonlySet<string>, byLabel: ReadonlyMap<string, string | null>): ResolvedAnchor {
  const nodes = h.anchor.nodes.map((a) => {
    if (ids.has(a.id)) return { anchor: a, id: a.id, state: "attached" as const };
    const moved = byLabel.get(a.label);
    return moved ? { anchor: a, id: moved, state: "moved" as const } : { anchor: a, id: null, state: "lost" as const };
  });
  const attached = nodes.filter((n) => n.id).length;
  // (a note on no nodes — a Cypher question about the whole graph — has nothing to lose)
  return { nodes, attached, state: attached === nodes.length ? "attached" : attached === 0 ? "lost" : "partial" };
}

// a new note on the nodes `ids` (one = a node note, several = a group note); `label` says how they were picked
export function newNote(ids: readonly string[], model: GraphModel, label: string, author: string): NoteHeader {
  const byId = new Map(model.nodes.map((n) => [n.id, n] as const));
  const now = new Date();
  const stamp = now.toISOString().slice(0, 10).replace(/-/g, "");
  const nodes = ids.map((id) => { const n = byId.get(id); return { id, label: n?.label ?? id, file: n?.sourceFile ?? null }; });
  return {
    id: `n-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
    kind: "note", status: "open", author, created: now.toISOString().slice(0, 10),
    made_at_commit: model.builtAtCommit,
    anchor: { nodes, label: label || (nodes.length === 1 ? nodes[0].label : `${nodes.length} nodes`) },
    files: {}, resolved_by: null, suggested: false,
  };
}

// the header as written to disk (field order fixed, so diffs stay small)
export const toDisk = (h: NoteHeader): Record<string, unknown> => ({
  id: h.id, kind: h.kind, status: h.status, author: h.author, created: h.created, made_at_commit: h.made_at_commit,
  anchor: { label: h.anchor.label, nodes: h.anchor.nodes }, files: h.files, resolved_by: h.resolved_by,
  ...(h.suggested ? { suggested: true } : {}),
});

// the anchored files (for the "changed since" record)
export const anchorFiles = (h: NoteHeader): string[] => [...new Set(h.anchor.nodes.map((n) => n.file).filter((f): f is string => !!f))];
