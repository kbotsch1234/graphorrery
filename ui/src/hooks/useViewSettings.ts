import { useEffect, useRef, useState } from "react";
import { DEFAULT_VIEW, persistable, withDefaults, type ViewSettings } from "../model/viewSliders";

// useViewSettings — the view settings (model/viewSliders), saved by the dev server in GraphOrrery's settings folder
// (devServer/settingsStore) so they survive a reload: read once at start (a key the file lacks takes its default), then
// written back in place shortly after each change. Nothing is written until the saved file has been read, so the
// defaults never overwrite it. Defaults (reset) writes the defaults. A confirmed Infinity (Fold above, Settle within)
// is for the session only: the file keeps the value saved before it. A failed read or write is shown as `error`.
const SAVE_DELAY_MS = 300;

export function useViewSettings() {
  const [view, setView] = useState<ViewSettings>(DEFAULT_VIEW);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/__settings");
        const b = await r.json() as { view?: unknown; error?: string };
        if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
        if (b.view) { const v = withDefaults(b.view); saved.current = v; setView(v); }
      } catch (e) { setError(`Saved settings could not be read: ${(e as Error).message}`); }
      setLoaded(true);
    })();
  }, []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // the settings as last saved (an Infinity — a session-only choice — is saved as the value there before)
  const saved = useRef<ViewSettings>(DEFAULT_VIEW);
  useEffect(() => {
    if (!loaded) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const out = persistable(view, saved.current); saved.current = out;
      fetch("/__settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ view: out }) })
        .then(async (r) => { if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${r.status}`); setError(null); })
        .catch((e: Error) => setError(`Settings could not be saved: ${e.message}`));
    }, SAVE_DELAY_MS);
  }, [view, loaded]);
  return { view, setView, resetView: () => setView(DEFAULT_VIEW), loaded, error };
}
