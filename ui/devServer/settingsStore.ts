// devServer/settingsStore — the dev-server side of the saved view settings (Settings rail: physics, nodes, edges,
// selection, camera, large graphs). They are kept in <graphorrery>/settings/view.json beside the app (ignored by git), so
// they survive a reload and a server restart; the page writes the whole object back in place on every change, and
// Defaults writes the defaults. The page fills in any key the file lacks (model/viewSliders withDefaults).
//   GET  /__settings            → { view: object | null }   (null = no file yet: the page uses its defaults)
//   POST /__settings { view }   → writes the file (to a temporary file, then renamed over it, so a crash never leaves
//                                 half a file)
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import type { Plugin } from "vite";

function send(res: ServerResponse, status: number, body: object) {
  res.statusCode = status; res.setHeader("content-type", "application/json; charset=utf-8"); res.end(JSON.stringify(body));
}
async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

export function settingsStore(projectDir: string): Plugin {
  return {
    name: "graphorrery-settings",
    configureServer(server) {
      const dir = join(projectDir, "settings"), file = join(dir, "view.json");
      server.middlewares.use("/__settings", async (req, res) => {
        try {
          if (req.method === "GET") {
            if (!existsSync(file)) return send(res, 200, { view: null });
            return send(res, 200, { view: JSON.parse(readFileSync(file, "utf8")) as unknown });
          }
          if (req.method !== "POST") return send(res, 405, { error: "GET or POST only" });
          const b = JSON.parse(await readBody(req)) as { view?: unknown };
          if (!b.view || typeof b.view !== "object") return send(res, 400, { error: "a view object is required" });
          mkdirSync(dir, { recursive: true });
          writeFileSync(`${file}.tmp`, `${JSON.stringify(b.view, null, 2)}\n`);
          renameSync(`${file}.tmp`, file);
          return send(res, 200, { saved: true });
        } catch (e) { send(res, 500, { error: `settings: ${(e as Error).message}` }); }
      });
    },
  };
}
