import { expect, it, vi } from "vitest";
import { createDocument, documentRef, entityRef, text, type SemanticDocument } from "@sentropic/diagram-core";
import { archimateMarkerNames, planView, serializeView, type Graph, type Shape } from "../../src/views/index.js";
import { DiagramViewHost } from "../../src/views/host.js";
import { distanceToSegment } from "../../src/geometry.js";
import { gardenTypeKey } from "./type-key-fixture.js";

const options = { title: "Community garden", prefix: "garden-", layout: "architecture" } as const;
const flat = (shape: Shape): Shape[] => [shape, ...(shape.children ?? []).flatMap(flat)];
const typesIn = (root: Shape) => flat(root).flatMap(shape => shape.attrs["data-type-key-entry"] ?? []);
const glyphsIn = (root: Shape) => Object.fromEntries(flat(root).filter(shape => shape.attrs["data-archimate-type"])
  .map(shape => [shape.attrs["data-archimate-type"], shape.children![0]!.attrs.d]));

it("keeps the same type paths in the three notations and in the key", async () => {
  const graph = gardenTypeKey("en");
  const types = ["application-component", "application-process", "business-actor", "business-process", "communication-network", "facility"];
  const atlas = await planView(graph, { ...options, notation: "atlas", typeKey: true });
  for (const notation of ["atlas", "archimate", "simple"] as const) {
    const plan = await planView(graph, { ...options, notation, typeKey: true });
    expect(typesIn(plan.legend!.root)).toEqual(types);
    expect(glyphsIn(plan.root)).toEqual(glyphsIn(atlas.root));
    expect(glyphsIn(plan.legend!.root)).toEqual(glyphsIn(plan.root));
    expect(flat(plan.root).some(shape => "data-type-key" in shape.attrs)).toBe(false);
    expect(serializeView(plan)).toContain('data-type-key=""');
  }
});

it("deduplicates, localizes and filters folded types before exporting a single legend", async () => {
  const graph = gardenTypeKey("fr");
  const plan = await planView(graph, { ...options, notation: "atlas", containerWidth: 358, locale: "fr", typeKey: true });
  const svg = serializeView(plan);
  expect(svg.match(/data-type-key-entry="application-component"/g)).toHaveLength(1);
  expect(svg.match(/Suivi quotidien/g)).toHaveLength(1);
  expect(svg).toContain("Composant applicatif");
  expect(svg).toContain("Processus métier");
  expect(svg).toContain("Processus d’application");
  expect(plan.legend!.root.attrs["font-size"]).toBeGreaterThanOrEqual(12);
  const folded = await planView(graph, { ...options, notation: "atlas", typeKey: true, collapsed: ["garden"] });
  expect(typesIn(folded.legend!.root)).toEqual(["application-process", "business-actor", "business-process", "facility"]);
  expect(typesIn((await planView({ ...graph, cards: [...graph.cards].reverse() }, {
    ...options, typeKey: true,
  })).legend!.root)).toEqual(typesIn(plan.legend!.root));
});

it("keeps the key off by default and rejects unknown names even on folded cards", async () => {
  const graph = gardenTypeKey("en");
  const off = serializeView(await planView(graph, options));
  expect(off).not.toContain("data-type-key");
  expect(serializeView(await planView(graph, { ...options, typeKey: false }))).toBe(off);
  const cards = [...graph.cards, { id: "unknown", type: "node", title: "Unknown", parent: "garden",
    marker: { kind: "archimate", name: "constructor" } } as const];
  await expect(planView({ ...graph, cards }, { ...options, collapsed: ["garden"] }))
    .rejects.toThrow(`Accepted names: ${archimateMarkerNames.join(", ")}`);
});

it("projects semantic ArchiMate types for the opt-in key and accepts explicitly authored markers", async () => {
  const id = entityRef("valve");
  const document = {
    ...createDocument({ documentId: documentRef("garden"), profileRefs: [] }), profileRefs: ["archimate@2"],
    entities: { [id]: { id, type: "device", profile: "archimate@2", attributes: { name: text("Valve") } } },
  } as unknown as SemanticDocument;
  expect((await planView({ document }, options)).legend).toBeUndefined();
  expect(typesIn((await planView({ document }, { ...options, typeKey: true })).legend!.root)).toEqual(["device"]);
  const explicit = await planView({ document, markers: { [id]: { kind: "archimate", name: "equipment" } } },
    { ...options, typeKey: true, notation: "simple" });
  expect(typesIn(explicit.legend!.root)).toEqual(["equipment"]);
});

