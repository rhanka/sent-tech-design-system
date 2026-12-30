import { expect, it } from "vitest";
import { createDocument, documentRef, entityRef, text, type SemanticDocument } from "@sentropic/diagram-core";
import { archimateMarkerNames, planView, serializeView, type Shape } from "../../src/views/index.js";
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
  expect(typesIn(folded.legend!.root)).toEqual(["application-process", "business-actor", "business-process"]);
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
