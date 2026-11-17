// model/godNodes — graphify's "god nodes": the most-connected real entities, ported from graphify's analyze.god_nodes
// (graphify 0.9.23, MIT, © 2026 Safi Shamsi) so the list matches GRAPH_REPORT.md. Nodes are ranked by degree (links
// touching them); skipped, as graphify does: file-level hub nodes (label is the file's name or a path suffix of it),
// method stubs ('.name()'), module-level function stubs ('name()' with at most one link), concept nodes (no source
// file, or one without an extension), JSON key nodes and builtin / mock / stdlib type names. React-free.
import type { GraphModel } from "./graphifyModel";

const BUILTIN_NOISE_LABELS = new Set([
  "str", "int", "float", "bool", "bytes", "bytearray", "complex", "object", "True", "False",
  "MagicMock", "Mock", "AsyncMock", "NonCallableMock", "NonCallableMagicMock", "PropertyMock", "patch", "sentinel",
  "Path", "Any", "Optional", "List", "Dict", "Set", "Tuple", "Union", "Callable", "Type", "ClassVar", "Final", "Literal",
  "Protocol", "Counter", "defaultdict", "OrderedDict", "datetime", "Enum", "os", "sys", "re", "json", "io", "abc", "typing",
]);
const JSON_NOISE_LABELS = new Set([
  "start", "end", "name", "id", "type", "properties", "value", "key", "data", "items", "title", "description", "version",
  "dependencies", "devdependencies", "peerdependencies", "optionaldependencies", "bundleddependencies", "bundledependencies",
]);

export interface GodNode { id: string; label: string; degree: number }

const isFileNodeLabel = (label: string, sourceFile: string): boolean => {
  const sf = sourceFile.replace(/\\/g, "/");
  if (label === sf.slice(sf.lastIndexOf("/") + 1)) return true;
  return label.includes("/") && (sf === label || sf.endsWith(`/${label}`));
};

export function nodeDegrees(model: GraphModel): Map<string, number> {
  const deg = new Map<string, number>();
  for (const l of model.links) {
    deg.set(l.source, (deg.get(l.source) ?? 0) + 1);
    if (l.target !== l.source) deg.set(l.target, (deg.get(l.target) ?? 0) + 1);
  }
  return deg;
}

export function godNodes(model: GraphModel, degree: ReadonlyMap<string, number>, topN = 10): GodNode[] {
  const out: GodNode[] = [];
  const ranked = [...model.nodes].sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0));
  for (const n of ranked) {
    const d = degree.get(n.id) ?? 0, label = n.label, src = n.sourceFile ?? "";
    if (label && src && isFileNodeLabel(label, src)) continue;
    if (label.startsWith(".") && label.endsWith("()")) continue;
    if (label.endsWith("()") && d <= 1) continue;
    if (!src || !src.slice(src.lastIndexOf("/") + 1).includes(".")) continue;
    if (src.toLowerCase().endsWith(".json") && JSON_NOISE_LABELS.has(label.trim().toLowerCase())) continue;
    if (BUILTIN_NOISE_LABELS.has(label)) continue;
    out.push({ id: n.id, label, degree: d });
    if (out.length >= topN) break;
  }
  return out;
}
