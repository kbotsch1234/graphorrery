// overlays — the force view's per-node overlays, drawn over the node spheres and moved with them each frame:
//   halo    — a wire sphere in the highlight colour around each selected node (PGV's selection cage),
//   ring    — the hovered node's thinner ring, same colour and opacity, drawn over everything so it reads in the core,
//   markers — a small diamond above each node that carries a note, coloured by the note's kind,
//   icons   — below a node: the TREE icon (it holds folded nodes; click = show them all) and the FOLD icon, a struck tree
//             (it has neighbours in its community to fold; click = fold them). Camera-facing, sharp at any size, and
//             hidden by nodes in front of them like any object in the scene; when a node has both, the fold icon sits
//             to the right of the tree icon.
// One InstancedMesh per kind of overlay (constant GPU object count); rebuilt when its set changes, repositioned by
// `update` from the live layout. React-free.
import * as THREE from "three";

const SPHERE = new THREE.SphereGeometry(1, 16, 12);
const DIAMOND = new THREE.OctahedronGeometry(1, 0);
const PLANE = new THREE.PlaneGeometry(1, 1);
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _up = new THREE.Vector3(), _right = new THREE.Vector3();

export type IconKind = "tree" | "fold";
const KINDS: IconKind[] = ["tree", "fold"];

// the icon glyph, white on transparent (tinted by the material): a root with three children; the fold icon struck through.
// Drawn once per kind and shared by every icon mesh (never disposed with a mesh).
const GLYPHS = new Map<IconKind, THREE.CanvasTexture>();
const glyph = (kind: IconKind): THREE.CanvasTexture => GLYPHS.get(kind) ?? GLYPHS.set(kind, drawGlyph(kind)).get(kind)!;
// drawn at GLYPH_PX on a 64-unit grid and mipmapped, so an icon stays sharp from a node far away to one filling the view
const GLYPH_PX = 512;
function drawGlyph(kind: IconKind): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = GLYPH_PX;
  const g = c.getContext("2d")!;
  g.scale(GLYPH_PX / 64, GLYPH_PX / 64);
  g.strokeStyle = g.fillStyle = "#fff"; g.lineWidth = 5; g.lineCap = "round";
  const kids: [number, number][] = [[14, 50], [32, 50], [50, 50]];
  for (const [x, y] of kids) { g.beginPath(); g.moveTo(32, 16); g.lineTo(x, y); g.stroke(); }
  for (const [x, y] of [[32, 14], ...kids]) { g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); }
  if (kind === "fold") { g.lineWidth = 7; g.beginPath(); g.moveTo(6, 58); g.lineTo(58, 6); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
  return t;
}

const dropMesh = (scene: THREE.Scene, m: THREE.Mesh | null) => {
  if (!m) return;
  scene.remove(m); if (m instanceof THREE.InstancedMesh) m.dispose();
  (m.material as THREE.MeshBasicMaterial).dispose();   // (an icon's glyph texture is shared: kept)
};

export class NodeOverlays {
  private halo: THREE.InstancedMesh | null = null;
  private haloIdx = new Int32Array(0);
  private ring: THREE.Mesh | null = null;
  private markers: THREE.InstancedMesh | null = null;
  private markerIdx = new Int32Array(0);
  private icons: Record<IconKind, THREE.InstancedMesh | null> = { tree: null, fold: null };
  private iconIdx: Record<IconKind, Int32Array> = { tree: new Int32Array(0), fold: new Int32Array(0) };
  private treeSet = new Set<number>();
  hoverIdx = -1;
  haloScale = 1.5;

  constructor(private readonly scene: THREE.Scene) {}

