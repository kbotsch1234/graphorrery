# GraphOrrery

A 3D viewer for [graphify](https://github.com/Graphify-Labs/graphify) output. It reads the
`graphify-out/graph.json` graphify already writes and draws it as a force-directed layout you can fly through, search
the way you would ask graphify, and read the code behind any node. It runs offline in the browser and never writes to
`graphify-out/`.

https://github.com/user-attachments/assets/9b86b426-825b-4841-9403-8ddf95c27687

## Run

GraphOrrery is not a project of its own: it lives inside the repo you already use graphify in. Copy this `graphorrery`
folder anywhere inside that repo (at its root is simplest), then:

```
cd graphorrery/ui
npm ci
npm run dev        # http://localhost:5174
```

Nothing else in your repo changes: GraphOrrery has its own `package.json`, its own `node_modules` and its own optional
`.env` (below), and its `.gitignore` keeps its local files out of your repo's git. Its `.graphifyignore` keeps graphify
from indexing GraphOrrery itself, so your graph shows only your own code (graphify reads `.graphifyignore` files in
subfolders; with a graphify version that does not, add `graphorrery/` to the `.graphifyignore` at your repo's root).

| In `graphorrery/` | What it is |
|---|---|
| `README.md`, `AGENT_NOTES.md`, `LICENSE`, `THIRD-PARTY-NOTICES.md` | the documentation |
| `.graphifyignore` | keeps graphify from indexing GraphOrrery itself |
| `graphorrery_worked/` | example graphs of GraphOrrery's own code (see *Try it on its own*) |
| `docs/media/` | the GIFs in this README |
| `ui/` | the app (run `npm` commands here) |
| `.env.example` → `.env` | GraphOrrery's own configuration, optional (ignored by git) |
| `private/` | your private notes, created on first use (ignored by git) |
| `settings/` | your saved view settings (`view.json`), created on first use (ignored by git) |

The dev server finds `graphify-out/graph.json` by looking in each folder above GraphOrrery in turn, so it finds your
repo's graph wherever you put the folder. When graphify rewrites the file, the page reloads the graph.

### Try it on its own (just cloned)

`graphorrery_worked/` holds two graphs of GraphOrrery's own code, so you can try it without putting it in another
repo or running graphify:

| File | What it is |
|---|---|
| `graph.json` | graphify's graph of GraphOrrery itself — 676 nodes, 1,231 links, 26 communities |
| `graph_5k.json` | that graph copied 8 times and lightly cross-linked — 5,408 nodes, 9,848 links: a large graph, to try folding, the settle countdown and the Performance settings |
| `GRAPH_REPORT.md` | graphify's report for `graph.json` |
| `use_me_to_test_editing.py` | a small made-up module in the graph, to try the code panel's Edit and Save on without touching GraphOrrery's own code (`git checkout` restores it) |

1. Clone this repository and go into it.
2. Create a file named `.env` in that folder (beside `.env.example`) with the line
   `GRAPHORRERY_GRAPH=graphorrery_worked/graph.json`.
3. `cd ui`, `npm ci`, `npm run dev`, and open http://localhost:5174.

To switch to the large one, change the line to `GRAPHORRERY_GRAPH=graphorrery_worked/graph_5k.json` and save: the page
loads it (it opens folded — see *Large graphs*). The code panel shows the files of the clone, so the examples' code
views match only in a clone of GraphOrrery itself; inside another repo it reads that repo's files.

For Cypher queries the dev server loads the graph into an in-memory graph database ([Ladybug](https://github.com/LadybugDB/ladybug),
as WebAssembly — nothing to compile). It writes the graph as two CSV files into `ui/.cache/cypher/` (ignored by git)
and bulk-loads them. The folder is deleted when the dev server stops (Ctrl+C, closing the terminal) and swept again
when it starts.

### Configuration (optional)

Most setups need none. To change a default, copy `graphorrery/.env.example` to **`graphorrery/.env`** — GraphOrrery's
own file, beside the example (ignored by git) — and fill in only the keys you need. It is **not** your repo's `.env`:
GraphOrrery never reads that file and nothing needs adding to it. The dev server watches `graphorrery/.env` and
restarts when it changes. The same keys also work as ordinary environment variables, which win over the file.

A relative path is relative to your **repo root** — the folder graphify runs in (the nearest folder above GraphOrrery
with `graphify-out/graph.json`, else with `.git`); a graph path not found there is also tried from `graphorrery/`.
Either slash works, and an absolute path works too. Saving `graphorrery/.env` restarts the dev server and the page
loads the graph it now names; the top bar shows the file being read.

| Key | What it does | Default |
|---|---|---|
| `GRAPHORRERY_GRAPH` | graphify's graph.json to show (e.g. `graphorrery_worked/graph_5k.json`) | your repo root's `graphify-out/graph.json` |
| `GRAPHORRERY_NOTES_PRIVATE` | folder for your private notes | `graphorrery/private/notes/` (ignored by git) |
| `GRAPHORRERY_NOTES_SHARED` | folder for shared notes | `.graphorrery/notes/` at your repo's root |
| `LAUNCH_EDITOR` | your editor's command for Open in IDE (e.g. `code`) — skips the slow scan for a running editor | found by scanning |

Neither notes folder is created until the first note is saved (or moved) into it.

## What it does

### Graph (◈)

Your codebase as a 3D (or 2D) force layout: one node per function, class or file, coloured by graphify community and
sized by its links. Drag a node and its neighbourhood follows; click to pick, double right-click to recenter. Large
graphs open folded — see *Large graphs*.

![The graph: orbit, pick a god node, drag it and its neighbourhood follows](docs/media/graph.gif)

### Code (`</>`)

The picked node's file at its line. Edit and Save it (Save refuses if the file changed on disk meanwhile), or Open in
IDE to jump there in your editor.

![Code: click a node, its file opens at its line; Edit, Save](docs/media/code.gif)

### Inspector (◎)

The picked node's properties (the fields a Cypher query reads, with this node's values) and its links, in and out,
grouped by relation with graphify's confidence; click one to go there. Focus keeps the node's neighbourhood lit and
fades the rest (Depth 0: the picked nodes alone).

![Inspector: a node's links by relation; Focus and Depth; follow a link](docs/media/inspector.gif)

### Search (🔍)

- **graphify** — ask a question as you would `graphify query` and get the same answer (`npm run parity` checks it),
  lit up in the graph.
- **Cypher** — query the whole graph (`CodeNode`, `LINK`; Schema lists their properties) with autocomplete and
  examples, or run Louvain, PageRank, connected components or k-core. Click a result row to pick its nodes — or its
  communities — in the graph. With two nodes picked, **Shortest paths** lights every route of the shortest length
  between them and lists each one step by step. Not fluent in Cypher? Ask in plain words: a **Cypher** note is a
  question your agent answers with the query ([`AGENT_NOTES.md`](./AGENT_NOTES.md)), and **Run in Cypher** on the note
  runs it. (If you write Cypher, Settings → Search → **Cypher shortcuts** makes a click on a pattern, property or value
  in the Schema — or Insert picked — write it into the query.)

![Search: a graphify question shown in the graph; a Cypher example, a row picked](docs/media/search.gif)

### Notes

Notes on a node or a group, for you, your team and your coding agent — note, TODO, refactor, question, risk, Cypher — marked
by a diamond on the node. Each is a markdown file (see *Notes on disk*); an agent's notes arrive as suggestions to
accept or dismiss. [`AGENT_NOTES.md`](./AGENT_NOTES.md) is the convention to give your agent.

![Notes: a TODO on a community, saved; Focus noted nodes](docs/media/notes.gif)

### Around the graph

- **Nodes rail** — graphify's god nodes and the communities: pick, filter, sort, and fold a whole community in one
  click — or Fold all / Unfold all of the listed ones.
- **Settings** — layout, nodes, edges, selection, camera, large graphs, performance and search, saved in
  `graphorrery/settings/view.json`; Defaults restores them.
- **Workspace** — drag a view by its ⠿ grip onto any side of another, resize any border, hide views or rails; kept in
  this browser.

## Large graphs

A graph with more nodes than *Fold above* (Settings → Large graphs, default 5,000) opens **folded**: single-link nodes
fold into their neighbour, then whole communities into one member, until that many are shown. Nothing is lost — a
node holding others carries a tree icon, and their links are drawn from it.

- **Fold** — the struck-through tree icon under a hovered node takes in its community one ring per click; the fold
  button beside a community in the Nodes rail folds all of it.
- **Unfold** — double-click a node for its next ring, or click its tree icon for everything; picking, searching for or
  noting a node unfolds it too.
- Folding stays within a community, picked and noted nodes never fold, and ↺ refresh graph folds afresh.

The layout runs in a background worker and stops *Settle within* seconds after it was last set moving (the countdown
is beside the frame rate); dragging moves only the nodes within *Drag reach* links. Settings → Performance caps the
frame rate, resolution, graph size and Cypher queries, and pauses the layout if frames get too slow.

Measured on synthetic graphs: a ~23,000-node graph folds to 5,000 nodes in about 60 ms and rotates at full frame rate
once settled; ~47,000 nodes stays usable.

## Notes on disk

Each note is one markdown file with a YAML header, so notes from several people or agents merge without conflicts,
and anyone (or any agent) can read and edit them without GraphOrrery:

```markdown
---
id: n-20261115-7f3a
kind: refactor            # note | todo | refactor | question | risk | core | cypher
status: open              # open | in_progress | resolved
author: kyle
created: 2026-11-15
made_at_commit: 7102bbd   # graph.json's built_at_commit when written
anchor:
  label: community 4 — Graph Build
  nodes:                  # graphify node ids (one = a node note, several = a group note)
    - { id: ui_src_ds_graph_build_ts_assemblestructuregraph, label: assembleStructureGraph(), file: ui/src/ds/graph/build.ts }
files:                    # the anchored files' SHA-256 when written ("changed since")
  ui/src/ds/graph/build.ts: 9c2e…
resolved_by: null         # the commit that addressed it
---
Split the parsing out of this cluster; build.ts does three jobs.
```

- **Private** notes live in `graphorrery/private/notes/` (ignored by git). **Shared** notes live in
  `.graphorrery/notes/` at the repo root — commit them and your team and agents see them. A note's Share / Make private
  button moves its file. Other folders: see Configuration.
- After graphify rebuilds, a note finds its nodes by id, else by a node with the same unique name ("moved"), else marks
  them lost (Re-anchor to selection fixes it). A group note keeps its own member list, never a community number —
  community numbers change between rebuilds. "Changed since" means an anchored file's content changed after the note.
- A file in either folder that is not a valid note is listed with its error.

## Checks (for working on GraphOrrery itself — not needed to use it)

Run in `ui/`:

- `npm run typecheck`, `npm run build`
- `npm run parity -- <python>` — after changing the search, or when a new graphify version comes out: runs graphify's
  own query (with the Python that has graphify installed) and this port on the questions in
  `ui/scripts/query-parity.json` against your graph.json, and reports whether every answer is identical.
- `npm run test-graphs -- <graph.json> N...` — large graphs to test with: the given graph copied N times and lightly
  cross-linked, written to `graphorrery/test-graphs/x<N>/graph.json` (ignored by git); e.g.
  `npm run test-graphs -- ../graphorrery_worked/graph.json 20 50` for ~13,000 and ~33,000 nodes. Point
  `GRAPHORRERY_GRAPH` in `graphorrery/.env` at one to load it (`graphorrery_worked/graph_5k.json` is the same thing at
  8 copies, shipped).
- `npm run notices` — regenerates `THIRD-PARTY-NOTICES.md` (in this folder) from the installed packages (after a
  dependency change).

## License

Copyright (C) 2026 Kyle Botsch. Licensed under the **GNU Affero General Public License v3.0** (AGPL-3.0) — see
[`LICENSE`](./LICENSE). You may use, study, modify, and share this software freely. If you run a modified
version as a network service or distribute it to others, you must make the **complete corresponding source**
available to those users under the same license. Commercial licensing (to use it outside the AGPL's terms) is
available by arrangement — contact the author.

Third-party components and the code adapted from graphify are listed with their licenses in
[`THIRD-PARTY-NOTICES.md`](./THIRD-PARTY-NOTICES.md).
