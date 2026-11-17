// scripts/test-graphs — synthetic large graphify graphs for trying GraphOrrery at scale: a real graph.json copied N times
// (ids and community numbers made unique per copy, names suffixed " ·k", so links per node and community sizes stay
// realistic), with 1 % of each copy's links rewired to a random node in another copy so the whole is one connected
// codebase, not N islands. Writes graphorrery/test-graphs/x<N>/graph.json for each N (ignored by git); point
// GRAPHORRERY_GRAPH in graphorrery/.env at one to load it.
// Usage (in ui/): npm run test-graphs -- <graph.json> N...   e.g. npm run test-graphs -- ../graphorrery_worked/graph.json 10 20
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [source, ...scales] = process.argv.slice(2);
if (!source || !scales.length) throw new Error("usage: npm run test-graphs -- <graph.json> N...");
const outRoot = fileURLToPath(new URL("../../test-graphs/", import.meta.url));
const g = JSON.parse(fs.readFileSync(source, "utf8"));
const ids = new Set(g.nodes.map((n) => n.id));
const links = (g.links ?? g.edges).filter((l) => ids.has(l.source) && ids.has(l.target));
const maxCommunity = Math.max(...g.nodes.map((n) => n.community ?? 0)) + 1;
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

for (const s of scales.map(Number)) {
  const nodes = [], out = [];
  for (let k = 0; k < s; k++) {
    const sfx = k ? `~${k}` : "";
    for (const n of g.nodes) nodes.push({ ...n, id: n.id + sfx, label: k ? `${n.label} ·${k}` : n.label,
      community: n.community == null ? null : n.community + k * maxCommunity,
      community_name: n.community_name ? `${n.community_name}${k ? ` ·${k}` : ""}` : n.community_name });
    for (const l of links) {
      const cross = s > 1 && rand() < 0.01;
      const other = cross ? (k + 1 + Math.floor(rand() * (s - 1))) % s : k;
      out.push({ ...l, source: l.source + sfx, target: l.target + (other ? `~${other}` : "") });
    }
  }
  const dir = path.join(outRoot, `x${s}`);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "graph.json");
  const { edges: _edges, ...rest } = g;
  fs.writeFileSync(file, JSON.stringify({ ...rest, nodes, links: out }));
  console.log(`x${s}: ${nodes.length} nodes, ${out.length} links, ${new Set(nodes.map((n) => n.community)).size} communities → ${file} (${(fs.statSync(file).size / 1048576).toFixed(1)} MB)`);
}
