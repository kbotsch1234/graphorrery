// devServer/cypherWorker — the Cypher engine (Ladybug's synchronous Node API) in a Node worker thread owned by the dev
// server (devServer/cypherEngine), so a query that runs too long is stopped by ending this thread — the engine's own
// query timeout is not exported by its WebAssembly build. Plain JavaScript: Node runs it as it is.
//   in:  { id, t: "load", files: { nodes, links }, ddl: string[], csvOpts, bufferPool, threads }
//        { id, t: "query", query, maxRows }           { id, t: "algorithm", call, value }        { id, t: "version" }
//   out: { id, ok: true, ... } | { id, ok: false, error }
import { parentPort } from "node:worker_threads";
import { createRequire } from "node:module";

const lbug = createRequire(import.meta.url)("@ladybugdb/wasm-core/nodejs/sync");
let ready = null, db = null, conn = null;

const run = (statement) => {
  const r = conn.query(statement);
  if (!r.isSuccess()) { const m = r.getErrorMessage(); r.close(); throw new Error(m); }
  return r;
};

const handlers = {
  async load({ files, ddl, csvOpts, bufferPool, threads }) {
    ready ??= lbug.init();
    await ready;
    conn?.close(); db?.close();
    db = new lbug.Database(":memory:", bufferPool, threads);
    conn = new lbug.Connection(db, threads);
    for (const s of ddl) run(s).close();
    run(`COPY CodeNode FROM '${files.nodes}' ${csvOpts}`).close();
    run(`COPY LINK FROM '${files.links}' ${csvOpts}`).close();
    return {};
  },
  // at most maxRows rows, read one at a time (a huge result is never built whole)
  query({ query, maxRows }) {
    const r = run(query);
    try {
      const columns = r.getColumnNames(), total = r.getNumTuples(), rows = [];
      while (rows.length < maxRows && r.hasNext()) {
        const v = r.getNext();
        rows.push(Object.fromEntries(columns.map((c, i) => [c, v[i]])));
      }
      return { columns, rows, total };
    } finally { r.close(); }
  },
  algorithm({ call, value }) {
    const name = `G${Date.now()}`;
    run(`CALL project_graph('${name}', ['CodeNode'], ['LINK'])`).close();
    try {
      const r = run(`CALL ${call}('${name}') RETURN node.id AS id, ${value} AS value`);
      try { return { rows: r.getAllObjects() }; } finally { r.close(); }
    } finally { try { run(`CALL drop_projected_graph('${name}')`).close(); } catch { /* already gone */ } }
  },
  async version() { ready ??= lbug.init(); await ready; return { version: lbug.getVersion() }; },
};

parentPort.on("message", async (m) => {
  try { parentPort.postMessage({ id: m.id, ok: true, ...(await handlers[m.t](m)) }); }
  catch (e) { parentPort.postMessage({ id: m.id, ok: false, error: e instanceof Error ? e.message : String(e) }); }
});
