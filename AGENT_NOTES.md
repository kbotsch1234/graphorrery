# GraphOrrery notes — a convention for coding agents

GraphOrrery lets people (and agents) leave notes on a codebase's **graphify graph**: on one node (a function, class or
file) or on a group of nodes (a cluster, a community, a set of related functions). The notes are architectural —
"this cluster does three jobs", "why does everything depend on this one node", "these look unused" — the level above
line-by-line review. A person marks up the structure; an agent turns a note into line-level changes in a normal,
reviewed diff, and records which commit addressed it.

This file is the convention. Nothing enforces it: whether your agent reads these notes, and when, is your own setup
(an instruction in your agent's project file, a hook, a habit). To have an agent follow it, point the agent at this
file — for example add to `AGENTS.md` / `CLAUDE.md`:

```
Before changing code, read the open notes in .graphorrery/notes/ (and graphorrery/private/notes/ if present) that
anchor the nodes you are about to change, and follow graphorrery/AGENT_NOTES.md.
```

## Where notes live

| Folder | Who sees it |
|---|---|
| `.graphorrery/notes/` at the repo root | everyone — it is tracked by git (shared notes) |
| `graphorrery/private/notes/` (beside the app, `graphorrery/ui/`) | one person — ignored by git (private notes) |

(The folders can be moved with `GRAPHORRERY_NOTES_SHARED` / `GRAPHORRERY_NOTES_PRIVATE`; see the README.)

## One file per note

Each note is one markdown file, `<id>.md`, with a YAML header. One file per note means notes from several people and
agents merge in git without conflicts. GraphOrrery shows a file the moment it appears; a file it cannot read is listed
with the reason.

```markdown
---
id: n-20261116-a7c2           # lowercase letters, digits, dashes; the file is <id>.md
kind: refactor                # note | todo | refactor | question | risk | core
status: open                  # open | in_progress | resolved
author: claude                # who wrote it — a person's name, or the agent's
created: 2026-11-16
made_at_commit: 5a3948b       # graph.json's built_at_commit when written (or the current HEAD)
anchor:
  label: notes store + editor # how the nodes were chosen, for people
  nodes:                      # graphify node ids (one = a node note, several = a group note)
    - { id: tools_graphorrery_devserver_notesstore_notesstore, label: notesStore(), file: tools/graphorrery/ui/devServer/notesStore.ts }
files: {}                     # optional: { "<path>": sha256 of the file when written } — enables "changed since"
resolved_by: null             # the commit that addressed it
suggested: true               # an agent's note: waits for a person to accept or dismiss it
---
The notes store parses, renders, watches and serves in one file; split the HTTP handlers from the file format.
```

Node ids are graphify's: take them from `graphify-out/graph.json` (or graphify's MCP tools — `get_node`,
`query_graph`). Give `label` and `file` too: if graphify renames a node, GraphOrrery re-attaches the note by its label.

## Working with notes

**Before you change code**, read the open notes that anchor the nodes you are about to touch. They may say what to do,
what to avoid, or what someone wants to know.

**When you address a note**, in the same change:
- set `status: resolved` and `resolved_by: <the commit>` (or `in_progress` while the work spans several commits);
- reply under the note's text, quoted and dated, e.g. `> claude (2026-11-16): split into parse.ts / serve.ts — 9c2e1f0`.

**When you notice something structural** — a cycle, a node everything depends on, a cluster doing too much, code that
looks unused — write a note instead of acting on it:
- set `suggested: true` and your agent name as `author`; the person accepts or dismisses it in GraphOrrery;
- prefer a group note on the nodes involved over a note per node;
- write it to the private folder unless the person asked for shared notes.

**Do not**
- edit or delete a note someone else wrote, except to set its status / resolution and add a reply;
- change a note's `id`;
- write into the code what belongs in a note (speculation, questions, "this looks wrong") — notes are the place for
  it; code comments state what the code does.

## Kinds

| Kind | For |
|---|---|
| note | an observation |
| todo | work to do here |
| refactor | restructure this |
| question | something you do not understand, or want answered |
| risk | fragile, a smell, a security concern |
| core | load-bearing; change with care (GraphOrrery suggests these from graphify's god nodes) |