it.each(["simple", "atlas", "archimate"] as const)("draws the %s key example two across in the shared phone host", async notation => {
  const scene = gardenTypeKey("fr");
  for (const layout of ["architecture", "workflow"] as const) {
    const props = { ...options, scene, layout, notation, locale: "fr", typeKey: true };
    const host = new DiagramViewHost(vi.fn());
    const zoom = vi.fn();
    const stage = {
      clientWidth: 390, clientHeight: 1000, scrollLeft: 0, scrollTop: 0,
      style: { setProperty: zoom }, hasPointerCapture: () => false,
      setPointerCapture: vi.fn(), releasePointerCapture: vi.fn(), getBoundingClientRect: () => ({ left: 0, top: 0 }),
    };
    const render = () => {
      const frame = host.render(props);
      host.commit(frame, stage, vi.fn());
      return frame.plan!;
    };
    render();
    const phone = await planView(scene, { ...props, containerWidth: 390 });
    await vi.waitFor(() => expect(render().facts).toEqual(phone.facts));
    const boxes = new Map(phone.facts.boxes.map(box => [box.id, box.rect]));
    const children = ["water", "logs", "wire"].map(id => boxes.get(id)!)
      .sort((a, b) => a.y - b.y || a.x - b.x);
    const left = children[0]!, right = children[1]!, next = children[2]!;
    expect(left.y).toEqual(right.y);
    expect(left.x + left.width).toBeLessThan(right.x);
    expect(next.y).toBeGreaterThan(left.y + left.height);
    const outside = ["keeper", "harvest", "schedule", "notes"].map(id => boxes.get(id)!)
      .sort((a, b) => a.y - b.y || a.x - b.x);
    expect(outside.map(box => box.y)).toEqual([outside[0]!.y, outside[0]!.y, outside[2]!.y, outside[2]!.y]);
    expect(outside[2]!.y).toBeGreaterThan(outside[0]!.y + left.height);
    for (const id of ["water", "logs", "wire", "keeper", "harvest", "schedule", "notes"]) {
      expect(boxes.get(id)).toMatchObject({ width: left.width, height: left.height });
    }
    expect(left.width / left.height).toBeCloseTo(16 / 9);
    for (const { label, points } of phone.facts.links) {
      const { x, y, width, height } = label!.box;
      const center = { x: x + width / 2, y: y + height / 2 };
      expect(Math.min(...points.slice(1).map((point, i) => distanceToSegment(center, points[i]!, point)))).toBeCloseTo(0);
    }
    expect(zoom).toHaveBeenCalledWith("--st-diagram-zoom", String(Math.min(phone.maxDisplayScale, 390 / phone.width)));

    stage.clientWidth = 600;
    host.resize(stage);
    const wide = await planView(scene, props);
    expect(render().facts).toEqual(wide.facts);
    expect((await planView(scene, { ...props, containerWidth: 600 })).root).toEqual(wide.root);
    expect((await planView(scene, { ...props, containerWidth: 599 })).facts).toEqual(phone.facts);
    host.dispose();
  }
});

it("omits the fallback type word for an out-of-profile ArchiMate card", async () => {
  const plan = await planView(gardenTypeKey("fr"), { ...options, notation: "archimate", locale: "fr", typeKey: true });
  const note = flat(plan.root).find(shape => shape.attrs["data-card"] === "notes")!;
  expect(flat(note).filter(shape => shape.attrs["data-slot"] === "title").map(shape => shape.content).join(" ")).toBe("Carnet de terrain");
  expect(flat(note).filter(shape => shape.attrs["data-slot"] === "kicker")).toEqual([]);
});

it("keeps hand-placed cards, phases and timelines in their own layouts on phones", async () => {
  const graph: Graph = {
    cards: [{ id: "a", type: "task", title: "Start", start: 0 }, { id: "b", type: "task", title: "Finish", start: 60 }],
    links: [{ id: "forward", from: "a", to: "b", type: "flow" }],
  };
  const handPlaced: Graph = {
    ...graph,
    cards: graph.cards.map((card, index) => ({ ...card, authored: { x: index * 400, y: 150, width: 288, height: 162 } })),
  };
  const phased: Graph = { ...graph, phases: [{ label: "Review", from: 0, to: 1 }] };
  for (const [scene, layout] of [[handPlaced, "architecture"], [phased, "workflow"], [graph, "timeline"]] as const) {
    const view = { ...options, layout, notation: "simple" } as const;
    const phone = await planView(scene, { ...view, containerWidth: 390 });
    expect(phone.root.attrs["data-portrait"]).toBeUndefined();
    expect(phone.facts).toEqual((await planView(scene, { ...view, containerWidth: 600 })).facts);
  }
});

it("keeps a finite key with an empty swatch label at very narrow widths", async () => {
  const graph = { ...gardenTypeKey("en"), legend: [{ label: "", tone: "neutral" }] };
  const plan = await planView(graph, { ...options, typeKey: true, containerWidth: 30 });
  expect(plan.legend?.root.attrs.width).toBe(30);
  expect(Number.isFinite(plan.legend?.root.attrs.height)).toBe(true);
  expect(serializeView(plan)).not.toMatch(/NaN|Infinity|undefined/);
});

it("invalidates a type key on entering phone width and keeps it cached during desktop resize", () => {
  const invalidate = vi.fn(), host = new DiagramViewHost(invalidate);
  const props = { ...options, scene: gardenTypeKey("en"), typeKey: true };
  const stage = {
    clientWidth: 800, clientHeight: 600, scrollLeft: 0, scrollTop: 0,
    style: { setProperty() {} }, hasPointerCapture: () => false,
    setPointerCapture() {}, releasePointerCapture() {},
  };
  host.commit(host.render(props), stage, vi.fn());
  invalidate.mockClear();
  stage.clientWidth = 1200;
  host.resize(stage);
  expect(invalidate).not.toHaveBeenCalled();
  stage.clientWidth = 599;
  host.resize(stage);
  expect(invalidate).toHaveBeenCalledTimes(1);
});
