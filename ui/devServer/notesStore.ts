// devServer/notesStore — the dev-server side of Notes. A note is ONE markdown file with a YAML header (one file per
// note, so notes from several people or agents merge without conflicts), kept in one of two folders:
//   private — <graphorrery>/private/notes/ beside the app (ignored by git; your own notes), or GRAPHORRERY_NOTES_PRIVATE
//   shared  — <repo root>/.graphorrery/notes/ (tracked; the team's and agents' notes), or GRAPHORRERY_NOTES_SHARED
//   GET  /__notes                         → { private, shared, notes: [{ scope, file, header, body, changed: [paths] }] }
//   POST /__notes { op: "save", scope, note: { header, body } }    → writes <id>.md (creating the folder)
//   POST /__notes { op: "move", id, to }                           → moves the file to the other folder
//   POST /__notes { op: "delete", id }                             → deletes the file
//   GET  /__filehashes?paths=a,b          → { "<path>": sha256 | null } (for a new note's "changed since" record)
// `changed` lists the anchored files whose content differs from the hash the note recorded. A file that is not a
// valid note (unparseable header, no id) is listed with `error` so it is visible, never silently skipped. Both folders
// are watched; a change (yours, a teammate's pull, an agent's edit) is pushed as "graphorrery:notes-changed".
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAbsolute, join, relative, resolve } from "node:path";
import { parse, stringify } from "yaml";
import type { Plugin } from "vite";
import { locateRepoRoot } from "./graphSource";

type Scope = "private" | "shared";
interface NoteFile { scope: Scope; file: string; header: Record<string, unknown>; body: string; changed: string[]; error?: string }

const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const ID = /^[a-z0-9][a-z0-9-]{2,80}$/;

function send(res: ServerResponse, status: number, body: object) {
  res.statusCode = status; res.setHeader("content-type", "application/json; charset=utf-8"); res.end(JSON.stringify(body));
}
async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
}

// split "---\n<yaml>\n---\n<body>"
function parseNote(text: string): { header: Record<string, unknown>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error("no YAML header (the file must start with ---)");
  const header = parse(m[1]) as unknown;
  if (!header || typeof header !== "object" || Array.isArray(header)) throw new Error("the header is not a YAML mapping");
  return { header: header as Record<string, unknown>, body: m[2] };
}
const renderNote = (header: Record<string, unknown>, body: string) => `---\n${stringify(header).trimEnd()}\n---\n${body.replace(/^\n+/, "")}`;

