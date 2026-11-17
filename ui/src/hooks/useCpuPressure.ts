import { useEffect, useRef } from "react";

// useCpuPressure — the CPU-pressure guard (opt-in: Settings → Performance). The browser's Compute Pressure API (Chrome, Edge;
// elsewhere absent and nothing is watched) reports a one-word CPU state. The guard TRIPS (`onPressure`) only once the
// state has been serious or critical for HOLD_MS without a break AND the layout is running (`layoutRunning`) — rotating
// a settled graph never trips it, there being nothing to pause. It is RELIEVED (`onRelief`) at the first state that is
// neither; tripping again takes another unbroken HOLD_MS of serious / critical with the layout running.
const HOLD_MS = 10_000;
const POLL_MS = 1000;   // while held long enough, how often to look for the layout running

type PressureState = "nominal" | "fair" | "serious" | "critical";
type PressureObserverCtor = new (cb: (records: { state: PressureState }[]) => void) =>
  { observe(source: "cpu", o?: { sampleInterval?: number }): Promise<void>; disconnect(): void };

export function useCpuPressure(enabled: boolean, layoutRunning: () => boolean, onPressure: (state: string) => void, onRelief: () => void): void {
  const cb = useRef({ layoutRunning, onPressure, onRelief });
  cb.current = { layoutRunning, onPressure, onRelief };
  useEffect(() => {
    const Ctor = (globalThis as unknown as { PressureObserver?: PressureObserverCtor }).PressureObserver;
    if (!enabled || !Ctor) return;
    let heldSince: number | null = null, state: PressureState = "nominal", tripped = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => { if (timer) clearInterval(timer); timer = null; };
    const check = () => {
      if (heldSince === null || tripped || performance.now() - heldSince < HOLD_MS || !cb.current.layoutRunning()) return;
      tripped = true; stop(); cb.current.onPressure(state);
    };
    const o = new Ctor((records) => {
      state = records[records.length - 1]?.state ?? "nominal";
      if (state === "serious" || state === "critical") {
        if (heldSince === null) { heldSince = performance.now(); tripped = false; timer = setInterval(check, POLL_MS); }
      } else {
        const was = tripped;
        heldSince = null; tripped = false; stop();
        if (was) cb.current.onRelief();
      }
    });
    o.observe("cpu", { sampleInterval: 2000 }).catch(() => { /* not permitted here: no watch */ });
    return () => { stop(); o.disconnect(); };
  }, [enabled]);
}
