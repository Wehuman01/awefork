import { COL_GAP, NODE_WIDTH, ROW_GAP, type TurnNode } from "../../shared/canvas-graph";
import type { CanvasTabView } from "./state";

export interface SelectionPoint {
  x: number;
  y: number;
}

/** Route links through column gaps and the clear band above the summary's row. */
export function digestLinkPath(from: TurnNode, to: TurnNode): string {
  const x = from.x + NODE_WIDTH;
  const y = from.y + from.height / 2;
  const join = to.x - COL_GAP / 2;
  const end = to.y + to.height / 2;
  if (x + COL_GAP / 2 === join) {
    return `M ${x} ${y} C ${join + 12} ${y} ${join - 12} ${end} ${to.x - 3} ${end}`;
  }
  return `M ${x} ${y} h ${COL_GAP / 2} V ${to.y - ROW_GAP / 2} H ${join} V ${end} H ${to.x - 3}`;
}

/** Convert the viewport rectangle once. Virtualized cards share the same world coordinates. */
export function turnsInBox<T extends Pick<TurnNode, "kind" | "x" | "y" | "height">>(
  nodes: readonly T[],
  { scale, tx, ty }: CanvasTabView,
  start: SelectionPoint,
  end: SelectionPoint,
): T[] {
  const left = (Math.min(start.x, end.x) - tx) / scale;
  const right = (Math.max(start.x, end.x) - tx) / scale;
  const top = (Math.min(start.y, end.y) - ty) / scale;
  const bottom = (Math.max(start.y, end.y) - ty) / scale;
  return nodes
    .filter(
      (node) =>
        node.kind === "turn" &&
        node.x < right &&
        node.x + NODE_WIDTH > left &&
        node.y < bottom &&
        node.y + node.height > top,
    )
    .sort((a, b) => a.y - b.y || a.x - b.x);
}