// appDir = the app (ui/); projectDir = the GraphOrrery folder that holds it and private/
export function notesStore(appDir: string, projectDir: string): Plugin {
  return {
    name: "graphorrery-notes",
    configureServer(server) {
      const root = locateRepoRoot(appDir);
      // a configured folder: absolute, or relative to the repo root (else the GraphOrrery folder)
      const configured = (v: string) => (isAbsolute(v) ? v : resolve(root ?? projectDir, v));
      const dirs: Record<Scope, string | null> = {
        private: process.env.GRAPHORRERY_NOTES_PRIVATE ? configured(process.env.GRAPHORRERY_NOTES_PRIVATE) : join(projectDir, "private", "notes"),
        shared: process.env.GRAPHORRERY_NOTES_SHARED ? configured(process.env.GRAPHORRERY_NOTES_SHARED) : root ? join(root, ".graphorrery", "notes") : null,
      };
      // a repo-relative file's content hash; null for a path outside the repo or a file that does not exist
      const fileHash = (rel: string): string | null => {
        if (!root || typeof rel !== "string" || !rel || isAbsolute(rel)) return null;
        const p = resolve(root, rel), r = relative(root, p);
        if (!r || r.startsWith("..") || isAbsolute(r)) return null;
        try { return sha256(readFileSync(p)); } catch { return null; }
      };
      const list = (): NoteFile[] => {
        const out: NoteFile[] = [];
        for (const scope of ["private", "shared"] as Scope[]) {
          const dir = dirs[scope];
          if (!dir || !existsSync(dir)) continue;
          for (const file of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
            try {
              const { header, body } = parseNote(readFileSync(join(dir, file), "utf8"));
              if (typeof header.id !== "string" || !header.id) throw new Error("the header has no id");
              const recorded = (header.files ?? {}) as Record<string, string>;
              const changed = Object.entries(recorded).filter(([p, h]) => fileHash(p) !== h).map(([p]) => p);
              out.push({ scope, file, header, body, changed });
            } catch (e) { out.push({ scope, file, header: {}, body: "", changed: [], error: (e as Error).message }); }
          }
        }
        return out;
      };
      const fileOf = (id: string): { scope: Scope; path: string } | null => {
        for (const scope of ["private", "shared"] as Scope[]) {
          const d = dirs[scope]; if (!d) continue;
          const p = join(d, `${id}.md`);
          if (existsSync(p)) return { scope, path: p };
        }
        return null;
      };

      // live: a change in either folder is pushed to the page. A folder that does not exist yet cannot be watched (a file
      // later created in it would never be reported), so it is checked for every 2 s and watched once it appears — then
      // the page reloads the notes, since it may arrive with files in it (e.g. a teammate's pull).
      const pushChanged = () => server.ws.send({ type: "custom", event: "graphorrery:notes-changed" });
      const watching = new Set<string>();
      const ensureWatched = (d: string | null) => {
        if (!d || watching.has(d) || !existsSync(d)) return false;
        server.watcher.add(d); watching.add(d); return true;
      };
      for (const d of Object.values(dirs)) ensureWatched(d);
      const poll = setInterval(() => { for (const d of Object.values(dirs)) if (ensureWatched(d)) pushChanged(); }, 2000);
      server.httpServer?.once("close", () => clearInterval(poll));
      const isNote = (f: string) => Object.values(dirs).some((d) => d && resolve(f).startsWith(d)) && f.endsWith(".md");
      for (const ev of ["add", "change", "unlink"] as const) server.watcher.on(ev, (f) => { if (isNote(f)) pushChanged(); });

      server.middlewares.use("/__notes", async (req, res) => {
        try {
          if (req.method === "GET") return send(res, 200, { private: dirs.private, shared: dirs.shared, notes: list() });
          if (req.method !== "POST") return send(res, 405, { error: "GET or POST only" });
          const b = await readJson(req);
          if (b.op === "save") {
            const scope = b.scope === "shared" ? "shared" : "private", dir = dirs[scope];
            const note = b.note as { header: Record<string, unknown>; body: string };
            const id = String(note?.header?.id ?? "");
            if (!ID.test(id)) return send(res, 400, { error: "a note id is lowercase letters, digits and dashes" });
            if (!dir) return send(res, 400, { error: `no ${scope} notes folder (no repo root found)` });
            const other = fileOf(id);
            if (other && other.scope !== scope) rmSync(other.path);
            mkdirSync(dir, { recursive: true }); ensureWatched(dir);
            writeFileSync(join(dir, `${id}.md`), renderNote(note.header, String(note.body ?? "")), "utf8");
            return send(res, 200, { saved: id });
          }
          if (b.op === "move") {
            const id = String(b.id), to: Scope = b.to === "shared" ? "shared" : "private";
            const cur = fileOf(id), dir = dirs[to];
            if (!cur) return send(res, 404, { error: `no note ${id}` });
            if (!dir) return send(res, 400, { error: `no ${to} notes folder` });
            mkdirSync(dir, { recursive: true }); ensureWatched(dir);
            renameSync(cur.path, join(dir, `${id}.md`));
            return send(res, 200, { moved: id, to });
          }
          if (b.op === "delete") {
            const cur = fileOf(String(b.id));
            if (!cur) return send(res, 404, { error: `no note ${String(b.id)}` });
            rmSync(cur.path);
            return send(res, 200, { deleted: b.id });
          }
          return send(res, 400, { error: "op must be save, move or delete" });
        } catch (e) { send(res, 500, { error: String(e) }); }
      });
      server.middlewares.use("/__filehashes", (req, res) => {
        const paths = new URL(req.url ?? "/", "http://local").searchParams.get("paths")?.split(",").filter(Boolean) ?? [];
        send(res, 200, Object.fromEntries(paths.map((p) => [p, fileHash(p)])));
      });
    },
  };
}
