// devServer/sameOrigin — a guard in front of GraphOrrery's own dev-server endpoints (/__graph, /__source, /__open,
// /__notes, /__filehashes, /__settings, /__cypher), so another web page open in the browser cannot drive them. Vite's
// CORS setting only stops such a page READING a response; a "simple" cross-site POST (a form, or fetch with no-cors and
// text/plain) still reaches the handler. So:
//   - a request whose Host header is not this machine's loopback — localhost, 127.0.0.1 or [::1], any port — is refused
//     with 403: only the page served from localhost may use the endpoints. This stops DNS rebinding (a
//     domain made to resolve to 127.0.0.1, so its page counts as same-origin); Vite's own host check
//     (server.allowedHosts) does not cover these endpoints, whose middleware runs before Vite's, and is not used here;
//   - a request whose Origin header names another origin (or "null") is refused with 403 — a browser sends Origin on
//     every cross-origin request; a same-origin GET, curl and scripts send none and pass;
//   - a POST must be content-type application/json — a type a cross-site page cannot send without a CORS preflight,
//     which this server never grants.
// Must be registered before the plugins it guards (vite.config.ts lists it first).
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

const GUARDED = ["/__graph", "/__source", "/__open", "/__notes", "/__filehashes", "/__settings", "/__cypher"];

const guarded = (url: string | undefined) => {
  const path = (url ?? "").split("?")[0];
  return GUARDED.some((p) => path === p || path.startsWith(`${p}/`));
};

function refuse(res: ServerResponse, status: number, error: string) {
  res.statusCode = status; res.setHeader("content-type", "application/json; charset=utf-8"); res.end(JSON.stringify({ error }));
}

// the request's Host header names this machine's loopback (localhost, 127.0.0.1, [::1]; any port)
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
function loopbackHost(req: IncomingMessage): boolean {
  try { return LOOPBACK.has(new URL(`http://${req.headers.host ?? ""}`).hostname); } catch { return false; }
}

// the request's Origin, when present, is this server's own (same host and port as the Host header)
function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

export function sameOriginGuard(): Plugin {
  return {
    name: "graphorrery-same-origin",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!guarded(req.url)) return next();
        if (!loopbackHost(req)) return refuse(res, 403, `host ${req.headers.host} refused: only localhost`);
        if (!sameOrigin(req)) return refuse(res, 403, `cross-origin request from ${req.headers.origin} refused`);
        if (req.method === "POST" && !/^application\/json\b/i.test(req.headers["content-type"] ?? ""))
          return refuse(res, 415, "a POST must be content-type application/json");
        next();
      });
    },
  };
}
