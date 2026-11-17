import { useEffect, useRef, useState } from "react";
import { MOTION_MS, type Motion } from "./useWorkspace";

// usePresence — the deck's view motion. For each view: `present` (it takes a grid track) and `weight` (0 or 1, the
// factor on its track size). In "drawer" motion a view that turns visible enters at weight 0 and grows to 1 on the
// next frame, and one that turns hidden shrinks to 0 and leaves after MOTION_MS — the grid's track transition does the
// sliding. In "snap" motion present = visible and weight = 1, with no transition.
export function usePresence<K extends string>(visible: Record<K, boolean>, motion: Motion) {
  const keys = Object.keys(visible) as K[];
  const sig = keys.map((k) => `${k}:${visible[k] ? 1 : 0}`).join(",");
  const [present, setPresent] = useState<Record<K, boolean>>(visible);
  const [weight, setWeight] = useState<Record<K, number>>(() => Object.fromEntries(keys.map((k) => [k, visible[k] ? 1 : 0])) as Record<K, number>);
  const timers = useRef(new Map<K, number>());

  useEffect(() => {
    for (const k of keys) {
      window.clearTimeout(timers.current.get(k));
      if (motion === "snap") {
        setPresent((p) => ({ ...p, [k]: visible[k] })); setWeight((w) => ({ ...w, [k]: visible[k] ? 1 : 0 }));
      } else if (visible[k]) {
        setPresent((p) => ({ ...p, [k]: true }));
        requestAnimationFrame(() => requestAnimationFrame(() => setWeight((w) => ({ ...w, [k]: 1 }))));
      } else {
        setWeight((w) => ({ ...w, [k]: 0 }));
        timers.current.set(k, window.setTimeout(() => setPresent((p) => ({ ...p, [k]: false })), MOTION_MS));
      }
    }
  }, [sig, motion]);  // eslint-disable-line react-hooks/exhaustive-deps

  return { present, weight };
}
