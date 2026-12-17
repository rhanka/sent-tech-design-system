import { assert, expect, it } from "vitest";
import { candidates, crosses, overlaps, route, separate, type SymbolBox } from "../src/presentation/ontology-graph/geometry.js";

const circle = (id: string, x = 0, y = 0, fixed = false): SymbolBox =>
  ({ id, x, y, fixed, radius: 52, w: 104, h: 104 });

it("separates coincident centres in stable order, retains isolates and reports fixed conflicts", () => {
  const input = Array.from({length: 40}, (_,i) => circle(String(i)));
  const isolate = circle("far", 3000);
  const {boxes} = separate([...input,isolate]);
  expect(separate([isolate,...input.reverse()]).boxes).toEqual(boxes);
  expect(boxes).toHaveLength(41);
  expect(boxes).toContainEqual(isolate);
  for (const a of boxes) expect(boxes.some(b => b !== a && overlaps(a,b))).toBe(false);
  const pinned = [circle("a",0,0,true),circle("b",0,0,true)];
  const result = separate([...pinned,circle("c")]);
  expect(result.conflicts).toEqual(["a|b"]);
  expect(result.boxes.slice(0,2)).toEqual(pinned);
  const free = result.boxes.find(box => box.id === "c");
  assert.isDefined(free);
  for (const fixed of pinned) expect(overlaps(fixed, free)).toBe(false);
});

it("clips at the boundary, orients 12 × 10 heads and audits the entire shaft", () => {
  const a = circle("a"), b = circle("b",400);
  const direct = route(a,b,[a,b],true);
  assert.isDefined(direct);
  expect(direct.points).toEqual([{x:53,y:0},{x:347,y:0}]);
  expect(direct.head).toEqual([{x:335,y:5},{x:347,y:0},{x:335,y:-5}]);
  expect([...candidates(direct.points)]).toHaveLength(25);
  const rect = {...b, radius:0,w:112,h:36};
  expect(route(a,rect,[a,rect],true)?.head[1]).toEqual({x:343,y:0});
  const o = circle("o",200);
  expect(crosses(direct.points,o)).toBe(true);
  const detour = route(a,b,[a,b,o],false);
  assert.isDefined(detour);
  expect(detour.head).toEqual([]);
  expect(crosses(detour.points,o)).toBe(false);
  expect(route(a,b,[a,b,{...o,w:50,h:400}],true)?.points).toHaveLength(4);
  expect(route(a,b,[a,b,{...o,w:900,h:900}],true)).toBeUndefined();
});
