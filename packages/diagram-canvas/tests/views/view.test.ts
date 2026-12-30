import { describe, expect, it } from "vitest";
import { createDocument, documentRef, entityRef, occurrenceRef, text, type SemanticDocument } from "@sentropic/diagram-core";
import { processStageFixture6 } from "../../test-support/processStageFixtures.js";
import { planView, serializeView, viewNotations, type Graph, type Shape } from "../../src/views/index.js";
import { DiagramViewHost } from "../../src/views/host.js";
import { stressGraph, viewFixtures } from "../../src/views/fixtures/index.js";
import { convertR7Scene } from "../../src/r7Scene.js";
import { baselineOf, cardLineMeasurer, lineBoxHeight } from "../../src/presentation/diagramCardModel.js";
import { resolveScenePresentation, shippedSceneBindings, shippedSceneRegistry } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

const options = { title: "Test", prefix: "one-" };
const flat = (s: Shape): Shape[] => [s, ...(s.children ?? []).flatMap(flat)];

it("uses one implicit Atlas card size even when the longest title is folded away", async () => {
  const longTitle = "Coordination interservices des demandes urgentes";
  const draw = async (title: string, collapsed: string[] = []) => {
    const plan = await planView({ links: [], cards: [
      { id: "group", type: "node", title: "Group" },
      { id: "long", type: "node", title, parent: "group" },
      { id: "store", type: "node", title: "Store" },
      { id: "archive", type: "node", title: "Archive" },
      { id: "explicit", type: "node", title: "Pinned", pins: { size: { width: 390, height: 170 } } },
    ] }, { ...options, layout: "architecture", notation: "atlas", collapsed });
    return Object.fromEntries(plan.facts.boxes.map(({ id, rect: { width, height } }) => [id, { width, height }]));
  };
  const full = { width: 460, height: 200 };
  const explicit = { width: 390, height: 170 };
  expect(await draw(longTitle)).toMatchObject({ long: full, store: full, archive: full, explicit });
  const folded = await draw(longTitle, ["group"]);
  expect(folded).toMatchObject({ store: full, archive: full, explicit });
  expect(folded.long).toBeUndefined();
  const compact = { width: 352, height: 154 };
  expect(await draw("Desk")).toMatchObject({ long: compact, store: compact, archive: compact, explicit });

  const { document, view, presentation } = convertR7Scene({
    schema: "r7-scene/1", id: "uniform", links: [],
    zones: [{ id: "group", title: "Group", x: 0, y: 0, w: 560, h: 460 }],
    cards: [
      { id: "long", zone: "group", title: longTitle, x: 40, y: 170 },
      { id: "store", title: "Store", x: 600, y: 0 },
      { id: "pinned", title: "Pinned", x: 1100, y: 0 },
    ],
  });
  const compactView = { ...view, presentation: { ...view.presentation, anatomy: "v2" as const, entityAnatomy: { "occurrence:e.pinned": "v2" as const } } };
  const { presentation: resolved } = resolveScenePresentation(document, presentation, {}, false, compactView);
  const drawMeasured = (collapsed: ReturnType<typeof occurrenceRef>[], model: typeof resolved = presentation) => {
    const { scene } = renderSceneSvg({
      document, presentation: model, collapsed, measureLines: cardLineMeasurer(),
      registry: shippedSceneRegistry, bindings: shippedSceneBindings, targetWidth: 1440,
      view: compactView,
    });
    return Object.fromEntries(scene.nodes.map(({ occurrence, rect: { width, height } }) => [occurrence, { width, height }]));
  };
  for (const model of [presentation, structuredClone(resolved), JSON.parse(JSON.stringify(resolved))]) {
    expect(drawMeasured([], model)).toMatchObject({ "occurrence:e.long": full, "occurrence:e.store": full, "occurrence:e.pinned": compact });
  }
  expect(drawMeasured([occurrenceRef("e.group")])).toMatchObject({ "occurrence:e.store": full, "occurrence:e.pinned": compact });
});

