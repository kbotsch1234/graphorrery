// seeding — where a fresh graph's nodes START, before the physics runs: spaced by group (graphify community) instead of
// all at the origin, so the layout begins near its shape and settles sooner. The groups' centres are spread evenly over
// a sphere (3D, a Fibonacci sphere) or a disc (2D, a sunflower), its radius growing with the graph's size; each group's
// nodes start in a small ball (disc) around its centre, sized by the group. A node with no group starts near the middle.
// React-free.
export type Seed = [number, number, number];
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

// spacing = the layout's link length; spread = how far apart the group centres are (× the default)
export function groupSeeds(nodes: readonly { id: string; group?: string | number | null }[], dims: 2 | 3, spacing: number, spread = 1): Map<string, Seed> {
  const groups = new Map<string | number, string[]>(), loose: string[] = [];
  for (const n of nodes) {
    if (n.group == null) loose.push(n.id);
    else (groups.get(n.group) ?? groups.set(n.group, []).get(n.group)!).push(n.id);
  }
  // largest groups first, so they take the evenly spread first positions
  const order = [...groups.values()].sort((a, b) => b.length - a.length), k = order.length;
  const R = spacing * Math.sqrt(nodes.length) * 0.6 * spread;
  const out = new Map<string, Seed>();
  const ball = (cx: number, cy: number, cz: number, r: number, ids: readonly string[]) => {
    for (const id of ids) {
      // uniform in a ball (disc in 2D)
      const u = Math.random(), t = 2 * Math.PI * Math.random();
      if (dims === 3) {
        const z = 2 * Math.random() - 1, s = Math.sqrt(1 - z * z), rr = r * Math.cbrt(u);
        out.set(id, [cx + rr * s * Math.cos(t), cy + rr * s * Math.sin(t), cz + rr * z]);
      } else { const rr = r * Math.sqrt(u); out.set(id, [cx + rr * Math.cos(t), cy + rr * Math.sin(t), 0]); }
    }
  };
  order.forEach((ids, i) => {
    let c: Seed;
    if (dims === 3) {
      const y = k > 1 ? 1 - (2 * i) / (k - 1) : 0, s = Math.sqrt(Math.max(0, 1 - y * y)), a = GOLDEN * i;
      c = [R * s * Math.cos(a), R * y, R * s * Math.sin(a)];
    } else { const r = R * Math.sqrt((i + 0.5) / k), a = GOLDEN * i; c = [r * Math.cos(a), r * Math.sin(a), 0]; }
    ball(c[0], c[1], c[2], spacing * Math.sqrt(ids.length) * 0.5, ids);
  });
  ball(0, 0, 0, spacing * Math.sqrt(loose.length + 1) * 0.5, loose);
  return out;
}
