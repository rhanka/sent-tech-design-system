import { createHash } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { computeLayout } from "@sentropic/graph/processing";
import { makeForceRequest } from "@sentropic/diagram-canvas/diagram-render";
import { layout, load, readingRoom, solve } from "./fixture.server";

vi.mock("@sentropic/graph/processing", { spy: true });
const spy = vi.mocked(computeLayout);
beforeEach(() => { spy.mockClear(); });

it("projects six named classes, two distinct string uses and all twelve axioms", () => {
  const { model, positions } = layout();
  expect(model.counts).toEqual({ classes: 6, object: 2, data: 2, axioms: 12 });
  expect(model.claims).toHaveLength(8);
  expect(model.symbols.find(s => s.members.length === 2)?.members.map(m => m.id)).toEqual(["Book","Volume"]);
  const ends = model.symbols.filter(s => s.use);
  expect(new Set(ends.map(s => s.use)).size).toBe(2);
  expect(ends[0].members[0].key).toBe(ends[1].members[0].key);
  const { nodes, springs } = makeForceRequest(model);
  expect(nodes).toHaveLength(7);
  expect(springs).toHaveLength(7);
  expect(spy).toHaveBeenCalledExactlyOnceWith(nodes, springs, {
    width: 960, height: 960, iterations: 300, theta: 0.9, repulsion: 1, linkDistance: 1
  });
  const rows = positions.map(p => [p.id, p.x * 64, p.y * 64]);
  expect(createHash("sha256").update(JSON.stringify(rows)).digest("hex"))
    .toBe("54050183fdad2539a512b7607dc04457d016fba848a4ac6623768179802b9602");
  vi.stubEnv("ENGRAM_FAST_LAYOUT", "1");
  try {
    expect(layout({ ...readingRoom, assertions: [...readingRoom.assertions].reverse() }).positions).toEqual(positions);
  } finally { vi.unstubAllEnvs(); }
});

it.each([[300,300],[301,120]])("forwards all six options at %i nodes", (count, iterations) => {
  const nodes = Array.from({length: count}, (_,i) => ({ id: "n" + (1000 + i) }));
  const springs = nodes.slice(1).map(({id}, i) => ({ source: nodes[i].id, target: id }));
  spy.mockReturnValueOnce(nodes.map(n => ({ ...n, x: 0, y: 0 })));
  solve({ nodes, springs });
  expect(spy).toHaveBeenCalledExactlyOnceWith(nodes, springs, {
    width: 5760, height: 5760, iterations, theta: 0.9, repulsion: 1, linkDistance: 1
  });
});

it("rejects invalid references, duplicate owners and noncanonical requests before layout", () => {
  const bad = structuredClone(readingRoom);
  bad.assertions[0].to = "remote";
  expect(() => layout(bad)).toThrow("OG_ENDPOINT");
  bad.assertions[0].to = "Person";
  bad.predicates[0].kind = "data";
  expect(() => layout(bad)).toThrow("OG_ENDPOINT");
  bad.terms.push(bad.terms[0]);
  expect(() => layout(bad)).toThrow("OG_DUPLICATE");
  const nodes = [{id:"a"},{id:"b"},{id:"c"}];
  for (const invalid of [{fx: 1}, {fixed: true}, {fx: NaN, fy: 2}, {fx: 1, fy: 1}]) {
    expect(() => solve({ nodes: [{id:"a", ...invalid}], springs: [] })).toThrow("OG_NODE");
  }
  expect(() => solve({nodes: [...nodes].reverse(), springs: []})).toThrow("OG_NODE");
  for (const ends of [["ab","ad"],["bc","ab"],["ab","ab"]]) {
    expect(() => solve({nodes, springs: ends.map(([source,target]) => ({source,target}))})).toThrow("OG_ENDPOINT");
  }
  expect(spy).not.toHaveBeenCalled();
});

it("rejects non-bijective and nonfinite frames", () => {
  const a = {id:"a", x:0, y:0}, b = {...a, id:"b"};
  for (const frame of [[a], [a,a], [a,b,b], [a,{...b,id:"c"}], [a,{...b,y:Infinity}]]) {
    spy.mockReturnValueOnce(frame);
    expect(() => solve({ nodes: [{id:"a"}, {id:"b"}], springs: [] })).toThrow("OG_FRAME");
  }
});

it("prepares both languages in one solve with every label, incident row and action intact", () => {
  const { scenes } = load();
  expect(spy).toHaveBeenCalledTimes(1);
  for (const scene of Object.values(scenes)) {
    expect(scene.edges).toHaveLength(7);
    expect(scene.symbols).toHaveLength(7);
    expect(scene.symbols.filter(s => s.radius)).toHaveLength(5);
    expect(scene.edges.filter(e => e.kind === "subclass").map(e => e.target))
      .toEqual([scenes.en.items[0].hit,scenes.en.items[0].hit]);
    expect(scene.edges.filter(e => !e.label || e.leader.length || e.points.length !== 2)).toEqual([]);
    expect(scene.items.find(i => i.id === scene.initial)?.card.rows).toHaveLength(4);
    for (const item of scene.items) {
      expect(item.card.hiddenRowCount).toBe(0);
      expect(JSON.stringify(item.card)).not.toContain("…");
      for (const action of item.actions) expect(scene.items.some(i => i.id === action.target)).toBe(true);
    }
  }
});
