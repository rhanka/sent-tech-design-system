import { expect, it } from "vitest";
import { createDocument, createView, documentRef, entityRef, occurrenceRef, viewRef, type Entity, type EntityOccurrence } from "@sentropic/diagram-core";
import { planView, viewNotations, type Graph, type Link, type Shape, type ViewPlan } from "../../src/views/index.js";
import { DiagramViewHost } from "../../src/views/host.js";
import { headBounds, overlaps } from "../../src/views/links.js";
import { viewFixtures } from "../../src/views/fixtures/index.js";

const options = { title: "Library", prefix: "visual-" };
const children = (node: Shape): readonly Shape[] => node.children ?? [];
const descendants = (node: Shape): Shape[] => [node, ...children(node).flatMap(descendants)];
const find = (plan: ViewPlan, attr: string, value: string) => children(plan.root).find(node => node.attrs[attr] === value)!;
const head = (plan: ViewPlan, id: string) => find(plan, "data-head", id);
const titleSizes = (plan: ViewPlan, id: string) => descendants(find(plan, "data-card", id))
  .filter(node => node.attrs["data-slot"] === "title").map(node => node.attrs["font-size"]);

it("keeps class separators out of the header and paints the declared relation ends", async () => {
  const types = ["generalization", "composition", "aggregation", "dependency", "realization"] as const;
  for (const notation of viewNotations("class")) for (const type of types) {
    const link: Link = { id: "relation", from: "sub", to: "super", type };
    const scene: Graph = {
      cards: [{ id: "super", type: "class", title: "Ouvrage", rank: 0, rows: [{ name: "titre", type: "Texte" }] },
        { id: "sub", type: "class", title: "Livre audio", rank: 1, rows: [{ name: "durée" }] }],
      links: [link],
    };
    const plan = await planView(scene, { ...options, locale: "fr", layout: "class", notation });
    const shapes = children(find(plan, "data-card", "super"));
    const separators = shapes.filter(s => s.tag === "line" || s.tag === "path" && /^M0 [0-9.]+H/.test(String(s.attrs.d)));
    expect(separators).toHaveLength(1);
    const title = shapes.find(s => s.attrs["data-slot"] === "title")!;
    expect(Number(separators[0]!.attrs.y1)).toBeGreaterThan(Number(title.attrs.y) + 6);
    const marker = children(head(plan, link.id))[0]!;
    const diamond = type === "composition" || type === "aggregation";
    const endpoint = diamond ? plan.facts.links[0]!.points[0]! : plan.facts.links[0]!.points.at(-1)!;
    expect(headBounds(marker).some(box => overlaps(box, { ...endpoint, width: 0, height: 0 }, 4))).toBe(true);
    const d = String(marker.attrs.d);
    expect(d.endsWith("Z")).toBe(type !== "dependency");
    expect(d.match(/L/g)).toHaveLength(diamond ? 3 : 2);
    expect(marker.attrs.fill === marker.attrs.stroke).toBe(type === "composition");
    expect(!!children(find(plan, "data-link", link.id))[0]!.attrs["stroke-dasharray"])
      .toBe(type === "dependency" || type === "realization");
  }
});

it("separates BPMN message endpoints at both pools and preserves the sequence markers", async () => {
  const scene: Graph = {
    cards: [
      { id: "reader", type: "pool", title: "Lectrice" }, { id: "house", type: "pool", title: "Bibliothèque" },
      { id: "ask", parent: "reader", type: "task", title: "Demande" }, { id: "take", parent: "reader", type: "task", title: "Retrait" },
      { id: "receive", parent: "house", type: "task", title: "Réception" }, { id: "ready", parent: "house", type: "task", title: "Prêt" },
    ],
    links: [
      { id: "request", from: "ask", to: "receive", type: "message", label: "demande" },
      { id: "reply", from: "ready", to: "take", type: "message", label: "livre" },
      { id: "next", from: "receive", to: "ready", type: "flow" },
    ],
  };
  for (const collapsed of [[], ["reader"], ["house"], ["reader", "house"]]) {
    const plan = await planView(scene, { ...options, notation: "bpmn", layout: "workflow", collapsed });
    const marks = children(plan.root).filter(node => node.attrs["data-head"] !== undefined).flatMap(node => children(node));
    const boxes = marks.flatMap(mark => headBounds(mark));
    for (const [index, box] of boxes.entries()) for (const other of boxes.slice(index + 1)) {
      expect(overlaps(box, other), JSON.stringify({ collapsed, box, other, links: plan.facts.links })).toBe(false);
    }
    for (const id of ["request", "reply"]) expect(children(head(plan, id)).map(s => s.tag)).toEqual(["circle", "path"]);
    if (!collapsed.includes("house")) expect(children(head(plan, "next")).map(s => s.tag)).toEqual(["path"]);
  }
});

