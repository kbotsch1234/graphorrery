// query-parity — checks GraphOrrery's port of `graphify query` (src/search/graphifyQuery.ts) against graphify itself.
// For each question in scripts/query-parity.json it runs graphify's own query (scripts/query-parity.py, with the Python
// that has graphify installed) and the port, then compares the text answers: the header and every NODE line in order,
// and the EDGE lines as a set (graphify's BFS lists edges in Python set order, which varies between runs).
//
// Usage: node scripts/query-parity.mjs <python-with-graphify> [graph.json]
//   graph.json defaults to the one the dev server finds (graphify-out/graph.json in ui/ or a parent).
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url)), tool = resolve(here, "..");
const python = process.argv[2];
if (!python) { console.error("usage: node scripts/query-parity.mjs <python-with-graphify> [graph.json]"); process.exit(2); }
let graphPath = process.argv[3];
for (let d = tool; !graphPath; d = dirname(d)) {
  const p = join(d, "graphify-out", "graph.json");
  if (existsSync(p)) graphPath = p;
  else if (dirname(d) === d) { console.error("no graphify-out/graph.json found"); process.exit(2); }
}
const cases = JSON.parse(readFileSync(join(here, "query-parity.json"), "utf8"));
const work = mkdtempSync(join(tmpdir(), "graphorrery-parity-"));
const qPath = join(work, "q.json"), outPath = join(work, "graphify.json"), bundle = join(work, "port.mjs");
writeFileSync(qPath, JSON.stringify(cases));
execFileSync(python, [join(here, "query-parity.py"), graphPath, qPath, outPath], { stdio: "inherit", env: { ...process.env, PYTHONHASHSEED: "0" } });
const theirs = JSON.parse(readFileSync(outPath, "utf8"));
await build({ entryPoints: [join(tool, "src/search/graphifyQuery.ts")], bundle: true, format: "esm", platform: "node", outfile: bundle, logLevel: "error" });
const q = await import(pathToFileURL(bundle).href);
const g = q.buildQueryGraph(JSON.parse(readFileSync(graphPath, "utf8")));

const split = (text) => {
  const [header, ...rest] = text.split("\n\n");
  const lines = rest.join("\n\n").split("\n").filter(Boolean);
  return { header, nodes: lines.filter((l) => l.startsWith("NODE ")), edges: lines.filter((l) => l.startsWith("EDGE ")).sort() };
};
let failed = 0;
cases.forEach((c, i) => {
  const mode = c.mode ?? "bfs", depth = c.depth ?? 2;
  const r = q.runQuery(g, c.q, { mode, depth, contexts: c.context ?? [] });
  const ours = r ? q.toText(g, r, mode, depth) : "No matching nodes found.";
  const a = split(theirs[i]), b = split(ours);
  const same = a.header === b.header && a.nodes.join("\n") === b.nodes.join("\n") && a.edges.join("\n") === b.edges.join("\n");
  if (!same) failed++;
  console.log(`${same ? "ok  " : "FAIL"} ${mode} d${depth}${c.context ? ` ctx=${c.context.join(",")}` : ""}  "${c.q}"  — ${a.nodes.length} nodes, ${a.edges.length} edges`);
  if (!same) {
    if (a.header !== b.header) console.log(`     header graphify: ${a.header}\n     header port:     ${b.header}`);
    const k = a.nodes.findIndex((l, j) => l !== b.nodes[j]);
    if (k >= 0 || a.nodes.length !== b.nodes.length) console.log(`     first NODE difference at ${k}: graphify ${a.nodes[k] ?? "(none)"}\n                                 port     ${b.nodes[k] ?? "(none)"}`);
    if (a.edges.join("\n") !== b.edges.join("\n")) console.log(`     EDGE sets differ: graphify ${a.edges.length}, port ${b.edges.length}`);
  }
});
console.log(failed ? `PARITY: ${failed} of ${cases.length} differ` : `PARITY: all ${cases.length} identical`);
process.exit(failed ? 1 : 0);