it("preserves visible long-body text and a shared height, even after folding its group", async () => {
  const body = Array.from({ length: 24 }, (_, index) => `Full description line ${index + 1}`).join("\n");
  const { document, view, presentation } = convertR7Scene({
    schema: "r7-scene/1", id: "uniform-height", links: [],
    zones: [{ id: "group", title: "Group", x: 0, y: 0, w: 560, h: 460 }],
    cards: [
      { id: "long", zone: "group", title: "Long", body, x: 40, y: 170 },
      { id: "store", title: "Store", x: 600, y: 0 },
      { id: "archive", title: "Archive", x: 1100, y: 0 },
    ],
  });
  const graph = { links: [], cards: [
    { id: "group", type: "node", title: "Group" },
    { id: "long", type: "node", title: "Long", body, parent: "group" },
    { id: "store", type: "node", title: "Store" },
    { id: "archive", type: "node", title: "Archive" },
  ] };
  for (const width of [1440, 390]) {
    const drawAtlas = (collapsed: string[]) => planView(graph, {
      ...options, layout: "architecture", notation: "atlas", containerWidth: width, collapsed,
    });
    const open = await drawAtlas([]);
    const atlasSize = open.facts.boxes.find(box => box.id === "long")!.rect;
    if (width >= 600) expect(atlasSize.width).toBe(460);
    else expect(atlasSize.width / atlasSize.height).toBeCloseTo(16 / 9);
    expect(atlasSize.height).toBeGreaterThan(200);
    expect(flat(open.root).filter(node => node.attrs["data-slot"] === "body").map(node => node.content).join("\n")).toBe(body);
    for (const plan of [open, await drawAtlas(["group"])]) {
      for (const id of ["store", "archive"]) expect(plan.facts.boxes.find(box => box.id === id)!.rect).toMatchObject({ width: atlasSize.width, height: atlasSize.height });
    }

    const drawMeasured = (collapsed: ReturnType<typeof occurrenceRef>[]) => renderSceneSvg({
      document, presentation, collapsed, measureLines: cardLineMeasurer(), targetWidth: width,
      registry: shippedSceneRegistry, bindings: shippedSceneBindings,
      view: { ...view, presentation: { ...view.presentation, anatomy: "v2" } },
    });
    const measured = drawMeasured([]);
    const size = measured.scene.nodes.find(node => node.occurrence === "occurrence:e.long")!.rect;
    expect(size.width).toBe(460);
    if (width === 1440) {
      expect(size.height).toBe(200);
      expect([...measured.svg.matchAll(/>(Full description line[^<]*)<\/text>/g)].map((match) => match[1]))
        .toEqual(["Full description line 1", "Full description line 2", "Full description line…"]);
    } else {
      expect(size.height).toBeGreaterThan(200);
      for (const line of body.split("\n")) expect(measured.svg).toContain(`>${line}</text>`);
    }
    for (const { scene } of [measured, drawMeasured([occurrenceRef("e.group")])]) {
      for (const id of ["store", "archive"]) expect(scene.nodes.find(node => node.occurrence === `occurrence:e.${id}`)!.rect).toMatchObject({ width: 460, height: size.height });
    }
  }
});

