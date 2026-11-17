import { useCallback, useEffect, useMemo, useState } from "react";
import type { GraphModel } from "../model/graphifyModel";
import { cssColor } from "../model/palette";
import { anchorFiles, labelIndex, readHeader, resolveAnchor, toDisk, type Note, type NoteHeader, type NoteKind, type NoteScope, type ResolvedAnchor } from "./noteModel";

// useNotes — the notes, through the dev server (devServer/notesStore): loaded from both folders and re-loaded when any
// note file changes on disk (your edit, a teammate's pull, an agent's write); each note's anchor re-resolved against the
// current graph (by id, else a unique label, else lost). Save writes the note's file (a new note records its anchored
// files' content hashes, for "changed since"); move switches it between private and shared; delete removes the file.
// `markers` = a diamond on every node of an unresolved, accepted note (a suggestion has none until accepted), in the
// most pressing kind's colour. `notedIds` = every node any note anchors. The author name is kept in this browser.
// Failures are shown as `error`, never swallowed.
export interface ResolvedNote extends Note { anchorState: ResolvedAnchor }
const AUTHOR_KEY = "graphorrery-author";
const KIND_ORDER: NoteKind[] = ["risk", "question", "refactor", "todo", "note", "core", "cypher"];   // most pressing first

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const b = await r.json() as T & { error?: string };
  if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
  return b;
}
const post = (body: object) => call<{ error?: string }>("/__notes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export function useNotes(model: GraphModel | null, theme: string) {
  const [raw, setRaw] = useState<Note[]>([]);
  const [folders, setFolders] = useState<{ private: string | null; shared: string | null }>({ private: null, shared: null });
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);   // the first load has answered (with notes, or an error)
  const [author, setAuthorState] = useState(() => localStorage.getItem(AUTHOR_KEY) ?? "");
  const setAuthor = (a: string) => { setAuthorState(a); localStorage.setItem(AUTHOR_KEY, a); };

  const load = useCallback(async () => {
    try {
      const b = await call<{ private: string | null; shared: string | null; notes: { scope: NoteScope; file: string; header: Record<string, unknown>; body: string; changed: string[]; error?: string }[] }>("/__notes");
      setFolders({ private: b.private, shared: b.shared });
      setRaw(b.notes.map((n) => ({ ...n, header: readHeader(n.header) })));
      setError(null);
    } catch (e) { setError((e as Error).message); }
    setLoaded(true);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const hot = import.meta.hot; if (!hot) return;
    const on = () => { void load(); };
    hot.on("graphorrery:notes-changed", on); hot.on("graphorrery:graph-changed", on);
    return () => { hot.off("graphorrery:notes-changed", on); hot.off("graphorrery:graph-changed", on); };
  }, [load]);

  const notes = useMemo<ResolvedNote[]>(() => {
    if (!model) return [];
    const ids = new Set(model.nodes.map((n) => n.id)), byLabel = labelIndex(model);
    return raw.map((n) => ({ ...n, anchorState: resolveAnchor(n.header, ids, byLabel) }));
  }, [raw, model]);

  const run = useCallback(async (body: object) => {
    try { await post(body); await load(); } catch (e) { setError((e as Error).message); }
  }, [load]);
  // save a note; `rebaseline` (a new note, or "mark as seen") records the anchored files' current content
  const save = useCallback(async (header: NoteHeader, body: string, scope: NoteScope, rebaseline = false) => {
    let h = header;
    if (rebaseline) {
      const files = anchorFiles(header);
      const hashes = files.length ? await call<Record<string, string | null>>(`/__filehashes?paths=${files.map(encodeURIComponent).join(",")}`) : {};
      h = { ...header, files: Object.fromEntries(Object.entries(hashes).filter((e): e is [string, string] => !!e[1])) };
    }
    await run({ op: "save", scope, note: { header: toDisk(h), body } });
  }, [run]);
  const move = useCallback((id: string, to: NoteScope) => run({ op: "move", id, to }), [run]);
  const remove = useCallback((id: string) => run({ op: "delete", id }), [run]);

  const kindColors = useMemo(() => Object.fromEntries(KIND_ORDER.map((k) => [k, cssColor(`--kind-${k}`)])) as Record<NoteKind, number>, [theme]);  // eslint-disable-line react-hooks/exhaustive-deps
  const markers = useMemo(() => {
    const best = new Map<string, NoteKind>();
    for (const n of notes) {
      if (n.error || n.header.status === "resolved" || n.header.suggested) continue;   // a suggestion has no marker until accepted
      for (const a of n.anchorState.nodes) if (a.id) {
        const cur = best.get(a.id);
        if (!cur || KIND_ORDER.indexOf(n.header.kind) < KIND_ORDER.indexOf(cur)) best.set(a.id, n.header.kind);
      }
    }
    return [...best].map(([id, k]) => ({ id, color: kindColors[k] }));
  }, [notes, kindColors]);

  // every node any note anchors (open, resolved or suggested): a large graph never folds these (model/contraction)
  const notedIds = useMemo<ReadonlySet<string>>(() => new Set(notes.flatMap((n) => (n.error ? [] : n.anchorState.nodes.flatMap((a) => (a.id ? [a.id] : []))))), [notes]);

  return { notes, folders, error, loaded, author, setAuthor, save, move, remove, reload: load, markers, kindColors, notedIds };
}
export type NotesApi = ReturnType<typeof useNotes>;
