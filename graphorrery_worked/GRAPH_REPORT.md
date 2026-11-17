# Graph Report - .  (2026-11-16)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 676 nodes · 1231 edges · 26 communities (24 shown, 2 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 22 edges (avg confidence: 0.72)
- Token cost: 1,162 input · 237 output

## Community Hubs (Navigation)
- UI Components
- Force Layout Engine
- Cypher Query Engine
- Graph Search
- Flight Animation
- Graph Settings
- Algorithm Execution
- Dependencies
- Note Management
- Community View
- Graph State
- Force Simulation
- Build Tools
- TypeScript Config
- Node Overlays
- Inventory Module
- Bundle Splitting
- License Tracking
- Code Editor
- Test Graphs
- Code Viewer
- Worker Handler
- Spatial Data Structures
- Query Parity Test

## God Nodes (most connected - your core abstractions)
1. `ForceEngine` - 31 edges
2. `useGraphorreryState()` - 22 edges
3. `ForceGraphView()` - 20 edges
4. `compilerOptions` - 17 edges
5. `useContraction()` - 16 edges
6. `GraphorreryState` - 13 edges
7. `runQuery()` - 13 edges
8. `Simulation` - 12 edges
9. `useNotes()` - 12 edges
10. `get()` - 12 edges

## Surprising Connections (you probably didn't know these)
- `useGraphorreryState()` --indirect_call--> `getTheme()`  [INFERRED]
  ui/src/hooks/useGraphorreryState.ts → ui/src/engine/theme.ts
- `useGraphorreryState()` --indirect_call--> `subscribeTheme()`  [INFERRED]
  ui/src/hooks/useGraphorreryState.ts → ui/src/engine/theme.ts
- `App()` --calls--> `useGraphorreryState()`  [EXTRACTED]
  ui/src/App.tsx → ui/src/hooks/useGraphorreryState.ts
- `CommunityPanel()` --indirect_call--> `q()`  [INFERRED]
  ui/src/components/CommunityPanel.tsx → ui/src/cypher/cypherClient.ts
- `sectionSwatch()` --calls--> `hslToHex()`  [EXTRACTED]
  ui/src/components/ControlsPanel.tsx → ui/src/model/palette.ts

## Import Cycles
- None detected.

## Communities (26 total, 2 thin omitted)

### Community 0 - "UI Components"
Cohesion: 0.06
Nodes (53): App(), NodeReadout(), TopBar(), VIEW_TOGGLES, applyTheme(), colorListeners, getTheme(), initTheme() (+45 more)

### Community 1 - "Force Layout Engine"
Cohesion: 0.07
Nodes (18): createD3ForceEngine(), Link, Node, Msg, scope, BodyNode, Cell, forceManyBody() (+10 more)

### Community 2 - "Cypher Query Engine"
Cohesion: 0.06
Nodes (24): ALGORITHMS, BUFFER_POOL_BYTES, csv(), cypherEngine(), DDL, LIMITS, lineOf(), Loaded (+16 more)

### Community 3 - "Graph Search"
Cohesion: 0.10
Nodes (45): CypherPanel, GraphifySearch(), hex(), SearchPanel(), addEdge(), Attrs, bfs(), buildQueryGraph() (+37 more)

### Community 4 - "Flight Animation"
Cohesion: 0.08
Nodes (41): CameraPose, centreOf(), Controls, easeInOut(), easeTowards(), fitLayout(), Flight, FlightStyle (+33 more)

### Community 5 - "Graph Settings"
Cohesion: 0.08
Nodes (33): ControlsPanel(), hex(), sectionSwatch(), useOpenCards(), ViewSlider(), NumberField(), NumberFieldProps, stepDecimals() (+25 more)

### Community 6 - "Algorithm Execution"
Cohesion: 0.10
Nodes (32): AlgoResult, AlgorithmName, ALGORITHMS, CypherLimits, loadVocabulary(), nodeIdsIn(), post(), QueryResult (+24 more)

