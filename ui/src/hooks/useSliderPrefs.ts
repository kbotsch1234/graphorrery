import { useCallback, useState } from "react";
import { SLIDERS, type SliderRange } from "../model/viewSliders";

// useSliderPrefs — the user's own range for each view slider (min, max, response curve), kept in this browser's
// localStorage: a personal preference, not graph data. A slider without an override uses its default range.
const KEY = "graphorrery-slider-ranges";

function load(): Record<string, SliderRange> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, SliderRange>; } catch { return {}; }
}

export function useSliderPrefs() {
  const [overrides, setOverrides] = useState<Record<string, SliderRange>>(load);
  const save = (next: Record<string, SliderRange>) => { localStorage.setItem(KEY, JSON.stringify(next)); return next; };
  const rangeOf = useCallback((key: string): SliderRange =>
    overrides[key] ?? SLIDERS.find((s) => s.key === key)!.range, [overrides]);
  const setRange = useCallback((key: string, r: SliderRange) => setOverrides((o) => save({ ...o, [key]: r })), []);
  const resetRange = useCallback((key: string) => setOverrides((o) => { const { [key]: _drop, ...rest } = o; return save(rest); }), []);
  const resetAll = useCallback(() => setOverrides(save({})), []);
  return { rangeOf, setRange, resetRange, resetAll, isOverridden: (key: string) => key in overrides };
}
export type SliderPrefs = ReturnType<typeof useSliderPrefs>;
