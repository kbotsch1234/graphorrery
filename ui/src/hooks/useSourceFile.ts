import { useCallback, useEffect, useState } from "react";

// useSourceFile — one repo file for the code panel, through the dev server (devServer/sourceFiles): loaded with its
// content hash; Save writes the edited text only if the file on disk still has that hash (else the panel shows the
// conflict and Reload discards the edits); Open in IDE asks the dev server to open the file at a line. `path` null =
// nothing to show. A failed request is shown as `error`, never swallowed.
export interface SourceState {
  path: string | null;
  text: string;              // the file as loaded / last saved
  draft: string;             // the editor's text (equals `text` until edited)
  sha: string | null;
  loading: boolean;
  error: string | null;
  conflict: boolean;         // a Save found the file changed on disk
  saving: boolean;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const body = await r.json() as T & { error?: string };
  if (!r.ok) throw Object.assign(new Error(body.error ?? `HTTP ${r.status}`), { status: r.status });
  return body;
}

export function useSourceFile(path: string | null) {
  const [s, set] = useState<SourceState>({ path: null, text: "", draft: "", sha: null, loading: false, error: null, conflict: false, saving: false });

  const load = useCallback(async (p: string) => {
    set((cur) => ({ ...cur, path: p, loading: true, error: null, conflict: false }));
    try {
      const f = await call<{ text: string; sha: string }>(`/__source?path=${encodeURIComponent(p)}`);
      set((cur) => (cur.path === p ? { ...cur, text: f.text, draft: f.text, sha: f.sha, loading: false } : cur));
    } catch (e) {
      set((cur) => (cur.path === p ? { ...cur, text: "", draft: "", sha: null, loading: false, error: (e as Error).message } : cur));
    }
  }, []);

  const dirty = s.draft !== s.text;
  // follow the requested path — but never drop unsaved edits: an edited file stays until it is saved or discarded
  useEffect(() => {
    if (dirty || path === s.path) return;
    if (path) void load(path);
    else set((cur) => ({ ...cur, path: null, text: "", draft: "", sha: null, error: null, conflict: false }));
  }, [path, dirty, s.path, load]);

  const save = useCallback(async () => {
    if (!s.path || !s.sha) return;
    set((cur) => ({ ...cur, saving: true, error: null }));
    try {
      const r = await call<{ sha: string }>("/__source", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: s.path, sha: s.sha, text: s.draft }) });
      set((cur) => ({ ...cur, text: cur.draft, sha: r.sha, saving: false, conflict: false }));
    } catch (e) {
      const status = (e as { status?: number }).status;
      set((cur) => ({ ...cur, saving: false, conflict: status === 409, error: (e as Error).message }));
    }
  }, [s.path, s.sha, s.draft]);

  const discard = useCallback(() => { if (s.path) void load(s.path); }, [s.path, load]);
  const setDraft = useCallback((draft: string) => set((cur) => ({ ...cur, draft })), []);
  const openInIde = useCallback(async (line: number | null) => {
    if (!s.path) return;
    try {
      await call("/__open", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: s.path, line: line ?? 1 }) });
    } catch (e) { set((cur) => ({ ...cur, error: (e as Error).message })); }
  }, [s.path]);

  return { ...s, dirty, setDraft, save, discard, openInIde };
}
export type SourceFile = ReturnType<typeof useSourceFile>;
