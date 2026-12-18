import { describe, expect, it } from "vitest";
import { views, stream } from "../examples/archimate/loan.mjs";
import { drawDossierDiagram, dossierDiagramLayout } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/focus-diagrams/diagram-svg.js";

const expected = new Map([[22, [13, 10]], [23, [16, 13]], [38, [22, 0]], [39, [17, 12]], [40, [15, 13]], [58, [5, 3]]]);

describe.each(views)("equipment loan $id", (view) => {
  const { id, scene, title, number } = view;
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  it.each([1440, 390])("preserves expanded identities, geometry and relations at %i", targetWidth => {
    const draw = drawDossierDiagram(id, title, { ...layout, targetWidth }, []);
    expect(draw.diagnostics).toEqual([]);
    const { nodes, edges } = draw.scene;
    expect([nodes.length, edges.length]).toEqual(expected.get(number));
    const ids = Object.values(layout.document.relations).filter(r => r.type !== "groupingContainment").map(r => r.id.slice(9));
    expect([...draw.svg.matchAll(/data-scene-edge="occurrence:r\.([^"]+)"/g)].map(m => m[1]).sort()).toEqual(ids.sort());
    expect(draw.svg).not.toContain("…");
    const rect = (name: string) => nodes.find(n => n.entity === "entity:" + name)!.rect;
    if (number === 38) {
      const x = (name: string) => rect(name).x + rect(name).width / 2;
      const columns = [["request", "find", "search"], ["reserve", "date", "certainty", "stock"],
        ["collect", "wait", "ready", "counter"], ["use", "safe", "help"], ["back", "proof", "check"]];
      for (const column of columns) expect(new Set(column.map(x)).size).toBe(1);
      const xs = columns.map(([key]) => x(key!));
      expect(new Set(xs).size).toBe(5);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
    }
    if (number === 22 || number === 23) {
      expect(draw.svg.match(/data-archimate-shape="chevron"/g)).toHaveLength(3);
      const path = (key: string) => edges.find(e => e.occurrence === "occurrence:r." + key)!.points;
      const shaft = path("reserve.collect");
      const end = path("benefit").at(-1)!;
      expect(end.y).toBe(shaft[0]!.y);
      expect(end.x).toBeGreaterThan(shaft[0]!.x);
      expect(end.x).toBeLessThan(shaft.at(-1)!.x);
      expect(shaft.at(-1)!.x).toBe(rect("collect").x + 24);
    } else expect(draw.svg).not.toContain('data-archimate-shape="chevron"');
    if (number === 58) {
      const child = rect("hold"), parent = rect("inventory");
      expect(child.y).toBeGreaterThanOrEqual(parent.y + 72);
      expect(child.x + child.width).toBeLessThan(parent.x + parent.width);
      const frame = draw.svg.split('data-scene-occurrence="occurrence:e.inventory"')[1]!.split("data-scene-connectors")[0]!;
      expect(frame).toContain("applicationFill");
      expect(frame).toContain("data-archimate-icon=");
      expect(frame.match(/<rect /g)).toHaveLength(1);
    }
    if (number === 40) {
      const ys = ["slip", "apply", "booking", "prepare", "pick", "inventory"].map(k => rect(k).y);
      expect(new Set(ys).size).toBe(6);
      expect(ys).toEqual([...ys].sort((a, b) => a - b));
    }
  });
  it("folds typed parents and groupings without leaving children visible", () => {
    const folded = drawDossierDiagram(id, title, layout, layout.containers);
    expect(folded.diagnostics).toEqual([]);
    const children = Object.values(layout.document.relations).filter(r => r.type === "groupingContainment")
      .map(r => r.endpoints.find(e => e.role === "child")!.target);
    expect(folded.scene.nodes.map(n => n.entity).sort()).toEqual(Object.keys(scene.entities).filter(k => !children.includes(k)).sort());
  });
});

it("moves the attachment with the transfer after adding a fourth stage", () => {
  const v = stream(22, ["request", "reserve", "collect", "back"]);
  const svg = renderDossierDiagramSvg(v);
  for (const output of [svg.wide, svg.narrow]) {
    expect(output.expandedSvg.match(/data-archimate-shape="chevron"/g)).toHaveLength(4);
    expect(output.expandedSvg).toMatch(/data-scene-edge="occurrence:r.benefit"[^>]*d="M1\d{3} /);
  }
});

it.each(["value", "data-object"])("keeps both shafts for a %s referring to a flow", type => {
  const scene = structuredClone(views[0].scene);
  scene.extensions = [];
  for (const id of Object.keys(scene.entities)) {
    if (!["reserve","collect","certainty"].includes(id.slice(7))) delete scene.entities[id];
    else if (type === "data-object") {
      const e = scene.entities[id];
      e.type = e.type === "value" ? type : "application-component";
      e.attributes.layer.value = "application";
      delete e.attributes.aspect;
    }
  }
  for (const id of Object.keys(scene.relations)) if (!["benefit","reserve.collect"].includes(id.slice(9))) delete scene.relations[id];
  const result = renderDossierDiagramSvg({ id: "attachment", scene });
  for (const variant of [result.wide, result.narrow]) {
    expect(variant.expandedSvg.match(/data-scene-edge=/g)).toHaveLength(2);
    expect(variant.expandedSvg).toBe(variant.foldedSvg);
  }
});
