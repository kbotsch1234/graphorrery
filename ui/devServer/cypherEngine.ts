// devServer/cypherEngine — the dev-server side of the Cypher tab: graphify's graph.json loaded into an in-memory graph
// database (Ladybug, MIT — the maintained fork of Kùzu — as its WebAssembly build for Node, so there is nothing to compile
// and no native library). The schema is generic:
//   CodeNode(id, label, file_type, source_file, line, community, community_name)
//   LINK(FROM CodeNode TO CodeNode, relation, context, confidence, confidence_score, weight)
// Loading is BULK only: the graph is written as two CSV files into ui/.cache/cypher/ (ignored by git) and read with one
// COPY per table — never row by row. The folder is TRANSIENT: it is emptied when the server starts and when it closes, and
// rewritten when graphify rewrites graph.json (the next request reloads).
//   GET  /__cypher                     → { state, nodes, links, droppedLinks, timings, version, error }
//   POST /__cypher { query, maxRows?, timeoutS? }   → { columns, rows, total, truncated }   (a Cypher error is a 400
//                                        with the engine's message)
//   POST /__cypher { algorithm, timeoutS? }         → { rows: [{ id, value }] } for louvain | page_rank | components | k_core
// The engine runs in a Node worker thread of its own (devServer/cypherWorker.mjs), so a long query does not block the dev
// server. LIMITS (the page's Settings → Performance): a query returns at most `maxRows` rows (read one at a time, so a huge
// result is never built whole); one still running after `timeoutS` is STOPPED by ending the worker thread (the engine's
// own timeout is not in its WebAssembly build) and the next request loads the graph again; the database uses at most
// half the CPU cores and a quarter of the memory (4 GiB at most).
import { availableParallelism, totalmem } from "node:os";
import { mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, isAbsolute, join, parse as parsePath, resolve } from "node:path";
import { Worker } from "node:worker_threads";
import type { Plugin } from "vite";
import { locateGraph } from "./graphSource";

interface Loaded { nodes: number; links: number; droppedLinks: number; timings: Record<string, number> }

const DDL = [
  "CREATE NODE TABLE CodeNode(id STRING, label STRING, file_type STRING, source_file STRING, line INT64, community INT64, community_name STRING, PRIMARY KEY(id))",
  "CREATE REL TABLE LINK(FROM CodeNode TO CodeNode, relation STRING, context STRING, confidence STRING, confidence_score DOUBLE, weight DOUBLE)",
];
const CSV_OPTS = "(HEADER=true, QUOTE='\"', ESCAPE='\"')";
// the database's share of the machine (its defaults are every core and most of the memory)
const MAX_THREADS = Math.max(1, Math.floor(availableParallelism() / 2));
const BUFFER_POOL_BYTES = Math.min(4 * 1024 ** 3, Math.floor(totalmem() / 4));
// the limits a request may ask for (the page's settings), and the defaults when it asks for none
const LIMITS = { rows: { def: 10000, max: 1_000_000 }, timeoutS: { def: 30, max: 600 } };
const limit = (v: unknown, l: { def: number; max: number }) => (typeof v === "number" && v > 0 ? Math.min(v, l.max) : l.def);
// loading the graph gets its own, longer allowance
const LOAD_TIMEOUT_MS = 10 * 60 * 1000;
// the bundled algorithms: each CALL yields the projected `node` plus one value, returned as { id, value }
export const ALGORITHMS: Record<string, { call: string; value: string }> = {
  louvain: { call: "louvain", value: "CAST(louvain_id AS DOUBLE)" },
  page_rank: { call: "page_rank", value: "rank" },
  components: { call: "weakly_connected_components", value: "CAST(group_id AS DOUBLE)" },
  k_core: { call: "k_core_decomposition", value: "CAST(k_degree AS DOUBLE)" },
};

const csv = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const lineOf = (loc: unknown): string => /^L(\d+)/.exec(String(loc ?? ""))?.[1] ?? "";
// the engine's Node build reads the host disk through POSIX-style paths on the current drive
const enginePath = (p: string): string => p.replace(/^[A-Za-z]:/, "").replace(/\\/g, "/");

// Ladybug returns integers as BigInt or as boxed Number objects; unwrap both so rows serialise as plain JSON
const plain = (v: unknown): unknown => {
  if (typeof v === "bigint") return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
  if (v instanceof Number || v instanceof Boolean || v instanceof String) return v.valueOf();
  if (Array.isArray(v)) return v.map(plain);
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
};

