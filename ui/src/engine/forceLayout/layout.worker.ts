// forceLayout/layout.worker — the force engine (createD3ForceEngine) in a Web Worker, so a large graph's physics never
// blocks the page's frame loop. It does nothing on its own clock: the page's frame loop asks for ticks (workerForceEngine)
// and each answer carries the new positions. Messages are handled in the order sent; every answer carries the sequence
// number of the last command it reflects, so the page can drop an answer that predates a position it set since.
//   in:  { t: "setGraph" | "setLinks" | "dims" | "params" | "tick" | "pin" | "place" | "placeAll" | "freeze" | "unpinAll" | "hold" |
//          "unpin" | "ticket" | "local" | "resetSides" | "reheat", seq, ... }
//   out: { t: "pos", buf: Float32Array (xyz per node, transferred), settled: boolean, seq }   |   { t: "error", message }
import { createD3ForceEngine } from "./d3ForceEngine";
import type { ForceDims, ForceEngine, ForceLinkIn, ForceNodeIn, ForceParams } from "./types";

// one answer covers this much ticking at most, so a slow tick on a large graph still streams progress
const TICK_BUDGET_MS = 30;

type Msg =
  | { t: "init"; seq: number; dims: ForceDims; params: ForceParams }
  | { t: "setGraph"; seq: number; nodes: ForceNodeIn[]; links: ForceLinkIn[] }
  | { t: "setLinks"; seq: number; links: ForceLinkIn[] }
  | { t: "dims"; seq: number; dims: ForceDims }
  | { t: "params"; seq: number; params: ForceParams }
  | { t: "tick"; seq: number; n: number }
  | { t: "pin" | "place"; seq: number; id: string; xyz: number[] }
  | { t: "placeAll"; seq: number; items: [string, number[]][] }
  | { t: "unpin"; seq: number; id: string }
  | { t: "hold"; seq: number; warm: boolean }
  | { t: "ticket"; seq: number; ids: string[] | null }
  | { t: "local"; seq: number; hops: [string, number][] | null; reach: number }
  | { t: "reheat"; seq: number; alpha: number }
  | { t: "freeze" | "unpinAll" | "resetSides"; seq: number };

const scope = self as unknown as { postMessage(m: unknown, transfer?: Transferable[]): void; onmessage: ((e: MessageEvent<Msg>) => void) | null };
let eng: ForceEngine | null = null;

const send = (seq: number) => {
  if (!eng) return;
  const buf = eng.positions().slice();
  scope.postMessage({ t: "pos", buf, settled: eng.settled(), seq }, [buf.buffer]);
};

scope.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.t === "init") { eng = createD3ForceEngine(m.dims, m.params); return; }
    if (!eng) throw new Error(`layout worker: "${m.t}" before init`);
    switch (m.t) {
      case "setGraph": eng.setGraph(m.nodes, m.links); send(m.seq); break;   // the starting positions, before any tick
      case "setLinks": eng.setLinks(m.links); break;
      case "dims": eng.setDimensions(m.dims); send(m.seq); break;
      case "params": eng.setParams(m.params); break;
      case "tick": {
        const t0 = performance.now();
        for (let i = 0; i < m.n; i++) { if (eng.step() || performance.now() - t0 > TICK_BUDGET_MS) break; }
        send(m.seq);
        break;
      }
      case "pin": eng.pin(m.id, m.xyz); break;
      case "place": eng.place(m.id, m.xyz); break;
      case "placeAll": eng.placeAll(new Map(m.items)); break;
      case "unpin": eng.unpin(m.id); break;
      case "unpinAll": eng.unpinAll(); break;
      case "freeze": eng.freeze(); break;
      case "hold": eng.hold(m.warm); break;
      case "ticket": eng.setTicket(m.ids ? new Set(m.ids) : null); break;
      case "local": eng.setLocal(m.hops ? new Map(m.hops) : null, m.reach); break;
      case "resetSides": eng.resetSides(); break;
      case "reheat": eng.reheat(m.alpha); break;
    }
  } catch (err) {
    scope.postMessage({ t: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
