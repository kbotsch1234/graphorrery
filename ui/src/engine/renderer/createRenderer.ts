// ported from ui/src/ds/renderer/createRenderer.ts (ProteinGraph viewer); GraphOrrery's own copy from here on.
import { WebGPURenderer } from "three/webgpu";
import type { Object3D, InstancedMesh, EventDispatcher } from "three";

// createRenderer — the ONE shared render SUBSTRATE for every custom three.js engine (static graph, warp, subgraph).
// It builds a WebGPURenderer, which runs on a WebGPU backend when the browser exposes `navigator.gpu` and otherwise
// falls back to a WebGL2 backend on its own (three's `getFallback`); `forceWebGL` pins the fallback for testing. The
// renderer needs an ASYNC `init()` (backend bring-up) before the first frame, so this returns a Promise. The renderer
// and its object-lifecycle helper (`releaseObject`) are the ONLY things the engines share — materials / geometry /
// lights / draw stay DUPLICATED per engine (render-engines-isolated-duplicate); an engine imports from here and never
// reaches into `three/webgpu` itself, so the backend detail lives in this one module. Mol* keeps its own renderer and
// is not a consumer.

// the renderer type the engines hold — a WebGPURenderer, but named for the seam so engines stay backend-agnostic.
export type ViewerRenderer = WebGPURenderer;
export type RendererBackend = "webgpu" | "webgl2";

export interface CreatedRenderer {
  renderer: WebGPURenderer;
  backend: RendererBackend;   // which backend actually initialised (diagnostics / future per-backend tuning)
}

// Create + initialise the viewer renderer. `antialias` defaults on (matches the prior WebGLRenderer construction);
// `forceWebGL` pins the WebGL2 fallback. Await before the first render — the caller guards against unmount during
// the await and disposes a renderer that outlived its mount.
export async function createViewerRenderer(params: { antialias?: boolean; alpha?: boolean; forceWebGL?: boolean } = {}): Promise<CreatedRenderer> {
  const renderer = new WebGPURenderer({ antialias: params.antialias ?? true, alpha: params.alpha ?? false, forceWebGL: params.forceWebGL ?? false });
  await renderer.init();   // backend bring-up (WebGPU device or the WebGL2 fallback); required before rendering
  const backendObj = renderer.backend as unknown as { isWebGPUBackend?: boolean };
  return { renderer, backend: backendObj?.isWebGPUBackend ? "webgpu" : "webgl2" };
}

// Release the renderer's per-object state for every object in `root`'s subtree. The backend keeps one RenderObject
// (per-object uniform buffers + bind groups) per drawn object until a 'dispose' event fires on the object, its
// material, or the lights node; removing an object from the scene releases nothing. This fires that event per object
// (InstancedMesh.dispose also frees its instance buffers) and leaves shared geometries / materials untouched. Call it
// on every subtree an engine drops for good.
export function releaseObject(root: Object3D): void {
  root.traverse((o) => {
    if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
    else (o as unknown as EventDispatcher<{ dispose: object }>).dispatchEvent({ type: "dispose" });
  });
}