it("reserves the ArchiMate header inset for wrapped type labels without reducing the role size", async () => {
  for (const [layout, type] of [["workflow", "task"], ["dataflow", "component"], ["dataflow", "store"]] as const) {
    const scene = { cards: [{ id: "step", type, title: "Livre" }], links: [] };
    const plan = await planView(scene, { ...options, locale: "fr", notation: "archimate", layout });
    const shapes = children(find(plan, "data-card", "step"));
    const kickers = shapes.filter(s => s.attrs["data-slot"] === "kicker");
    expect(kickers).toHaveLength(2);
    expect(kickers.map(s => s.attrs["font-size"])).toEqual([18, 18]);
    expect(Number(kickers[0]!.attrs.y) - 16.3).toBeGreaterThanOrEqual(10);
    const last = kickers.at(-1)!;
    const title = shapes.find(s => s.attrs["data-slot"] === "title")!;
    expect(Number(title.attrs.y) - Number(title.attrs["font-size"])).toBeGreaterThan(Number(last.attrs.y));
    expect(Number(title.attrs["font-size"])).toBe(26);
  }
});

it("numbers and displays table fields in source ordinal order", async () => {
  const entity = "entity:reader";
  const fields = ["surname", "id", "email"];
  const entities = { [entity]: { attributes: { name: { kind: "text", value: "Lecteur" } } } };
  const ports = Object.fromEntries(fields.map((name, ordinal) => {
    const id = "port:reader." + name;
    return [id, { id, owner: entity, name, attributes: {
      ordinal: { kind: "number", value: ordinal }, ...(ordinal === 1 && { pk: { kind: "boolean", value: true } }),
    } }];
  }));
  const scene = { cards: [{ id: "reader", type: "entity", title: "Lecteur", pins: { document: { entities, ports }, entity } }], links: [] };
  for (const notation of viewNotations("erd")) {
    const plan = await planView(scene, { ...options, notation, layout: "erd" });
    const rows = descendants(find(plan, "data-card", "reader")).filter(row => row.attrs["data-erd-field"]);
    expect(rows.map(row => row.attrs["data-erd-field"])).toEqual(fields.map(name => "port:reader." + name));
    expect(rows.map(row => row.attrs["data-erd-identifier"])).toEqual(["F1", "F2", "F3"]);
  }
});

it("leaves room for distinct crow's feet at a folded table", async () => {
  const { graph } = viewFixtures.find(f => f.id === "erd")!;
  for (const notation of viewNotations("erd")) {
    const plan = await planView(graph, { ...options, locale: "fr", notation, layout: "erd", collapsed: ["t-commande"] });
    const left = headBounds(head(plan, "r-commande-paiement"));
    const right = headBounds(head(plan, "r-commande-ligne"));
    expect(left.some(a => right.some(b => overlaps(a, b)))).toBe(false);
  }
});

it("gives Atlas sequence actors the person glyph and leaves unknown kinds unmarked", async () => {
  const scene = { cards: ["actor", "person", "task"].map(type => ({ id: type, type, title: type })), links: [] };
  const plan = await planView(scene, { ...options, layout: "sequence", notation: "atlas" });
  for (const id of ["actor", "person"]) {
    expect(descendants(find(plan, "data-card", id)).find(shape => shape.attrs["data-icon"])?.attrs["data-icon"]).toBe("user");
  }
  expect(descendants(find(plan, "data-card", "task")).some(shape => shape.attrs["data-icon"])).toBe(false);
});

it("uses the same locale clock for timeline axis ticks and cards", async () => {
  const scene: Graph = {
    cards: [{ id: "opening", type: "milestone", title: "Opening", start: 0, when: "9 h" },
      { id: "talk", type: "milestone", title: "Talk", start: 60, when: "10 h" }],
    links: [], axis: { base: 540, unit: "clock" },
  };
  for (const notation of viewNotations("timeline")) for (const [locale, time] of [["en", "9:00 AM"], ["fr", "9:00"], ["fr-CA", "9 H 00"]] as const) {
    const plan = await planView(scene, { ...options, notation, layout: "timeline", locale });
    expect(descendants(find(plan, "data-card", "opening")).find(s => s.attrs["data-slot"] === "kicker")?.content).toBe(time);
    expect(children(plan.root).some(s => s.attrs["data-guide"] === "text" && s.content === time)).toBe(true);
  }
});