function send(res: ServerResponse, status: number, body: object) {
  res.statusCode = status; res.setHeader("content-type", "application/json; charset=utf-8"); res.end(JSON.stringify(body));
}
async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
}

// graph.json → nodes.csv + links.csv; a link to a node that is not in the graph is counted and left out
function writeCsv(graphPath: string, dir: string): { nodes: number; links: number; dropped: number; files: { nodes: string; links: string } } {
  const g = JSON.parse(readFileSync(graphPath, "utf8")) as { nodes: Record<string, unknown>[]; links?: Record<string, unknown>[]; edges?: Record<string, unknown>[] };
  const ids = new Set(g.nodes.map((n) => String(n.id)));
  const all = g.links ?? g.edges ?? [];
  const links = all.filter((l) => ids.has(String(l.source)) && ids.has(String(l.target)));
  const nOut = ["id,label,file_type,source_file,line,community,community_name"];
  for (const n of g.nodes) nOut.push([n.id, n.label, n.file_type, n.source_file, lineOf(n.source_location), n.community, n.community_name].map(csv).join(","));
  const lOut = ["from,to,relation,context,confidence,confidence_score,weight"];
  for (const l of links) lOut.push([l.source, l.target, l.relation, l.context, l.confidence, l.confidence_score, l.weight].map(csv).join(","));
  mkdirSync(dir, { recursive: true });
  const files = { nodes: join(dir, "nodes.csv"), links: join(dir, "links.csv") };
  writeFileSync(files.nodes, nOut.join("\n") + "\n");
  writeFileSync(files.links, lOut.join("\n") + "\n");
  return { nodes: g.nodes.length, links: links.length, dropped: all.length - links.length, files };
}

// the engine's worker thread: one request at a time per id; a request past its time is answered with an error and the
// thread is ended (the graph is loaded again on the next request)
function engineThread(appDir: string, onEnded: () => void) {
  let worker: Worker | null = null, seq = 0;
  const pending = new Map<number, { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  const end = (why: Error) => {
    const w = worker; worker = null;
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(why); }
    pending.clear();
    if (w) { void w.terminate(); onEnded(); }
  };
  const start = () => {
    const w = new Worker(join(appDir, "devServer", "cypherWorker.mjs"));
    w.on("message", (m: { id: number; ok: boolean; error?: string } & Record<string, unknown>) => {
      const p = pending.get(m.id); if (!p) return;
      pending.delete(m.id); clearTimeout(p.timer);
      if (m.ok) p.resolve(m); else p.reject(new Error(m.error));
    });
    w.on("error", (e) => end(new Error(`the Cypher engine failed: ${e.message}`)));
    w.on("exit", () => { if (worker === w) end(new Error("the Cypher engine stopped")); });
    return w;
  };
  return {
    request(msg: Record<string, unknown>, timeoutMs: number, timeoutMessage: string): Promise<Record<string, unknown>> {
      worker ??= start();
      const id = ++seq, w = worker;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { if (worker === w) end(new Error(timeoutMessage)); }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        w.postMessage({ ...msg, id });
      });
    },
    close() { end(new Error("the dev server is closing")); },
  };
}

