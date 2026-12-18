import { describe, expect, it } from "vitest";
import { views, stream } from "../examples/archimate/loan.mjs";
import { drawDossierDiagram, dossierDiagramLayout } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/focus-diagrams/diagram-svg.js";

const expected = new Map([[22, [19, 11, 11]], [23, [40, 16, 14]], [38, [23, 0, 0]], [39, [23, 18, 6]], [40, [23, 16, 0]], [58, [5, 3, 3]]]);

describe.each(views)("equipment loan $id", (view) => {
  const { id, scene, title, number } = view;
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  it.each([1440, 390])("preserves expanded identities, geometry and relations at %i", targetWidth => {
    const draw = drawDossierDiagram(id, title, { ...layout, targetWidth }, []);
    expect(draw.diagnostics).toEqual([]);
    const { nodes, edges } = draw.scene;
    expect([nodes.length, edges.length, draw.svg.match(/data-archimate-label=/g)?.length ?? 0]).toEqual(expected.get(number));
    const ids = Object.values(layout.document.relations).filter(r => r.type !== "groupingContainment").map(r => r.id.slice(9));
    expect([...draw.svg.matchAll(/data-scene-edge="occurrence:r\.([^"]+)"/g)].map(m => m[1]).sort()).toEqual(ids.sort());
    expect(draw.svg).not.toContain("…");
    const rect = (name: string) => nodes.find(n => n.entity === "entity:" + name)!.rect;
    if (number === 38) {
      const x = (name: string) => rect(name).x + rect(name).width / 2;
      expect(draw.svg).toContain("data-archimate-note");
      expect(draw.svg.match(/data-archimate-column=/g)).toHaveLength(12);
      const columns = [["request"], ["reserve", "find", "booked", "certainty", "stock"],
        ["collect", "wait", "fast", "counter", "packing"], ["use", "safe", "help"], ["back", "refund", "check"]];
      for (const column of columns) expect(new Set(column.map(x)).size).toBe(1);
      const xs = columns.map(([key]) => x(key!));
      expect(new Set(xs).size).toBe(5);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
    }
    if (number === 22 || number === 23) {
      expect(draw.svg.match(/data-archimate-shape="chevron"/g)).toHaveLength(3);
      const path = (key: string) => edges.find(e => e.occurrence === "occurrence:r." + key)!.points;
      expect(path("demand")).toHaveLength(2);
      expect(path("demand")[1]!.x).toBe(rect("reserve").x + 24);
      expect(path("selection.reserve")[0]!.y).toBe(rect("selection").y);
      expect(Object.values(layout.document.entities).filter(e => e.type === "capability")).toHaveLength(number === 22 ? 6 : 25);
      for (const [branch, transfer] of [["kit", "collect.back"], ["result", "back.outcome"]] as const) {
        const p = path(branch).at(-1)!;
        expect(p.y).toBe(path(transfer)[0]!.y);
        expect(p.x).toBeGreaterThan(path(transfer)[0]!.x);
        expect(p.x).toBeLessThan(path(transfer).at(-1)!.x);
      }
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
    if (number === 39) {
      for (const [a, b] of [["before", "during"], ["during", "after"]] as const) {
        const trigger = edges.find(edge => edge.occurrence === "occurrence:r." + a + "." + b)!;
        expect(trigger.points).toHaveLength(2);
        expect(trigger.points[0]!.x).toBe(rect(a).x + rect(a).width);
        expect(trigger.points[1]!.x).toBe(rect(b).x);
      }
      const notifications = nodes.filter(node => node.presentation?.concept === "notify");
      expect(notifications).toHaveLength(2);
      expect(draw.svg).toContain("Légende");
    }
    if (number === 40) {
      const path = (key: string) => edges.find(e => e.occurrence === "occurrence:r." + key)!.points;
      expect(path("read").at(-1)!.y).toBeCloseTo(rect("slip").y + rect("slip").height - 12);
      expect(path("write").at(-1)!.y).toBeCloseTo(rect("ticket").y + rect("ticket").height - 12);
      expect(path("send.delivery")).toHaveLength(2);
      expect(nodes.filter(n => n.presentation?.bandLayer)).toHaveLength(6);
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
  const layout = dossierDiagramLayout(readDossierScene(v.id, v.scene));
  for (const targetWidth of [390, 1440]) {
    const { svg, scene, diagnostics } = drawDossierDiagram(v.id, v.title, { ...layout, targetWidth }, []);
    expect(diagnostics).toEqual([]);
    expect(svg.match(/data-archimate-shape="chevron"/g)).toHaveLength(4);
    const path = (key: string) => scene.edges.find(e => e.occurrence === "occurrence:r." + key)!.points;
    const p = path("benefit").at(-1)!;
    expect(p.y).toBe(path("reserve.collect")[0]!.y);
    expect(p.x).toBeGreaterThan(path("reserve.collect")[0]!.x);
    expect(p.x).toBeLessThan(path("reserve.collect")[1]!.x);
  }
});

it("restacks the same map on a phone without the comparison opt-in", () => {
  const v = views.find(view => view.number === 38)!;
  const layout = dossierDiagramLayout(readDossierScene(v.id, v.scene));
  const { scene } = drawDossierDiagram(v.id, v.title, { ...layout, targetWidth: 390, hints: { ...layout.hints, keepStageColumns: false } }, []);
  const stages = scene.nodes.filter(n => layout.document.entities[n.entity]?.type === "value-stream");
  expect(new Set(stages.map(n => n.rect.x)).size).toBe(1);
  expect(new Set(stages.map(n => n.rect.y)).size).toBe(5);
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

it("reports an obstructed branch when the card overlaps the shaft's row", () => {
  const { id, title, scene } = structuredClone(views[0]);
  scene.relations["relation:benefit"].endpoints[0].target = "entity:demand";
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  const { diagnostics } = drawDossierDiagram(id, title, layout, []);
  expect(diagnostics).toContainEqual(expect.objectContaining({
    code: "route-obstructed", message: expect.stringContaining("no clear shaft attachment"),
  }));
});

it("rejects a branch between two shafts before drawing", () => {
  const { id, scene } = structuredClone(views[0]);
  scene.relations["relation:benefit"].endpoints[0].target = "relation:collect.back";
  expect(() => readDossierScene(id, scene)).toThrow(/@relation to @relation/);
});
