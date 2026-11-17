// third-party-notices — writes THIRD-PARTY-NOTICES.md for GraphOrrery from what is actually installed: every package in
// the production dependency tree of package-lock.json (what the browser build bundles, plus the dev server's own
// runtime packages), each with its license and copyright line read from the installed package's package.json and
// LICENSE file, never from memory. The code adapted from graphify is listed first with graphify's full MIT notice.
// Fails (exit 1) if any production package has no license. Usage: npm run notices
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// the app (ui/) holds the packages; the notices file sits in the GraphOrrery folder above it, beside LICENSE
const tool = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const project = resolve(tool, "..");
const lock = JSON.parse(readFileSync(join(tool, "package-lock.json"), "utf8"));
const pkgs = Object.entries(lock.packages).filter(([path, p]) => path.startsWith("node_modules/") && !p.dev && !p.devOptional);

const licenseFile = (dir) => readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
const repoUrl = (pj) => {
  const r = typeof pj.repository === "string" ? pj.repository : pj.repository?.url;
  return (r ?? pj.homepage ?? "").replace(/^git\+/, "").replace(/\.git$/, "").replace(/^git:\/\//, "https://").replace(/^github:/, "https://github.com/");
};

const rows = [], missing = [];
for (const [path] of pkgs) {
  const dir = join(tool, path);
  if (!existsSync(join(dir, "package.json"))) continue;   // optional platform package not installed here
  const pj = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const lic = typeof pj.license === "string" ? pj.license : pj.license?.type ?? (pj.licenses ?? []).map((l) => l.type).join(" OR ");
  const lf = licenseFile(dir);
  const copyright = lf ? (readFileSync(join(dir, lf), "utf8").split(/\r?\n/).find((l) => /copyright\s*(\(c\)|©|\d)/i.test(l)) ?? "").trim() : "";
  if (!lic) missing.push(pj.name);
  rows.push({ name: pj.name, version: pj.version, lic: lic || "UNKNOWN", url: repoUrl(pj), copyright, file: lf ? `ui/${path}/${lf}` : "(no license file in the package)" });
}
rows.sort((a, b) => a.name.localeCompare(b.name));

const graphifyMit = `MIT License

Copyright (c) 2026 Safi Shamsi

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

const md = `# Third-Party Notices

GraphOrrery is licensed under the AGPL-3.0 (see \`LICENSE\`). It includes code adapted from graphify and depends on the
open-source packages below, fetched by \`npm install\`; the browser build bundles them. All are permissive and
compatible with the AGPL-3.0. Each package's full license text ships inside it under \`ui/node_modules/<package>/\` and
must accompany any distributed build. This file is generated from the installed packages by \`npm run notices\` (in
\`ui/\`).

## graphify — code adapted into GraphOrrery

- Project: https://github.com/Graphify-Labs/graphify (graphify 0.9.23, Python package \`graphifyy\`)
- License: **MIT**
- Adapted: \`ui/src/search/graphifyQuery.ts\` (the \`graphify query\` search — query terms and stopwords, IDF scoring,
  seed picking, context filters, BFS / DFS, the text answer) and \`ui/src/model/godNodes.ts\` (the god-node ranking),
  ported to TypeScript from \`graphify/serve.py\` and \`graphify/analyze.py\`.

\`\`\`
${graphifyMit}
\`\`\`

## npm packages (${rows.length})

| Package | Version | License | Copyright | Project |
|---|---|---|---|---|
${rows.map((r) => `| \`${r.name}\` | ${r.version} | ${r.lic} | ${r.copyright.replace(/\|/g, "\\|") || `see \`${r.file}\``} | ${r.url} |`).join("\n")}
`;
writeFileSync(join(project, "THIRD-PARTY-NOTICES.md"), md);
console.log(`THIRD-PARTY-NOTICES.md: graphify + ${rows.length} packages`);
if (missing.length) { console.error(`no license declared: ${missing.join(", ")}`); process.exit(1); }