export function cypherEngine(appDir: string): Plugin {
  return {
    name: "graphorrery-cypher-engine",
    configureServer(server) {
      const { path: graphPath } = locateGraph(appDir);
      const cacheDir = join(appDir, ".cache", "cypher");

      let loaded: Loaded | null = null;
      let loading: Promise<Loaded> | null = null;
      let stale = true;
      let lastError: string | null = null;
      let version: string | null = null;
      // a stopped engine thread takes the loaded graph with it
      const engine = engineThread(appDir, () => { loaded = null; stale = true; });

      // load (or reload after graphify rewrote graph.json, or after a stopped query): write the CSVs, then the worker
      // builds a fresh in-memory database with one COPY per table
      const load = async (): Promise<Loaded> => {
        if (!graphPath) throw new Error("No graphify graph found. Run graphify on this repo, or set GRAPHORRERY_GRAPH to its graph.json.");
        if (isAbsolute(cacheDir) && parsePath(resolve(cacheDir)).root.toLowerCase() !== parsePath(resolve(process.cwd())).root.toLowerCase())
          throw new Error(`the Cypher cache ${cacheDir} must be on the same drive as the working directory ${process.cwd()}`);
        const timings: Record<string, number> = {};
        let t = performance.now();
        const data = writeCsv(graphPath, cacheDir);
        timings.writeCsv = performance.now() - t;
        t = performance.now();
        await engine.request({ t: "load", files: { nodes: enginePath(data.files.nodes), links: enginePath(data.files.links) }, ddl: DDL,
          csvOpts: CSV_OPTS, bufferPool: BUFFER_POOL_BYTES, threads: MAX_THREADS }, LOAD_TIMEOUT_MS, "loading the graph into the Cypher engine took too long");
        timings.copy = performance.now() - t;
        version ??= String((await engine.request({ t: "version" }, 60000, "the Cypher engine did not start")).version);
        stale = false;
        return { nodes: data.nodes, links: data.links, droppedLinks: data.dropped, timings };
      };
      const ready = async (): Promise<Loaded> => {
        if (loaded && !stale) return loaded;
        loading ??= load().then((l) => { loaded = l; lastError = null; return l; })
          .catch((e) => { lastError = (e as Error).message; throw e; })
          .finally(() => { loading = null; });
        return loading;
      };

      if (graphPath) server.watcher.on("change", (f) => { if (resolve(f) === graphPath) stale = true; });
      // the sweep removes the Cypher folder, then .cache/ itself once nothing else is in it. It runs at start (a
      // hard-killed earlier run leaves nothing behind) and at the end. Vite closes the server on SIGTERM only; Ctrl+C
      // (SIGINT) and closing the terminal (SIGHUP) would otherwise end the process with no close event, so those
      // signals and a normal exit sweep too.
      const sweep = () => {
        rmSync(cacheDir, { recursive: true, force: true });
        try { rmdirSync(dirname(cacheDir)); } catch { /* absent, or holds something else */ }
      };
      sweep();
      const onSignal = (sig: NodeJS.Signals) => { sweep(); process.exit(sig === "SIGINT" ? 130 : 129); };
      process.once("SIGINT", onSignal); process.once("SIGHUP", onSignal); process.once("exit", sweep);
      server.httpServer?.once("close", () => {
        process.off("SIGINT", onSignal); process.off("SIGHUP", onSignal); process.off("exit", sweep);
        engine.close();
        sweep();
      });

      server.middlewares.use("/__cypher", async (req, res) => {
        try {
          if (req.method === "GET") {
            const l = loaded;
            return send(res, 200, { state: loading ? "loading" : l && !stale ? "ready" : lastError ? "error" : "idle",
              nodes: l?.nodes ?? null, links: l?.links ?? null, droppedLinks: l?.droppedLinks ?? null, timings: l?.timings ?? null,
              version, error: lastError });
          }
          if (req.method !== "POST") return send(res, 405, { error: "GET or POST only" });
          const b = await readJson(req);
          try { await ready(); } catch (e) { return send(res, 503, { error: `the graph could not be loaded: ${(e as Error).message}` }); }
          const timeoutS = limit(b.timeoutS, LIMITS.timeoutS);
          const stopped = `stopped after ${timeoutS} s (Settings → Performance → Cypher time limit); the graph is loaded again for the next query`;
          if (typeof b.query === "string") {
            let r;
            try { r = await engine.request({ t: "query", query: b.query, maxRows: limit(b.maxRows, LIMITS.rows) }, timeoutS * 1000, stopped); }
            catch (e) { return send(res, 400, { error: (e as Error).message }); }
            const rows = r.rows as unknown[], total = Number(plain(r.total));
            return send(res, 200, { columns: r.columns, rows: plain(rows), total, truncated: total > rows.length });
          }
          if (typeof b.algorithm === "string") {
            const a = ALGORITHMS[b.algorithm];
            if (!a) return send(res, 400, { error: `unknown algorithm "${b.algorithm}" (one of ${Object.keys(ALGORITHMS).join(", ")})` });
            try { const r = await engine.request({ t: "algorithm", call: a.call, value: a.value }, timeoutS * 1000, stopped); return send(res, 200, { rows: plain(r.rows) }); }
            catch (e) { return send(res, 400, { error: (e as Error).message }); }
          }
          return send(res, 400, { error: "POST { query } or { algorithm }" });
        } catch (e) { send(res, 500, { error: String(e) }); }
      });
      server.config.logger.info("  graphorrery: Cypher engine on /__cypher (loads on first use)");
    },
  };
}
