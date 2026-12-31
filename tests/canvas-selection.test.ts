import { expect, it } from "vitest";
import { digestLinkPath, turnsInBox } from "../src/renderer/src/canvas-selection";
import { COL_GAP, NODE_WIDTH, type TurnNode } from "../src/shared/canvas-graph";

it("source links leave from the card edge into the column gap and reach the summary", () => {
  const node = (x: number, y: number): TurnNode => ({ x, y, height: 100 }) as TurnNode;
  const source = node(100, 200);
  const adjacent = node(100 + NODE_WIDTH + COL_GAP, 420);
  const direct = digestLinkPath(source, adjacent);
  expect(direct.startsWith(`M ${100 + NODE_WIDTH} 250`)).toBe(true);
  expect(direct.endsWith(`${adjacent.x - 3} 470`)).toBe(true);
  const later = node(100 + 3 * (NODE_WIDTH + COL_GAP), 600);
  const detour = digestLinkPath(source, later);
  expect(detour).toContain(`V ${later.y - 22} H ${later.x - COL_GAP / 2}`);
  expect(detour.endsWith(`H ${later.x - 3}`)).toBe(true);
});

it("marquee uses world positions, sorts by row, ignores stubs and works in reverse", () => {
  const nodes = [
    { id: "b", kind: "turn", x: 400, y: 300, height: 120 },
    { id: "stub", kind: "stub", x: 400, y: 100, height: 50 },
    { id: "parent", kind: "turn", x: 10, y: 100, height: 120 },
    { id: "a", kind: "turn", x: 400, y: 170, height: 100 },
  ] as const;
  const camera = { tx: -45, ty: 10, scale: 0.5 };
  const start = { x: 200, y: 200 };
  const end = { x: 155, y: 40 };
  expect(turnsInBox(nodes, camera, start, end).map((n) => n.id)).toEqual(["a", "b"]);
  expect(turnsInBox(nodes, camera, end, start).map((n) => n.id)).toEqual(["a", "b"]);
  expect(turnsInBox(nodes, camera, end, { x: 200, y: 84 })).toEqual([]);
});