it.each(["measured", "atlas"] as const)("keeps four complete body lines inside promoted %s cards at 390 px", async (engine) => {
  const title = "Desk";
  const body = ["Line one", "Line two", "Line three", "Line four"];
  const trigger = "Coordination interservices des demandes urgentes";
  for (const folded of [false, true]) {
    let height: number;
    let lines: { text: string | undefined; y: number; size: number }[];
    if (engine === "atlas") {
      const plan = await planView({ links: [], cards: [
        { id: "group", type: "node", title: "Group" },
        { id: "trigger", type: "node", parent: "group", title: trigger },
        { id: "desk", type: "node", title, body: body.join("\n"), marker: { kind: "icon", name: "api" } },
        { id: "store", type: "node", title: "Store" },
      ] }, { ...options, layout: "architecture", notation: "atlas", containerWidth: 390, collapsed: folded ? ["group"] : [] });
      const box = (id: string) => plan.facts.boxes.find(card => card.id === id)!.rect;
      expect(box("desk").width / box("desk").height).toBeCloseTo(16 / 9);
      height = box("desk").height;
      for (const id of folded ? ["store"] : ["store", "trigger"]) {
        expect(box(id)).toMatchObject({ width: box("desk").width, height });
      }
      const desk = flat(plan.root).find(node => node.attrs["data-card"] === "desk")!;
      lines = flat(desk).filter(node => node.attrs["data-slot"] === "body").map(node => ({
        text: node.content, y: Number(node.attrs.y), size: Number(node.attrs["font-size"]),
      }));
    } else {
      const { document, view, presentation } = convertR7Scene({
        schema: "r7-scene/1", id: "uniform-band", links: [],
        zones: [{ id: "group", title: "Group", x: 0, y: 0, w: 560, h: 460 }],
        cards: [
          { id: "trigger", zone: "group", title: trigger, x: 40, y: 170 },
          { id: "desk", title, body: body.join("\n"), icon: "api", x: 600, y: 0 },
          { id: "store", title: "Store", x: 1100, y: 0 },
        ],
      });
      const { scene, svg } = renderSceneSvg({
        document, presentation, collapsed: folded ? [occurrenceRef("e.group")] : [],
        measureLines: cardLineMeasurer(), targetWidth: 390,
        registry: shippedSceneRegistry, bindings: shippedSceneBindings,
        view: { ...view, presentation: { ...view.presentation, anatomy: "v2" } },
      });
      const box = (id: string) => scene.nodes.find(node => node.occurrence === `occurrence:e.${id}`)!.rect;
      expect(box("desk").width).toBe(460);
      height = box("desk").height;
      for (const id of folded ? ["store"] : ["store", "trigger"]) {
        expect(box(id)).toMatchObject({ width: 460, height });
      }
      lines = [...svg.matchAll(/<text [^>]* y="([^"]+)"[^>]* font-size="([^"]+)"[^>]*>(Line [^<]*)<\/text>/g)]
        .map(([, y, size, text]) => ({ text, y: Number(y), size: Number(size) }));
    }
    expect(lines.map(line => line.text)).toEqual(body);
    for (const { y, size } of lines) expect(y - baselineOf(0, size) + lineBoxHeight(size)).toBeLessThanOrEqual(height);
  }
});

it("clears the committed drawing when the next scene fails to render", () => {
  const host = new DiagramViewHost(() => {});
  const card: Graph["cards"][number] = { id: "book", type: "node", title: "Original card" };
  const surface = { clientWidth: 390, clientHeight: 600, scrollLeft: 0, scrollTop: 0,
    setPointerCapture() {}, hasPointerCapture: () => false, releasePointerCapture() {}, style: { setProperty() {} } };
  const scene = { cards: [card], links: [] };
  const original = host.render({ scene, ...options });
  expect(original.plan?.facts.boxes.map(box => box.id)).toEqual(["book"]);
  host.commit(original, surface, () => {});
  const invalid = host.render({ scene: { cards: [card, card], links: [] }, ...options, title: "Replacement" });
  expect(invalid.title).toBe("Replacement");
  expect(invalid.error).toContain("Duplicate diagram id");
  expect(invalid.plan).toBeUndefined();
  host.commit(invalid, surface, () => {});
  expect(host.render({ scene, ...options }).plan?.facts.boxes.map(box => box.id)).toEqual(["book"]);
});

