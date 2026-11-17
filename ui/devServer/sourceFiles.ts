// devServer/sourceFiles — the dev-server side of the code panel. The repo root is graphSource's (the folder graphify
// runs in; the paths in graph.json's source_file are relative to it). Every request names a repo-relative path; one that resolves
// outside the root (absolute, `..`, or through a link) is refused with 403.
//   GET  /__source?path=<rel>             → { path, text, sha }   (sha = SHA-256 of the file's bytes)
//   POST /__source { path, sha, text }    → writes the file only if its current sha still equals `sha` (the file is
//                                           unchanged since it was opened), → { sha }; else 409 { error, sha }.
//   POST /__open { path, line }           → opens the file at the line in the user's editor (launch-editor, the
//                                           package Vite's own "open in editor" uses; it finds the running IDE or
//                                           reads LAUNCH_EDITOR / EDITOR).
// No git operation, formatting or project tooling runs here; the IDE and git pick a saved file up like any other edit.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAbsolute, relative, resolve, sep } from "node:path";
import launchEditor from "launch-editor";
import type { Plugin } from "vite";
import { locateRepoRoot } from "./graphSource";

const MAX_BYTES = 2 * 1024 * 1024;

const sha256 = (buf: Buffer | string) => createHash("sha256").update(buf).digest("hex");

class HttpError extends Error { constructor(readonly status: number, message: string, readonly extra: object = {}) { super(message); } }

function send(res: ServerResponse, status: number, body: object) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > MAX_BYTES * 2) throw new HttpError(413, "request too large"); chunks.push(c as Buffer); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>; }
  catch { throw new HttpError(400, "request body is not JSON"); }
}

// a repo-relative path → its absolute path, refused unless it (and its real path) stays inside the root
function inside(root: string, rel: unknown): string {
  if (typeof rel !== "string" || !rel || isAbsolute(rel)) throw new HttpError(400, "path must be repo-relative");
  const abs = resolve(root, rel);
  const within = (p: string) => { const r = relative(root, p); return r !== "" && !r.startsWith("..") && !isAbsolute(r); };
  if (!within(abs)) throw new HttpError(403, `${rel} is outside the repo`);
  let real: string;
  try { real = realpathSync(abs); } catch { throw new HttpError(404, `${rel} not found`); }
  if (!within(real)) throw new HttpError(403, `${rel} resolves outside the repo`);
  return real;
}

export function sourceFiles(appDir: string): Plugin {
  return {
    name: "graphorrery-source-files",
    configureServer(server) {
      const repo = locateRepoRoot(appDir);
      const root = repo ? realpathSync(repo) : null;
      const handle = (fn: (req: IncomingMessage, url: URL) => Promise<object>) =>
        async (req: IncomingMessage, res: ServerResponse) => {
          try {
            if (!root) throw new HttpError(404, "no graphify graph found, so no repo root");
            send(res, 200, await fn(req, new URL(req.url ?? "/", "http://local")));
          } catch (e) {
            if (e instanceof HttpError) send(res, e.status, { error: e.message, ...e.extra });
            else send(res, 500, { error: String(e) });
          }
        };

      server.middlewares.use("/__source", handle(async (req, url) => {
        if (req.method === "GET") {
          const abs = inside(root!, url.searchParams.get("path"));
          if (statSync(abs).size > MAX_BYTES) throw new HttpError(413, "file is larger than 2 MB");
          const buf = readFileSync(abs);
          return { path: url.searchParams.get("path"), text: buf.toString("utf8"), sha: sha256(buf) };
        }
        if (req.method === "POST") {
          const body = await readJson(req);
          const abs = inside(root!, body.path);
          if (typeof body.text !== "string" || typeof body.sha !== "string") throw new HttpError(400, "text and sha are required");
          const current = sha256(readFileSync(abs));
          if (current !== body.sha) throw new HttpError(409, "the file changed on disk since it was opened", { sha: current });
          writeFileSync(abs, body.text, "utf8");
          return { sha: sha256(body.text) };
        }
        throw new HttpError(405, "GET or POST only");
      }));

      server.middlewares.use("/__open", handle(async (req) => {
        if (req.method !== "POST") throw new HttpError(405, "POST only");
        const body = await readJson(req);
        const abs = inside(root!, body.path);
        const line = typeof body.line === "number" && body.line > 0 ? Math.floor(body.line) : 1;
        await new Promise<void>((ok, fail) => {
          let failed = false;
          launchEditor(`${abs}:${line}`, undefined, (_file: string, err: string | null) => { failed = true; fail(new HttpError(500, `could not open an editor: ${err ?? "unknown error"}`)); });
          setTimeout(() => { if (!failed) ok(); }, 300);
        });
        return { opened: true };
      }));
      if (root) server.config.logger.info(`  graphorrery: source files from ${root}${sep}`);
    },
  };
}
