import type { GraphorreryState } from "../hooks/useGraphorreryState";

// NodeReadout — the hovered node: its label, file and line, kind, number of links, community, and how many nodes are
// folded into it (the picked node is in the inspector below the view).
export function NodeReadout({ s }: { s: GraphorreryState }) {
  const n = s.hover ? s.byId.get(s.hover) : undefined;
  if (!n) return null;
  const folded = s.contraction.foldedCount(n.id);
  return (
    <div className="go-readout">
      <div className="go-readout-title">{n.label}</div>
      <div className="go-muted">{n.sourceFile ?? "(no file)"}{n.line != null ? `:${n.line}` : ""} · {n.fileType} · {s.degree.get(n.id) ?? 0} links</div>
      {n.communityName && <div className="go-muted">community: {n.communityName}</div>}
      {folded > 0 && <div className="go-muted">{folded} folded node{folded === 1 ? "" : "s"} — double-click for the next level, the tree icon for all</div>}
    </div>
  );
}
