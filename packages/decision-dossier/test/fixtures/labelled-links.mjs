import { hashContent } from "@sentropic/diagram-core";
import example from "../../example/greenhouse.json" with { type: "json" };
import nativeDiagram from "./native-diagram.json" with { type: "json" };

/** One context drawing of cards and labelled links, with no layout instruction. */
function linkedDrawing(id, profile, cards, links) {
  const visual = { ...structuredClone(nativeDiagram), id };
  const { scene } = visual;
  const archimate = profile === "archimate@2";
  scene.profileRefs = [profile];
  scene.entities = Object.fromEntries(cards.map(([name, title]) => ["entity:" + name, {
    id: "entity:" + name, profile, type: archimate ? "application-component" : "node",
    attributes: { name: { kind: "text", value: title },
      ...(archimate && { layer: { kind: "enum", value: "application" }, aspect: { kind: "enum", value: "active" } }) },
  }]));
  scene.relations = Object.fromEntries(links.map(([from, to, label], index) => ["relation:r" + index, {
    id: "relation:r" + index, profile, type: archimate ? "association" : "link",
    attributes: archimate ? { directed: { kind: "boolean", value: true } } : { label: { kind: "text", value: label } },
    endpoints: [{ role: "source", target: "entity:" + from }, { role: "target", target: "entity:" + to }],
  }]));
  const source = JSON.stringify({
    anatomy: archimate ? "v2" : "v1",
    entities: Object.fromEntries(cards.map(([name, title, body]) => ["entity:" + name, { form: "card", text: { kicker: "Garden", title, body } }])),
    ...(archimate && { relations: Object.fromEntries(links.map(([, , label], index) => ["occurrence:r.r" + index, { label }])) }),
  });
  scene.extensions = [{ ...scene.extensions[0], source, contentHash: hashContent(source) }];
  return visual;
}

/** Adds the author's rows, and columns if any. */
function withGrid(scene, root) {
  const source = JSON.stringify({ vocabulary: "ds-layout-hints@2", mode: "stage-columns", grids: { root } });
  scene.extensions.push({ namespace: "sentropic:ds-layout-hints", schemaVersion: "2", scope: { kind: "document" },
    validation: "validated", source, contentHash: hashContent(source) });
}

/**
 * The same drawing, its cards placed by the author in a grid with ten stages:
 * two cards above, three below, the last one further right.
 */
function withPlaces(visual, id) {
  const drawing = { ...structuredClone(visual), id };
  const step = (from, to) => ({ column: "s" + from, ...(to && { to_column: "s" + to, justify: "end" }) });
  withGrid(drawing.scene, {
    stage_columns: Array.from({ length: 10 }, (_, index) => "s" + (index + 1)),
    transverse_bands: [{ id: "top", items: ["entity:shed", "entity:house"] }, { id: "low", items: ["entity:tank", "entity:yard", "entity:store"] }],
    cells: { "entity:shed": step(1), "entity:house": step(2, 5), "entity:tank": step(1), "entity:yard": step(2, 5), "entity:store": step(6, 10) },
  });
  return drawing;
}

/** Adds an ArchiMate grouping. */
function withZone(drawing, name, text) {
  const { scene } = drawing;
  scene.entities["entity:" + name] = { id: "entity:" + name, profile: "archimate@2", type: "grouping", attributes: { name: { kind: "text", value: text.title } } };
  const presentation = JSON.parse(scene.extensions[0].source);
  presentation.entities["entity:" + name] = { form: "container", text: { kicker: "Zone", ...text } };
  const source = JSON.stringify(presentation);
  scene.extensions[0] = { ...scene.extensions[0], source, contentHash: hashContent(source) };
  return drawing;
}

/** Puts the first component in a grouping, beside the second and above the third. */
function inZone(drawing, [inside, beside, below]) {
  const { scene } = withZone(drawing, "zone", { title: "Sensors" });
  scene.relations["relation:zone"] = { id: "relation:zone", profile: "archimate@2", type: "groupingContainment", attributes: {},
    endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:" + inside }] };
  withGrid(scene, { transverse_bands: [{ id: "top", items: ["entity:zone", "entity:" + beside] }, { id: "low", items: ["entity:" + below] }] });
  return drawing;
}

/** Long labels between five places, and short ones between six components. */
export function labelledLinks() {
  const input = structuredClone(example);
  input.root.document.context.visuals = [
    linkedDrawing("garden-places", "generic@2", [
      ["shed", "Potting shed", "Pots, seeds and hand tools"], ["house", "Greenhouse", "Tomatoes and peppers"],
      ["tank", "Rain tank", "Water from the roof"], ["yard", "Yard", "Carts and crates"], ["store", "Cold store", "Apples and roots"],
    ], [
      ["shed", "house", "Seedlings in trays"], ["tank", "house", "Water by gravity"], ["house", "shed", "Empty pots"],
      ["yard", "store", "Crates of apples"], ["house", "yard", "Harvest of the day"], ["shed", "tank", "Gauge readings and alarms"],
    ]),
    linkedDrawing("garden-software", "archimate@2", [
      ["gauge", "Gauge"], ["valve", "Valve"], ["journal", "Journal"], ["alarm", "Alarm"], ["screen", "Screen"], ["clock", "Clock"],
    ], [
      ["gauge", "journal", "writes to"], ["journal", "screen", "feeds"], ["clock", "valve", "opens"],
      ["gauge", "alarm", "triggers"], ["alarm", "screen", "shows on"],
    ]),
  ];
  input.root.document.context.visuals.push(withPlaces(input.root.document.context.visuals[0], "garden-staged"),
    inZone(linkedDrawing("garden-zone", "archimate@2", [["gauge", "Gauge"], ["screen", "Screen"], ["valve", "Valve"]],
      [["gauge", "screen", "shows on"], ["valve", "gauge", "feeds"]]), ["gauge", "screen", "valve"]),
    withZone(linkedDrawing("garden-spare", "archimate@2", [["gauge", "Gauge"], ["screen", "Screen"], ["valve", "Valve"]],
      [["gauge", "screen", "shows on"]]), "spare", { title: "Spares", body: "Nothing in stock" }));
  return input;
}
