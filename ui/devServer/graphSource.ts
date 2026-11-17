// devServer/graphSource — the dev-server side of GraphOrrery's ONE data source: graphify's own graphify-out/graph.json,
// read as-is (never written). The REPO ROOT is the folder GraphOrrery sits in that graphify runs on: the nearest folder
// above the app holding graphify-out/graph.json, else the nearest holding .git. The graph is GRAPHORRERY_GRAPH when set
// (absolute, or relative to the repo root — else to the GraphOrrery folder), otherwise the repo root's own
// graphify-out/graph.json. GET /__graph serves the file, with its path (relative to the repo root when inside it) in the
// x-graphorrery-source header; a missing graph is a 404 that names every path tried. The file is watched, and each
// change is pushed to open pages as "graphorrery:graph-changed".
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Plugin } from "vite";

// the nearest folder at or above `from` that holds `marker`
function upward(from: string, marker: string): string | null {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, marker))) return dir;
    if (dirname(dir) === dir) return null;
  }
}

export function locateRepoRoot(appDir: string): string | null {
  return upward(appDir, join("graphify-out", "graph.json")) ?? upward(appDir, ".git");
}

// a configured path: absolute as given; relative → tried from the repo root, then from the GraphOrrery folder
export function resolveConfigured(value: string, appDir: string): { path: string | null; tried: string[] } {
  if (isAbsolute(value)) return { path: existsSync(value) ? value : null, tried: [value] };
  const root = locateRepoRoot(appDir), bases = [...(root ? [root] : []), resolve(appDir, "..")];
  const tried = bases.map((b) => resolve(b, value));
  return { path: tried.find((p) => existsSync(p)) ?? null, tried };
}

export function locateGraph(appDir: string): { path: string | null; tried: string[]; root: string | null; shown: string | null } {
  const root = locateRepoRoot(appDir);
  const fromEnv = process.env.GRAPHORRERY_GRAPH;
  const found = fromEnv ? resolveConfigured(fromEnv, appDir)
    : root ? { path: join(root, "graphify-out", "graph.json"), tried: [join(root, "graphify-out", "graph.json")] }
    : { path: null, tried: [`graphify-out/graph.json in every folder above ${appDir}`] };
  const rel = found.path && root ? relative(root, found.path) : null;
  const shown = found.path ? (rel && !rel.startsWith("..") && !isAbsolute(rel) ? rel.replace(/\\/g, "/") : found.path) : null;
  return { ...found, root, shown };
}

export function graphSource(appDir: string): Plugin {
  return {
    name: "graphorrery-graph-source",
    configureServer(server) {
      const { path, tried, shown } = locateGraph(appDir);
      if (path) {
        server.watcher.add(path);
        server.watcher.on("change", (f) => {
          if (resolve(f) === path) server.ws.send({ type: "custom", event: "graphorrery:graph-changed" });
        });
        server.config.logger.info(`  graphorrery: reading ${path}`);
      } else {
        server.config.logger.warn(`  graphorrery: no graph found — tried ${tried.join(" · ")}`);
      }
      server.middlewares.use("/__graph", (_req, res) => {
        res.setHeader("content-type", "application/json; charset=utf-8");
        if (!path) {
          res.statusCode = 404;
          res.end(JSON.stringify({
            error: process.env.GRAPHORRERY_GRAPH
              ? `GRAPHORRERY_GRAPH=${process.env.GRAPHORRERY_GRAPH} was not found. A relative path is read from the repo root (the folder graphify runs in), then from the graphorrery folder.`
              : "No graphify graph found. Run graphify on this repo, or set GRAPHORRERY_GRAPH in graphorrery/.env to a graph.json (relative to the repo root).",
            tried }));
          return;
        }
        try { res.setHeader("x-graphorrery-source", encodeURIComponent(shown ?? path)); res.end(readFileSync(path, "utf8")); }
        catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: `could not read ${path}: ${String(e)}` })); }
      });
    },
  };
}