it("opens at width fit and lets all zoom inputs fit a tall drawing", () => {
  const host = new DiagramViewHost(() => {});
  const frame = host.render({ ...options, scene: { cards: [{ id: "x", type: "node", title: "X" }], links: [] } });
  const style = new Map<string, string>();
  const surface = { clientWidth: 1670, clientHeight: 760, scrollLeft: 0, scrollTop: 0,
    setPointerCapture() {}, hasPointerCapture: () => false, releasePointerCapture() {},
    style: { setProperty: (key: string, value: string) => style.set(key, value) } };
  const zoom = () => Number(style.get("--st-diagram-zoom"));
  const whole = 760 / 1297;
  host.commit({ ...frame, plan: { ...frame.plan!, width: 1150, height: 1297, maxDisplayScale: 1.5 } }, surface, () => {});
  expect(zoom()).toBe(1670 / 1150);
  host.command(surface, "fit");
  expect(zoom()).toBe(whole);
  expect(surface.scrollTop).toBe(0);

  const event = { preventDefault() {} };
  const touch = (pointerId: number, clientX: number) =>
    ({ pointerId, pointerType: "touch", clientX, clientY: 0, button: 0, buttons: 1 });
  for (const zoomOut of [
    () => { for (let i = 0; i < 10; i++) host.command(surface, "out"); },
    () => { for (let i = 0; i < 10; i++) host.activate(surface, { closest: () => null }, event, "-"); },
    () => host.wheel(surface, { ...event, ctrlKey: true, deltaY: 10000 }),
    () => {
      host.down(surface, touch(1, 0));
      host.down(surface, touch(2, 100));
      host.move(surface, touch(2, 10));
      host.up(touch(2, 10));
      host.up(touch(1, 0));
    },
  ]) {
    host.command(surface, "actual");
    zoomOut();
    expect(zoom()).toBe(whole);
  }
});

for (const notation of viewNotations("class")) {
  it(`${notation} wraps class text vertically and applies a lower theme ceiling once`, async () => {
    const draw = (title: string, maxDisplayScale?: number) => planView({
      cards: [{ id: "book", type: "class", title, rows: [{ name: title }] }], links: [],
    }, { ...options, layout: "class", notation, ...(maxDisplayScale && { maxDisplayScale }) });
    const word = "Catalogue".repeat(12);
    const short = await draw("Livre"), long = await draw(word);
    const [box] = long.facts.boxes;
    expect(box!.rect.width).toBe(short.facts.boxes[0]!.rect.width);
    expect(box!.rect.height).toBeGreaterThan(short.facts.boxes[0]!.rect.height);
    expect(long.maxDisplayScale).toBe(short.maxDisplayScale);
    for (const slot of ["title", "row"]) {
      const lines = flat(long.root).filter(node => node.attrs["data-slot"] === slot);
      expect(lines.map(line => line.content).join("")).toBe(word);
    }
    expect((await draw(word, 1)).maxDisplayScale).toBe(long.maxDisplayScale);
    const reduced = await draw(word, .31);
    expect(reduced.maxDisplayScale).toBeCloseTo(long.maxDisplayScale / 2);
    expect(reduced.root.attrs.width).toBeCloseTo(reduced.width * reduced.maxDisplayScale);
  });
}

it("keeps the complete subtitle on folded ArchiMate cards", async () => {
  const graph = stressGraph(true);
  const workflow = await planView(graph, { ...options, notation: "archimate", layout: "workflow", collapsed: ["accounts", "prepare"] });
  const prepare = flat(workflow.root).find(n => n.attrs["data-card"] === "prepare")!;
  expect(flat(prepare).filter(n => n.attrs["data-slot"] === "body").map(n => n.content).join(" "))
    .toBe(graph.cards.find(c => c.id === "prepare")!.subtitle);
});