  // the halos (one per engine index in `idx`) and the hover ring, in `color` at `opacity` (0 = none)
  setHalo(idx: readonly number[], color: number, opacity: number): void {
    dropMesh(this.scene, this.halo); dropMesh(this.scene, this.ring); this.halo = null; this.ring = null;
    this.haloIdx = Int32Array.from(opacity > 0 ? idx : []);
    if (opacity <= 0) return;
    if (idx.length) {
      this.halo = new THREE.InstancedMesh(SPHERE, new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity, depthWrite: false }), idx.length);
      this.halo.frustumCulled = false; this.halo.renderOrder = 2;
      this.scene.add(this.halo);
    }
    this.ring = new THREE.Mesh(SPHERE, new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity, depthTest: false, depthWrite: false }));
    this.ring.renderOrder = 3; this.ring.visible = false;
    this.scene.add(this.ring);
  }

  // one marker per item: the node's engine index and the marker colour
  setMarkers(items: readonly { i: number; color: number }[]): void {
    dropMesh(this.scene, this.markers); this.markers = null;
    this.markerIdx = Int32Array.from(items.map((x) => x.i));
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(DIAMOND, new THREE.MeshBasicMaterial({ color: 0xffffff }), items.length);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 3), 3);
    items.forEach((x, k) => mesh.setColorAt(k, _c.setHex(x.color)));
    mesh.frustumCulled = false; mesh.renderOrder = 1;
    this.scene.add(mesh); this.markers = mesh;
  }

  // the tree / fold icons: each item's engine index and kind, all in `color`
  setIcons(items: readonly { i: number; kind: IconKind }[], color: number): void {
    for (const kind of KINDS) {
      dropMesh(this.scene, this.icons[kind]); this.icons[kind] = null;
      const idx = items.filter((x) => x.kind === kind).map((x) => x.i);
      this.iconIdx[kind] = Int32Array.from(idx);
      if (!idx.length) continue;
      // depth-tested: a node in front hides the icons behind it (only the glyph's own pixels count — alphaTest)
      const mat = new THREE.MeshBasicMaterial({ map: glyph(kind), color, transparent: true, alphaTest: 0.1, depthTest: true, depthWrite: false });
      const mesh = new THREE.InstancedMesh(PLANE, mat, idx.length);
      mesh.frustumCulled = false; mesh.renderOrder = 4;
      this.scene.add(mesh); this.icons[kind] = mesh;
    }
    this.treeSet = new Set(this.iconIdx.tree);
  }

  // follow the live layout: `pos` = xyz per engine index, `radiusOf` = a node's drawn radius; markers sit above the node
  // and icons below it in the camera's frame, icons facing the camera
  update(pos: ArrayLike<number>, radiusOf: (i: number) => number, count: number, cam: THREE.Camera): void {
    cam.updateMatrixWorld();
    _up.setFromMatrixColumn(cam.matrixWorld, 1).normalize(); _right.setFromMatrixColumn(cam.matrixWorld, 0).normalize();
    const at = (i: number) => _p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    if (this.halo) {
      this.haloIdx.forEach((i, k) => { const r = radiusOf(i) * this.haloScale; this.halo!.setMatrixAt(k, _m.compose(at(i), _q.identity(), _s.set(r, r, r))); });
      this.halo.instanceMatrix.needsUpdate = true;
    }
    if (this.ring) {
      const h = this.hoverIdx;
      this.ring.visible = h >= 0 && h < count;
      if (this.ring.visible) { this.ring.position.copy(at(h)); this.ring.scale.setScalar(radiusOf(h) * 1.18); }
    }
    if (this.markers) {
      this.markerIdx.forEach((i, k) => {
        const r = radiusOf(i), s = Math.max(1.2, r * 0.55);
        this.markers!.setMatrixAt(k, _m.compose(at(i).addScaledVector(_up, r + s * 1.6), _q.identity(), _s.set(s * 0.7, s, s * 0.7)));
      });
      this.markers.instanceMatrix.needsUpdate = true;
    }
    for (const kind of KINDS) {
      const mesh = this.icons[kind]; if (!mesh) continue;
      this.iconIdx[kind].forEach((i, k) => {
        const r = radiusOf(i), s = Math.max(2.4, r * 0.9);
        const p = at(i).addScaledVector(_up, -(r + s * 0.75));
        if (kind === "fold" && this.treeSet.has(i)) p.addScaledVector(_right, s * 1.15);
        mesh.setMatrixAt(k, _m.compose(p, cam.quaternion, _s.set(s, s, s)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // the engine index of the node whose marker the ray hits first, or null
  pickMarker(ray: THREE.Raycaster): number | null {
    if (!this.markers) return null;
    const hit = ray.intersectObject(this.markers, false)[0];
    return hit && hit.instanceId != null ? this.markerIdx[hit.instanceId] ?? null : null;
  }

  // the icon the ray hits first: its node's engine index and kind, or null
  pickIcon(ray: THREE.Raycaster): { i: number; kind: IconKind } | null {
    let best: { i: number; kind: IconKind; d: number } | null = null;
    for (const kind of KINDS) {
      const mesh = this.icons[kind]; if (!mesh) continue;
      const hit = ray.intersectObject(mesh, false)[0];
      if (hit && hit.instanceId != null && (!best || hit.distance < best.d)) best = { i: this.iconIdx[kind][hit.instanceId], kind, d: hit.distance };
    }
    return best && { i: best.i, kind: best.kind };
  }

  dispose(): void {
    dropMesh(this.scene, this.halo); dropMesh(this.scene, this.ring); dropMesh(this.scene, this.markers);
    for (const kind of KINDS) dropMesh(this.scene, this.icons[kind]);
    this.halo = this.ring = this.markers = null; this.icons = { tree: null, fold: null };
  }
}