### Community 7 - "Dependencies"
Cohesion: 0.05
Nodes (37): @codemirror/autocomplete, @codemirror/commands, @codemirror/language, @codemirror/language-data, @codemirror/legacy-modes, @codemirror/state, @codemirror/view, d3-binarytree (+29 more)

### Community 8 - "Note Management"
Cohesion: 0.13
Nodes (32): GraphModel, NoteEditor(), anchorFiles(), AnchorNode, AnchorState, KIND_LABEL, labelIndex(), newNote() (+24 more)

### Community 9 - "Community View"
Cohesion: 0.16
Nodes (31): CommunityPanel(), CommunityRow, CommunitySort, hex(), RowProps, SORTS, q(), ContractionApi (+23 more)

### Community 10 - "Graph State"
Cohesion: 0.13
Nodes (27): hex(), Inspector(), RawGraph, useGraphorreryState(), linksBetweenShown(), linksHeld(), BUILTIN_NOISE_LABELS, GodNode (+19 more)

### Community 11 - "Force Simulation"
Cohesion: 0.07
Nodes (10): CenterForce, CollideForce, d3-force-3d, Force, LinkForce, ManyBodyForce, PositionForce, SimLink (+2 more)

### Community 12 - "Build Tools"
Cohesion: 0.06
Nodes (30): esbuild, @types/node, @types/react, @types/react-dom, @types/three, typescript, description, devDependencies (+22 more)

### Community 13 - "TypeScript Config"
Cohesion: 0.07
Nodes (26): devServer, DOM, DOM.Iterable, ES2022, node, src, vite/client, vite.config.ts (+18 more)

### Community 14 - "Node Overlays"
Cohesion: 0.10
Nodes (16): _c, DIAMOND, drawGlyph(), dropMesh(), glyph(), GLYPHS, KINDS, _m (+8 more)

### Community 15 - "Inventory Module"
Cohesion: 0.24
Nodes (13): Item, item_value(), needs_restock(), use_me_to_test_editing — a small made-up module to try GraphOrrery's code panel, One thing on a shelf: its name, how many there are, and the price of one., What all of one item is worth., What everything in the pantry is worth., Whether an item is running low. (+5 more)

### Community 16 - "Bundle Splitting"
Cohesion: 0.18
Nodes (9): bundle, cases, g, here, outPath, qPath, theirs, tool (+1 more)

### Community 17 - "License Tracking"
Cohesion: 0.22
Nodes (6): lock, missing, pkgs, project, rows, tool

### Community 18 - "Code Editor"
Cohesion: 0.31
Nodes (7): CodePanel(), CodeView, call(), SourceFile, SourceState, useSourceFile(), CodeNode

### Community 19 - "Test Graphs"
Cohesion: 0.29
Nodes (5): g, ids, links, outRoot, [source, ...scales]

### Community 20 - "Code Viewer"
Cohesion: 0.33
Nodes (4): CodeViewProps, highlight, markField, setMark

### Community 22 - "Spatial Data Structures"
Cohesion: 0.50
Nodes (3): d3-binarytree, d3-octree, d3-quadtree

## Knowledge Gaps
- **185 isolated node(s):** `Loaded`, `DDL`, `MAX_THREADS`, `BUFFER_POOL_BYTES`, `LIMITS` (+180 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `useFrameRate()` connect `UI Components` to `Force Simulation`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
- **Why does `ForceEngine` connect `Force Layout Engine` to `Flight Animation`, `Algorithm Execution`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useGraphorreryState()` (e.g. with `.ids()` and `getTheme()`) actually correct?**
  _`useGraphorreryState()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Loaded`, `DDL`, `MAX_THREADS` to the rest of the system?**
  _185 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `UI Components` be split into smaller, more focused modules?**
  _Cohesion score 0.058385093167701865 - nodes in this community are weakly interconnected._
- **Should `Force Layout Engine` be split into smaller, more focused modules?**
  _Cohesion score 0.06693877551020408 - nodes in this community are weakly interconnected._
- **Should `Cypher Query Engine` be split into smaller, more focused modules?**
  _Cohesion score 0.055272108843537414 - nodes in this community are weakly interconnected._