describe("host conformance", () => {
  for (const fixture of viewFixtures) for (const notation of viewNotations(fixture.layout)) {
    it(`${fixture.id} / ${notation} · serializable, complete and reversible`, async () => {
      const draw = (collapsed: string[]) => planView(fixture.graph, {
        ...options, layout: fixture.layout, notation, label: fixture.label, locale: "fr", collapsed,
      });
      const open = await draw([]);
      const svg = serializeView(open);
      expect(serializeView(JSON.parse(JSON.stringify(open)))).toBe(svg);
      expect(svg).not.toMatch(/NaN|Infinity|undefined|<foreignObject/);
      const nodes = flat(open.root);
      for (const label of nodes.filter(n => n.attrs["data-label"])) {
        expect(Number(label.attrs["font-size"]) * open.maxDisplayScale).toBeGreaterThanOrEqual(11);
      }
      const expected = fixture.graph.cards;
      const ids = nodes.filter(n => n.attrs["data-card"]).map(n => n.attrs["data-card"]);
      expect(ids.sort()).toEqual(expected.map(c => c.id).sort());
      const parents = new Set(expected.map(c => c.parent));
      const foldable = fixture.layout === "tree" ? [] : expected.filter(c => parents.has(c.id) || c.type === "entity").map(c => c.id);
      expect([...open.containers].sort()).toEqual(foldable.sort());
      const toggles = nodes.filter(n => n.attrs["data-toggle"]);
      expect(toggles).toHaveLength(foldable.length);
      for (const toggle of toggles) {
        expect(toggle.attrs).toMatchObject({ role: "button", tabindex: 0, "aria-expanded": "true" });
        expect(toggle.children?.find(child => child.attrs.class === "hit")).toMatchObject({ tag: "rect" });
      }
      for (const id of open.containers) {
        const folded = await draw([id]);
        expect(folded.facts.boxes.find(b => b.id === id)).toMatchObject({ folded: true, toggle: true });
        expect(folded.facts.boxes.some(b => b.parents.includes(id))).toBe(false);
        expect(serializeView(folded)).not.toBe(svg);
      }
      expect(serializeView(await draw([]))).toBe(svg); // Determinism. The DOM round trip runs in sweep.mjs.
    });
  }
});

it("lets each view choose the notation of the same process", async () => {
  const document = processStageFixture6(), before = JSON.stringify(document);
  const simple = await planView({ document }, options);
  expect(simple.containers).toHaveLength(5);
  expect(serializeView(simple)).toContain('rx="14"');
  expect(serializeView(await planView({ document }, { ...options, notation: "atlas" }))).not.toContain('rx="14"');
  expect(JSON.stringify(document)).toBe(before);
});

it("applies host overrides to generated gateway, type, legend and field labels", async () => {
  const graph: Graph = { cards: [
    { id: "g", type: "choice", title: "" }, { id: "task", type: "task", title: "A" },
    { id: "service", type: "component", title: "B" },
  ], links: [], legend: [] };
  const simple = await planView(graph, { ...options, notation: "simple", labels: { gatewayNames: { choice: "Wahl" } } });
  expect(serializeView(simple)).toContain("Wahl");
  const archimate = await planView(graph, { ...options, notation: "archimate", labels: {
    archimateElementTypes: { "business-process": "Aufgabe" }, layerNames: { application: "Anwendung" },
  } });
  expect(serializeView(archimate)).toMatch(/Aufgabe/i);
  expect(serializeView(archimate)).toContain("Anwendung");
  const erd = viewFixtures.find(f => f.layout === "erd")!;
  const table = await planView(erd.graph, { ...options, layout: "erd", collapsed: ["t-client"], labels: { fieldCount: n => `${n} Felder` } });
  expect(serializeView(table)).toMatch(/\d+ Felder/);
});

it.each([["sequence@1", "participant"], ["state@1", "state"]] as const)("measures %s titles as simple boxes", async (profile, type) => {
  const id = entityRef("one");
  const document = {
    ...createDocument({ documentId: documentRef("one"), profileRefs: [] }), profileRefs: [profile],
    entities: { [id]: { id, type, profile, attributes: { name: text("Alice & Bob") } } },
  } as unknown as SemanticDocument;
  const result = await planView({ document }, { ...options, notation: "simple" });
  expect(result.facts.boxes[0]?.rect).toMatchObject({ width: 288, height: 162 });
  expect(serializeView(result)).toContain("Alice &amp; Bob");
});

