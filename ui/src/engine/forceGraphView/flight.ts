// flight — the force view's camera moves. FIT: the framing of the whole layout — the data sphere (the box's centre and
// the farthest node from it, from the node positions, never the scene bounds) placed so its silhouette spans `fill` of
// the view's smaller dimension. FLIGHT to a node: over a duration that grows with the distance travelled, the camera's
// target eases (in-out) from where it looks now onto the node — following the node if the layout still moves it — while
// the camera keeps its viewing direction, ZOOMS from its current distance to the landing distance (a close-up on the
// node), and pulls back on an arc mid-flight (more for a longer trip), so the move reads as flying over the graph and
// down into it. React-free.
import * as THREE from "three";

const _p = new THREE.Vector3();

// the centre and camera distance that frame the positions `pos` (xyz triples); `pad` is added to the sphere's radius
export function fitLayout(pos: ArrayLike<number>, fovDeg: number, aspect: number, fill: number, minRadius: number, pad: number): { center: THREE.Vector3; dist: number } {
  const box = new THREE.Box3();
  for (let i = 0; i < pos.length; i += 3) box.expandByPoint(_p.set(pos[i], pos[i + 1], pos[i + 2]));
  const center = box.getCenter(new THREE.Vector3());
  let r2 = 0;
  for (let i = 0; i < pos.length; i += 3) r2 = Math.max(r2, center.distanceToSquared(_p.set(pos[i], pos[i + 1], pos[i + 2])));
  const radius = Math.max(Math.sqrt(r2), minRadius) + pad;
  const halfV = THREE.MathUtils.degToRad(fovDeg / 2), halfH = Math.atan(Math.tan(halfV) * aspect);
  const t = fill * Math.tan(Math.min(halfV, halfH));
  return { center, dist: radius * Math.sqrt(1 + 1 / (t * t)) };   // the sphere's silhouette half-angle has tangent t
}

export interface FlightStyle {
  landDistance: number;      // the camera's distance from the node on landing (layout units)
  arc: number;               // 0..1: how far the camera pulls back mid-flight on a long trip
  frameGroups?: boolean;     // a group of more than 3 nodes lands far enough out to frame them all (default on)
}
// a camera pose: where the camera sits, what it looks at, and its distance (for the clip planes)
export interface CameraPose { pos: THREE.Vector3; target: THREE.Vector3; dist: number }
interface Controls { target: THREE.Vector3; update: () => void }

// near / far clip planes for a viewing distance
export function setClip(cam: THREE.PerspectiveCamera, dist: number): void {
  cam.near = Math.max(0.1, dist / 100); cam.far = Math.max(cam.far, dist * 10); cam.updateProjectionMatrix();
}
// put the camera on a pose at once, +y up
export function placeAt(cam: THREE.PerspectiveCamera, ctr: Controls, p: CameraPose): void {
  cam.up.set(0, 1, 0); cam.position.copy(p.pos); ctr.target.copy(p.target); setClip(cam, p.dist); ctr.update();
}
// move the camera a fraction `k` of the way to a pose; true when it has arrived
export function easeTowards(cam: THREE.PerspectiveCamera, ctr: Controls, p: CameraPose, k: number): boolean {
  cam.position.lerp(p.pos, k); ctr.target.lerp(p.target, k);
  cam.up.lerp(_p.set(0, 1, 0), k).normalize();
  setClip(cam, p.dist);
  return cam.position.distanceTo(p.pos) < p.dist * 0.002 && ctr.target.distanceTo(p.target) < p.dist * 0.002;
}

// the xyz triples of the engine indices `idx` (an index < 0 — a node no longer in the graph — is skipped)
export function groupPositions(pos: ArrayLike<number>, idx: readonly number[]): number[] {
  const out: number[] = [];
  for (const i of idx) if (i >= 0) out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  return out;
}
// the mean of xyz triples
export function centreOf(xyz: readonly number[], out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0);
  const n = xyz.length / 3;
  for (let i = 0; i < xyz.length; i += 3) { out.x += xyz[i]; out.y += xyz[i + 1]; out.z += xyz[i + 2]; }
  return n ? out.divideScalar(n) : out;
}

export interface Flight { ids: readonly string[]; t0: number; dur: number; from: THREE.Vector3; dir: THREE.Vector3; d0: number; d1: number; arc: number }

const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

export function startFlight(ids: readonly string[], target: THREE.Vector3, camPos: THREE.Vector3, node: THREE.Vector3, style: FlightStyle): Flight {
  const offset = camPos.clone().sub(target), d0 = offset.length() || 1;
  const d1 = Math.max(1, style.landDistance);
  // the trip in units of the current viewing distance: the sideways travel plus the change of depth
  const reach = (node.distanceTo(target) + Math.abs(d0 - d1)) / d0;
  return {
    ids, t0: performance.now(), from: target.clone(), dir: offset.normalize(), d0, d1,
    dur: Math.min(1400, Math.max(500, 500 + 500 * reach)),
    arc: style.arc * Math.min(1, node.distanceTo(target) / d0),
  };
}

// move `target` and `camPos` to the flight's pose at time `now`, flying toward `node`; false once the flight has landed
export function stepFlight(f: Flight, now: number, node: THREE.Vector3, target: THREE.Vector3, camPos: THREE.Vector3): boolean {
  const u = Math.min(1, (now - f.t0) / f.dur), e = easeInOut(u);
  target.lerpVectors(f.from, node, e);
  // depth eases geometrically (a zoom feels even at every scale); the arc pulls back on top of it
  const dist = f.d0 * Math.pow(f.d1 / f.d0, e) * (1 + f.arc * Math.sin(Math.PI * u));
  camPos.copy(target).addScaledVector(f.dir, dist);
  return u < 1;
}
