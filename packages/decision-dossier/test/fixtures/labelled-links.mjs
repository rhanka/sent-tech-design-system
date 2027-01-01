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
  return input;
}
