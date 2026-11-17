"""query-parity — runs graphify's own query (graphify.serve._query_graph_text, loaded exactly as the `graphify query`
CLI loads graph.json) on each question in a JSON file and writes the answers as JSON, for scripts/query-parity.mjs to
compare with GraphOrrery's port. Run it with the Python environment graphify is installed in.

Usage: python query-parity.py <graph.json> <questions.json> <out.json>
questions.json: [{"q": "...", "mode": "bfs"|"dfs", "depth": 2, "context": ["call", ...]}, ...]
"""
import json
import sys

from networkx.readwrite import json_graph
from graphify.serve import _query_graph_text

graph_path, questions_path, out_path = sys.argv[1:4]
raw = json.loads(open(graph_path, encoding="utf-8").read())
if "links" not in raw and "edges" in raw:
    raw = dict(raw, links=raw["edges"])
try:
    G = json_graph.node_link_graph(raw, edges="links")
except TypeError:
    G = json_graph.node_link_graph(raw)

answers = []
for case in json.loads(open(questions_path, encoding="utf-8").read()):
    answers.append(_query_graph_text(G, case["q"], mode=case.get("mode", "bfs"), depth=case.get("depth", 2),
                                     token_budget=10_000_000, context_filters=case.get("context") or None))
open(out_path, "w", encoding="utf-8").write(json.dumps(answers, ensure_ascii=False))
