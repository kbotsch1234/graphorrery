// ported from ui/src/ds/forceLayout/index.ts (ProteinGraph viewer); GraphOrrery's own copy from here on.
// forceLayout — the graph-physics seam (interface + the one adapter). Views import from here, never the library.
export { createD3ForceEngine } from "./d3ForceEngine";
export { createWorkerForceEngine } from "./workerForceEngine";   // the same engine, in a Web Worker (what the views use)
export { DEFAULT_FORCE_PARAMS, FORCE_PARAM_RANGE } from "./types";
export type { ForceEngine, ForceDims, ForceNodeIn, ForceLinkIn, ForceParams } from "./types";
