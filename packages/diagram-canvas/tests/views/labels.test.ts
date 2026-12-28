import { nearestFree } from "../../src/views/fileLabel.js";
import { expect, it } from "vitest";
import { files, viewFixtures } from "../../src/views/fixtures/index.js";
import { planView, readBpmn, serializeView } from "../../src/views/index.js";
import { routeLinks } from "../../src/views/links.js";
import { atlas } from "../../src/views/notations/atlas.js";
import { labelSize } from "../../src/views/text.js";

it("finds a fraction-of-a-unit gap between heads on a long reverse segment", () => {
  const link = { id: "l", from: "a", to: "b", type: "flow", label: "one" };
  const points = [{ x: 10000, y: 0 }, { x: 0, y: 0 }];
  const { width } = labelSize(link.label);
  const pad = 12 + atlas.label(link).borderWidth / 2;
  const free = 7123.456, right = free + width / 2 + pad;
  const result = routeLinks({
    adapter: { ...atlas, arrows: () => new Map([["l", { shaft: [], heads: [
      { tag: "rect", attrs: { x: 0, y: -4, width: free - width / 2 - pad, height: 8 } },
      { tag: "rect", attrs: { x: right + 0.01, y: -4, width: 10000 - right, height: 8 } },
    ] }]]) },
    links: [link], text: 18, hung: [], headers: [], titles: [],
    nodes: ["a", "b"].map((id, i) => ({ id, rect: { x: i ? -80 : 10000, y: -20, width: 80, height: 40 },
      open: false, strip: false, band: false, halo: 0, outline: "rect", parents: [] })),
    plan: { boxes: new Map(), guides: [], routes: new Map([["l", points]]) },
  });
  const label = result.routes.get("l")!.label!;
  expect(label.fallback).toBeUndefined();
  expect(label.box.x + width / 2).toBeGreaterThanOrEqual(free);
  expect(label.box.x + width / 2).toBeLessThanOrEqual(free + 0.01);
});

it("records and paints a detached pill clear of the head when no point fits", async () => {
  const file = await readBpmn(`<definitions><task id="a"/><task id="b"/>
    <sequenceFlow id="ab" sourceRef="a" targetRef="b" name="Confirm"/>
    <BPMNShape bpmnElement="a"><Bounds x="0" y="0" width="120" height="80"/></BPMNShape>
    <BPMNShape bpmnElement="b"><Bounds x="128" y="0" width="120" height="80"/></BPMNShape>
    <BPMNEdge bpmnElement="ab"><waypoint x="120" y="40"/><waypoint x="128" y="40"/></BPMNEdge></definitions>`);
  const plan = await planView(file, { title: "Short", prefix: "short-" });
  const { label, points } = plan.facts.links[0]!;
  expect(points).toEqual(file.positions.routes.get("ab"));
  expect(label?.fallback).toBe(true);
  const box = label!.box;
  expect(box.y + box.height).toBeLessThan(-12);
  expect(box.y).toBeGreaterThan(Number(String(plan.root.attrs.viewBox).split(" ")[1]));
  expect(serializeView(plan)).toContain(">Confirm</text>");
});

it("wraps between parallel messages before detaching a label", async () => {
  const file = await readBpmn(files.commande);
  for (const notation of ["simple", "archimate"] as const) {
    const plan = await planView(file, { title: "Order", prefix: "order-", layout: "workflow",
      locale: "fr", notation, label: 22, collapsed: ["prepare", "sales"] });
    const { label, points } = plan.facts.links.find(l => l.id === "m2")!;
    expect(label?.fallback).toBeUndefined();
    expect(label?.lines).toEqual(["avis de", "rupture"]);
    expect(label!.box.x + label!.box.width / 2).toBeCloseTo(points[0]!.x);
    expect(label!.box.x).toBeGreaterThan(plan.facts.links.find(l => l.id === "m1")!.points[0]!.x);
  }
});

it("allows for a group border or two table markers without detaching relation labels", async () => {
  for (const notation of ["simple", "atlas"] as const) {
    for (const layout of ["architecture", "erd"] as const) {
      const { graph, label } = viewFixtures.find(f => f.layout === layout)!;
      const plan = await planView(graph, {
        title: layout, prefix: "label-", layout, notation, label, locale: "fr",
        collapsed: layout === "erd" ? ["t-commande"] : [],
      });
      expect(plan.facts.links.filter(link => link.label?.fallback)).toEqual([]);
    }
  }
});

it("takes the shortest exit even when it is diagonal or exactly tangent", () => {
  const box = { x: 0, y: 0, width: 10, height: 10 };
  const vertical = { x: -20, y: -40, width: 23, height: 100 };
  const horizontal = { x: -40, y: -20, width: 100, height: 24 };
  expect(nearestFree(box, [vertical, horizontal])).toEqual({ ...box, x: 3, y: 4 });
  expect(nearestFree(box, [vertical, { ...vertical, x: 13 }])).toEqual({ ...box, x: 3 });
  expect(nearestFree(box, [{ ...horizontal, y: 10 }])).toBe(box);
});
