// model/codeNodeSchema — the ONE definition of the Cypher engine's CodeNode table: each property's name and type, how it
// is read from a graph.json node (devServer/cypherEngine writes it into the engine) and from the viewer model (the
// Inspector's Properties). So the table, the loaded values and the Properties list cannot drift apart. React-free.
import type { CodeNode } from "./graphifyModel";

type Raw = Record<string, unknown>;
export interface CodeNodeProperty {
  name: string;
  type: "STRING" | "INT64";
  fromRaw: (n: Raw) => unknown;            // graph.json node → the value loaded into the engine
  fromModel: (n: CodeNode) => string | number | null;   // viewer model → the same value
}

const lineOf = (loc: unknown): number | null => { const m = /^L(\d+)/.exec(String(loc ?? "")); return m ? Number(m[1]) : null; };

export const CODE_NODE_PROPERTIES: readonly CodeNodeProperty[] = [
  { name: "id", type: "STRING", fromRaw: (n) => n.id, fromModel: (n) => n.id },
  { name: "label", type: "STRING", fromRaw: (n) => n.label, fromModel: (n) => n.label },
  { name: "file_type", type: "STRING", fromRaw: (n) => n.file_type, fromModel: (n) => n.fileType },
  { name: "source_file", type: "STRING", fromRaw: (n) => n.source_file, fromModel: (n) => n.sourceFile },
  { name: "line", type: "INT64", fromRaw: (n) => lineOf(n.source_location), fromModel: (n) => n.line },
  { name: "community", type: "INT64", fromRaw: (n) => n.community, fromModel: (n) => n.community },
  { name: "community_name", type: "STRING", fromRaw: (n) => n.community_name, fromModel: (n) => n.communityName },
];

export const CODE_NODE_DDL = `CREATE NODE TABLE CodeNode(${CODE_NODE_PROPERTIES.map((p) => `${p.name} ${p.type}`).join(", ")}, PRIMARY KEY(id))`;
