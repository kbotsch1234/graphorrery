import { memo, useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import type { GraphorreryState } from "../hooks/useGraphorreryState";
import { childrenOf, foldedUnder } from "../model/contraction";

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

// the fold glyph (a tree struck through), as drawn under a node in the graph
const FoldGlyph = () => (
  <svg viewBox="0 0 64 64" width="14" height="14" aria-hidden="true" fill="currentColor" stroke="currentColor" strokeWidth="5" strokeLinecap="round">
    <path d="M32 16 L14 50 M32 16 L32 50 M32 16 L50 50" fill="none" />
    <circle cx="32" cy="14" r="7" /><circle cx="14" cy="50" r="7" /><circle cx="32" cy="50" r="7" /><circle cx="50" cy="50" r="7" />
    <path d="M6 58 L58 6" strokeWidth="7" />
  </svg>
);

type CommunitySort = "size-desc" | "size-asc" | "name";
const SORTS: { id: CommunitySort; label: string }[] = [
  { id: "size-desc", label: "Most nodes" }, { id: "size-asc", label: "Fewest nodes" }, { id: "name", label: "Name" },
];

interface RowProps { id: number; name: string; size: number; shown: number; color: number; lit: boolean; hovered: boolean;
  onPick: (id: number) => void; onFold: (id: number) => void }
// one community: its pick button (colour, name, shown / total) and its fold button
const CommunityRow = memo(function CommunityRow({ id, name, size, shown, color, lit, hovered, onPick, onFold }: RowProps) {
  const folded = shown < size;
  return (
    <li className="go-with-tool" data-folded={folded || undefined} data-lit={lit || undefined} data-hovered={hovered || undefined}>
      <button type="button" onClick={() => onPick(id)} title={`Pick the ${size} nodes of ${name}${folded ? ` (${shown} shown, the rest folded — picking shows them)` : ""}`}>
        <span className="go-swatch" style={{ background: hex(color) }} />
        <span className="go-cname">{name}</span>
        <span className="go-muted go-ccount"><span className="go-cshown">{shown}</span>/{size}</span>
      </button>
      <button type="button" className="go-icon" aria-label={`Fold ${name}`} onClick={() => onFold(id)}
        title={folded
          ? `${shown} of ${size} shown — fold the rest into one node (its picked member, else the member holding the most); noted nodes stay shown`
          : "Fold the whole community into one node (its picked member, else its most-linked one); noted nodes stay shown"}>
        <FoldGlyph />
      </button>
    </li>
  );
});

// CommunityPanel — the left rail (Nodes): graphify's god nodes (the most-connected real entities, the same list as
// GRAPH_REPORT.md), then its communities (filter by name; sort by node count or name), each with its colour and its
// shown / total members — the shown count in the folded colour while any member is folded. A community with a picked,
// filtered or search-result node is tinted in the selection colour; the hovered node's community is outlined in it.
// Clicking a god node picks it; clicking a community picks all of its nodes in the view; a community's fold button (on
// hover, and kept while any member is folded) folds the whole community into one node (its picked member, else the
// member holding the most), ring by ring — double-click that node to unfold a ring, or its tree icon for all. Fold all
// and Unfold all in the Communities header do that for every listed community (Unfold all waits while the graph is over
// the size ceiling).
export function CommunityPanel({ s }: { s: GraphorreryState }) {
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<CommunitySort>("size-desc");
  const { model, byId, selected, searchApi } = s;
  // the communities of every node selected by any means (picked, label filter, the shown search result), and of the
  // hovered one — each with the communities of the nodes folded under it
  const holders = s.contraction.holders;
  const children = useMemo(() => childrenOf(holders), [holders]);
  const communitiesOf = useMemo(() => (ids: Iterable<string>) => {
    const out = new Set<number>();
    const add = (id: string) => { const c = byId.get(id)?.community; if (c != null) out.add(c); };
    for (const id of ids) { add(id); if (children.has(id)) foldedUnder(holders, id, children).forEach(add); }
    return out;
  }, [byId, holders, children]);
  const lit = useMemo(() => communitiesOf([...selected, ...(searchApi.applied ? searchApi.result?.nodes ?? [] : [])]),
    [communitiesOf, selected, searchApi.applied, searchApi.result]);
  const hovered = useMemo(() => communitiesOf(s.hover ? [s.hover] : []), [communitiesOf, s.hover]);
  const communities = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = (model?.communities ?? []).filter((c) => !q || c.name.toLowerCase().includes(q));
    if (sort === "size-asc") return [...list].sort((a, b) => a.size - b.size);
    if (sort === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name));
    return [...list].sort((a, b) => b.size - a.size);
  }, [model, filter, sort]);
  // stable handlers, so a row re-renders only when its own state changes (a hover would otherwise re-render every row)
  const act = useRef({ pick: s.pickCommunity, fold: s.collapseCommunity });
  act.current = { pick: s.pickCommunity, fold: s.collapseCommunity };
  const onPick = useCallback((id: number) => act.current.pick(id), []);
  const onFold = useCallback((id: number) => act.current.fold(id), []);
  // the header's Fold all / Unfold all act on the listed communities (all of them unless filtered)
  const canFold = communities.some((c) => (s.communityShown.get(c.id) ?? 0) > 1);
  const anyFolded = communities.some((c) => (s.communityShown.get(c.id) ?? 0) < c.size);
  if (!model) return null;
  return (
    <div className="go-rail-content" style={{ "--go-sel": hex(s.highlight) } as CSSProperties}>
      <section className="go-section">
        <h2 title="The most-connected real entities (file hubs, stubs and concept nodes skipped) — graphify's GRAPH_REPORT list">God nodes</h2>
        <ul>
          {s.gods.map((g) => {
            const n = s.byId.get(g.id), c = n?.community;
            return (
              <li key={g.id}>
                <button type="button" onClick={() => s.goTo(g.id, "gods")} title={`${n?.sourceFile ?? ""}${n?.line != null ? `:${n.line}` : ""}`}>
                  <span className="go-swatch" style={{ background: hex(c == null ? 0 : s.colors.get(c) ?? 0) }} />
                  <span className="go-cname">{g.label}</span>
                  <span className="go-muted">{g.degree}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="go-section">
        <div className="go-section-head">
          <h2>Communities</h2>
          <button type="button" disabled={!canFold} onClick={() => s.collapseCommunities(communities.map((c) => c.id))}
            title={`Fold ${filter ? "each listed" : "every"} community into one node (its picked member, else its most-linked one); noted nodes stay shown`}>
            Fold all</button>
          <button type="button" disabled={!anyFolded || s.overCeiling} onClick={() => s.unfoldCommunities(communities.map((c) => c.id))}
            title={s.overCeiling ? "The graph is over the size ceiling (Settings → Performance): draw it all from the banner first"
              : `Show every member of ${filter ? "each listed" : "every"} community`}>
            Unfold all</button>
        </div>
        <div className="go-rail-filter">
          <input type="search" placeholder="Filter communities…" aria-label="filter communities by name" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <select aria-label="sort communities" value={sort} onChange={(e) => setSort(e.target.value as CommunitySort)}>
            {SORTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </div>
        {filter && <p className="go-muted go-rail-note">{communities.length} of {model.communities.length}</p>}
        <ul>
          {communities.map((c) => (
            <CommunityRow key={c.id} id={c.id} name={c.name} size={c.size} shown={s.communityShown.get(c.id) ?? 0}
              color={s.colors.get(c.id) ?? 0} lit={lit.has(c.id)} hovered={hovered.has(c.id)} onPick={onPick} onFold={onFold} />
          ))}
        </ul>
      </section>
    </div>
  );
}