it("uses the existing localized fold labels, merges redirected links and never folds a leaf", async () => {
  const graph: Graph = { cards: [
    { id: "p", title: "A", type: "zone" }, { id: "a", parent: "p", title: "<B>", type: "task" },
    { id: "b", parent: "p", title: "C", type: "task" }, { id: "c", title: "D", type: "task" },
  ], links: ["a","b"].map(from => ({ id: from, from, to: "c", type: "flow" })) };
  const draw = (locale: string) => planView(graph, { ...options, notation: "simple", collapsed: ["p","c"], locale });
  expect(serializeView(await planView(graph, { ...options, notation: "simple" }))).toContain("&lt;B&gt;");
  expect(serializeView(await draw("fr-CA"))).toContain("Déplier A");
  const english = await draw("en");
  expect(serializeView(english)).toContain("Expand A");
  expect(english.containers).toEqual(["p"]);
  expect(english.facts.links).toHaveLength(1);
  expect(english.facts.links[0]?.label?.text).toBe("2 links");
  const custom = await planView(graph, { ...options, notation: "simple", collapsed: ["p"], labels: { linkCount: "{n} Wege" } });
  expect(custom.facts.links[0]?.label?.text).toBe("2 Wege");
});

it.each([
  ["sequence@1", "simple", "sequence"], ["erd@1", "atlas", "erd"],
  ["generic@2", "atlas", "architecture"], ["archimate@2", "archimate", "architecture"],
] as const)("uses the documented defaults for %s", async (profile, notation, layout) => {
  const id = entityRef("one");
  const document = {
    ...createDocument({ documentId: documentRef("one"), profileRefs: [] }), profileRefs: [profile],
    entities: { [id]: { id, type: profile === "sequence@1" ? "participant" : "business-object", profile, attributes: { name: text("A") } } },
  } as unknown as SemanticDocument;
  const automatic = await planView({ document }, options);
  expect(automatic.facts.boxes).toHaveLength(1);
  expect(automatic).toEqual(await planView({ document }, { ...options, notation, layout }));
});

it("keeps arbitrary SVG style declarations in JSX, including custom properties and data URLs", async () => {
  const { jsxStyle } = await import("../../src/views/host.js");
  expect(jsxStyle('text-transform:none; stroke-width: 1.75; --paint-Base: url("data:image/svg+xml;a:b"); fill:var(--paint-Base)'))
    .toEqual({ textTransform: "none", strokeWidth: "1.75", "--paint-Base": 'url("data:image/svg+xml;a:b")', fill: "var(--paint-Base)" });
});

for (const notation of ["atlas", "archimate"] as const) {
  it(notation + " keeps phone legend rows out of the drawing and in the exported SVG", async () => {
    const graph: Graph = { cards: [
      { id: "a", title: "Office", type: "business-actor" },
      { id: "b", title: "Site", type: "application-component" },
    ], links: [], legend: [{ label: "Site", tone: "category1" }] };
    const phone = await planView(graph, { ...options, notation, containerWidth: 390 });
    const bare = await planView({ cards: graph.cards, links: [] }, { ...options, notation, containerWidth: 390 });
    expect([phone.width, phone.height]).toEqual([bare.width, bare.height]);
    expect(flat(phone.root).some(s => s.attrs["data-guide"] === "legend")).toBe(false);
    expect(serializeView(phone)).toContain('data-guide="legend"');
    const wide = await planView(graph, { ...options, notation, containerWidth: 1440 });
    expect(flat(wide.root).some(s => s.attrs["data-guide"] === "legend")).toBe(true);
  });
}