it("uses semantic surface and text tokens for Simple and Atlas link labels", async () => {
  const scene = { cards: [{ id: "a", type: "node", title: "A" }, { id: "b", type: "node", title: "B" }],
    links: [{ id: "ab", from: "a", to: "b", type: "link", label: "Livres" }] };
  for (const notation of ["simple", "atlas"] as const) {
    const plan = await planView(scene, { ...options, notation });
    const label = children(find(plan, "data-label", "ab"));
    expect(label.find(s => s.tag === "rect")?.attrs.fill).toMatch(/var\(--st-semantic-surface-default/);
    expect(find(plan, "data-label", "ab").attrs.fill).toMatch(/var\(--st-semantic-text-primary/);
  }
});

it("uses the same title size on sibling retained cards at phone width and in static SVG", async () => {
  for (const notation of ["atlas", "archimate"] as const) {
    const archimate = notation === "archimate", profile = archimate ? "archimate@2" : "generic@2";
    const documentId = documentRef("library"), viewId = viewRef("publishing");
    const entities: Record<string, Entity> = {}, entityOccurrences: Record<string, EntityOccurrence> = {};
    const ids = ["Bibliothèque", "Éditeur", "Archives"].map((title, index) => {
      const entity = entityRef("leaf-" + index), id = occurrenceRef("leaf-" + index);
      entities[entity] = { id: entity, profile, type: archimate ? "business-actor" : "node",
        attributes: { name: { kind: "text", value: title } } };
      entityOccurrences[id] = { id, entity, geometry: { x: 40 + 520 * index, y: 60, width: archimate ? 276 : 352, height: 154 } };
      return id;
    });
    const scene = {
      document: { ...createDocument({ documentId, profileRefs: [profile] }), entities },
      view: { ...createView({ viewId, semanticDocumentId: documentId }), entityOccurrences },
      authored: {},
    };
    const props = { ...options, scene, notation, locale: "fr" };
    const host = new DiagramViewHost(() => {});
    const surface = { clientWidth: 366, clientHeight: 320, scrollLeft: 0, scrollTop: 0,
      setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false, style: { setProperty() {} } };
    host.commit(host.render(props), surface, () => {});
    const live = host.render(props).plan!;
    const svg = await planView(scene, { ...options, notation, locale: "fr", containerWidth: 366 });
    const sizes = ids.flatMap(id => titleSizes(live, id));
    expect(sizes.length).toBeGreaterThan(1);
    expect(new Set(sizes).size).toBe(1);
    expect(sizes).toEqual(ids.flatMap(id => titleSizes(svg, id)));
    const desktop = await planView(scene, { ...options, notation, locale: "fr", containerWidth: 1440 });
    expect(Number(sizes[0])).toBeGreaterThan(Number(titleSizes(desktop, ids[0]!)[0]));
    host.command(surface, "actual");
    expect(ids.flatMap(id => titleSizes(host.render(props).plan!, id))).toEqual(ids.flatMap(id => titleSizes(desktop, id)));
  }
});

it("offers Fold all only when the drawing can fold, and omits it from flat views", () => {
  const host = new DiagramViewHost(() => {});
  for (const layout of ["sequence", "lifecycle", "class", "tree", "workflow"] as const) {
    const scene = viewFixtures.find(f => f.layout === layout)!.graph;
    const frame = host.render({ ...options, scene, layout });
    expect(frame.error).toBeUndefined();
    expect(frame.controls.some(control => control.action === "fold")).toBe(layout === "workflow");
  }
  const layout = "workflow";
  const scene = viewFixtures.find(f => f.layout === layout)!.graph;
  let folded: readonly string[] | undefined;
  const frame = host.render({ ...options, scene, layout, collapsed: ["stale"], onCollapsedChange: ids => { folded = ids; } });
  const surface = { clientWidth: 800, clientHeight: 480, scrollLeft: 0, scrollTop: 0,
    setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false, style: { setProperty() {} } };
  host.commit(frame, surface, () => {});
  host.command(surface, "fold");
  expect(folded).toEqual(frame.plan!.containers);
});
