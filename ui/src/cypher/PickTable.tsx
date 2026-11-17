import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

// PickTable — the Cypher tab's one result table (a query's rows and an algorithm's groups or ranking). A row that holds
// graph nodes picks them: a click picks that row (a second click on it clears), Ctrl/⌘-click adds or removes a row,
// Shift-click picks the range from the last clicked row; what is picked in the graph is the union of the chosen rows'
// nodes. A row with no node in it is shown but cannot be picked. The caller gives each result its own `key`, so a new
// result starts with no rows chosen; and when the graph's pick changes from anywhere else (another table, a click in the
// graph), the chosen rows are let go, so a highlighted row always means its nodes are picked.

interface PickTableProps {
  columns: string[];
  rows: ReactNode[][];                                // the cells, one array per row
  rowNodes: readonly (readonly string[])[];           // the graph node ids each row holds
  pickLabel: (rows: number[]) => string;              // the pick's label (a note made now is anchored under it)
  onPick: (ids: string[], label: string) => void;     // [] = clear the pick
  picked: ReadonlySet<string>;                        // the graph's current pick
  numeric?: number[];                                 // columns to right-align
}

export function PickTable({ columns, rows, rowNodes, pickLabel, onPick, picked: current, numeric = [] }: PickTableProps) {
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const anchor = useRef<number | null>(null);
  const mine = useRef<ReadonlySet<string> | null>(null);   // the pick this table last made
  useEffect(() => {
    const m = mine.current;
    if (m && (m.size !== current.size || [...m].some((id) => !current.has(id)))) { setChosen(new Set()); anchor.current = null; mine.current = null; }
  }, [current]);

  const apply = (next: Set<number>) => {
    setChosen(next);
    const order = [...next].sort((a, b) => a - b);
    const ids = [...new Set(order.flatMap((i) => rowNodes[i]))];
    mine.current = order.length ? new Set(ids) : null;
    onPick(ids, order.length ? pickLabel(order) : "");
  };
  const click = (i: number, e: MouseEvent) => {
    if (!rowNodes[i]?.length) return;
    if (e.shiftKey && anchor.current != null) {
      const [lo, hi] = anchor.current < i ? [anchor.current, i] : [i, anchor.current];
      const next = new Set<number>();
      for (let k = lo; k <= hi; k++) if (rowNodes[k]?.length) next.add(k);
      apply(next); return;
    }
    anchor.current = i;
    if (e.ctrlKey || e.metaKey) { const next = new Set(chosen); if (next.has(i)) next.delete(i); else next.add(i); apply(next); return; }
    apply(chosen.size === 1 && chosen.has(i) ? new Set() : new Set([i]));
  };
  const pickedCount = new Set([...chosen].flatMap((i) => rowNodes[i])).size;

  return (
    <>
      <div className="go-table-wrap">
        <table className="go-table">
          <thead><tr>{columns.map((c, j) => <th key={c} data-num={numeric.includes(j) || undefined}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((cells, i) => (
            <tr key={i} data-pickable={rowNodes[i]?.length ? true : undefined} aria-selected={chosen.has(i)} onClick={(e) => click(i, e)}
              title={rowNodes[i]?.length ? `${rowNodes[i].length} node${rowNodes[i].length === 1 ? "" : "s"} — click to pick, Ctrl to add, Shift for a range` : "No graph node in this row"}>
              {cells.map((c, j) => <td key={j} data-num={numeric.includes(j) || undefined}>{c}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      {chosen.size > 0 && (
        <div className="go-row">
          <span className="go-muted">{chosen.size} row{chosen.size === 1 ? "" : "s"} · {pickedCount} node{pickedCount === 1 ? "" : "s"} picked</span>
          <button type="button" onClick={() => apply(new Set())}>Clear</button>
        </div>
      )}
    </>
  );
}
