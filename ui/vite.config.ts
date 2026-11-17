import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { graphSource } from "./devServer/graphSource";
import { sourceFiles } from "./devServer/sourceFiles";
import { notesStore } from "./devServer/notesStore";
import { cypherEngine } from "./devServer/cypherEngine";
import { settingsStore } from "./devServer/settingsStore";
import { sameOriginGuard } from "./devServer/sameOrigin";

// GraphOrrery dev server: the app runs in the browser; the dev server serves graphify's graph.json, the repo's source
// files for the code panel (read, guarded save, open in the IDE), the notes (one markdown file each, private or
// shared), the Cypher engine (the graph loaded into an in-memory graph database) and the saved view settings. Port 5174
// so it can run beside another Vite app on 5173.
// This folder (ui/) is the app. The GraphOrrery folder above it (projectDir) holds the documentation, private/,
// settings/ and GraphOrrery's OWN .env — not the .env of the repo GraphOrrery sits in, which is never read.
// Configuration: the dev server reads GRAPHORRERY_GRAPH, GRAPHORRERY_NOTES_PRIVATE, GRAPHORRERY_NOTES_SHARED and
// LAUNCH_EDITOR from the environment, or from <projectDir>/.env (ignored by git; see .env.example there). A value set
// in the environment wins over the file. A relative path is relative to the repo root (the folder graphify runs in);
// a graph path not found there is also tried from projectDir (devServer/graphSource).
const appDir = fileURLToPath(new URL(".", import.meta.url));
const projectDir = fileURLToPath(new URL("..", import.meta.url));
const KEYS = ["GRAPHORRERY_GRAPH", "GRAPHORRERY_NOTES_PRIVATE", "GRAPHORRERY_NOTES_SHARED", "LAUNCH_EDITOR"];
// the keys this config took from .env (not from the shell): Vite restarts the server in the same process when .env
// changes, so those are re-read on every restart instead of the first value sticking
const FROM_FILE = "GRAPHORRERY__FROM_ENV_FILE";
// .env read directly, NOT with Vite's loadEnv: loadEnv lays process.env over the file, so after a restart it would
// hand back the value this config put into process.env the previous time — the edited file would never be seen
const readEnvFile = (): Record<string, string> => {
  const f = join(projectDir, ".env");
  return existsSync(f) ? parseEnv(readFileSync(f, "utf8")) as Record<string, string> : {};
};

export default defineConfig(() => {
  const env = readEnvFile();
  const fromFile = new Set((process.env[FROM_FILE] ?? "").split(",").filter(Boolean));
  for (const k of KEYS) {
    if (process.env[k] && !fromFile.has(k)) continue;   // set in the shell: it wins
    const v = env[k]?.trim();
    if (v) { process.env[k] = v; fromFile.add(k); }
    else { delete process.env[k]; fromFile.delete(k); }
  }
  process.env[FROM_FILE] = [...fromFile].join(",");
  return {
    // sameOriginGuard first: its middleware must run before the endpoints it guards
    plugins: [sameOriginGuard(), react(), graphSource(appDir), sourceFiles(appDir), notesStore(appDir, projectDir), cypherEngine(appDir), settingsStore(projectDir)],
    // GraphOrrery's .env is in projectDir; Vite watches it there and restarts the server when it changes
    envDir: projectDir,
    server: { port: 5174 },
    // the Cypher tab is loaded on first use; pre-bundle its editor packages at start so that first use does not make
    // Vite optimise them mid-session and reload the page
    optimizeDeps: { include: ["@codemirror/autocomplete", "@codemirror/legacy-modes/mode/cypher"] },
  };
});
