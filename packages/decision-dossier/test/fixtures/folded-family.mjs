import { hashContent } from "@sentropic/diagram-core";
import example from "../../example/greenhouse.json" with { type: "json" };
import nativeDiagram from "./native-diagram.json" with { type: "json" };

/** A dossier whose only context drawing holds one zone per title. `collapsed` folds them all. */
export function foldedFamily(titles, { collapsed = true, profileRefs = ["generic@2"], id = nativeDiagram.id } = {}) {
  const visual = { ...structuredClone(nativeDiagram), id };
  const { scene } = visual;
  scene.profileRefs = profileRefs;
  scene.entities = {};
  scene.relations = {};
  const entities = {};
  titles.forEach((title, index) => {
    const zone = "entity:zone" + index, leaf = "entity:leaf" + index, relation = "relation:holds" + index;
    const entity = (id, type) => ({ id, profile: "generic@2", type, attributes: { name: { kind: "text", value: id } } });
    scene.entities[zone] = entity(zone, "container");
    scene.entities[leaf] = entity(leaf, "node");
    scene.relations[relation] = { id: relation, profile: "generic@2", type: "contains", attributes: {},
      endpoints: [{ role: "parent", target: zone }, { role: "child", target: leaf }] };
    entities[zone] = { form: "container", text: { kicker: "Store", title, body: "Pots, seeds and hand tools", footer: "2 tools" } };
    entities[leaf] = { form: "card", text: { title: "Tool" } };
  });
  const source = JSON.stringify({ anatomy: "v1", entities });
  scene.extensions = [{ ...scene.extensions[0], source, contentHash: hashContent(source) }];
  if (collapsed) visual.collapsed = titles.map((_, index) => "occurrence:e.zone" + index);
  const input = structuredClone(example);
  input.root.document.context.visuals = [visual];
  return input;
}

/** Four folded zones, one with a long description, one with four cards, beside two short cards. */
export function unevenFamily(id) {
  const input = foldedFamily(["Shed", "Greenhouse workshop", "Barn", "Cellar"], { id });
  const { scene } = input.root.document.context.visuals[0];
  const entities = {};
  for (const [name, text] of [
    ["shelf", { kicker: "Cellar", title: "Seed shelf", body: "Labelled by year" }],
    ["rack", { kicker: "Cellar", title: "Tool rack", body: "Spades and forks" }],
    ["crate", { kicker: "Cellar", title: "Crates", body: "Apples and roots" }],
    ["pump", { kicker: "Yard", title: "Pump", body: "Well water" }],
    ["tank", { kicker: "Yard", title: "Rain tank", body: "Roof water", footer: "900 litres" }],
  ]) {
    const entity = "entity:" + name;
    scene.entities[entity] = { id: entity, profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: text.title } } };
    entities[entity] = { form: "card", text };
    if (text.kicker !== "Cellar") continue;
    const relation = "relation:holds-" + name;
    scene.relations[relation] = { id: relation, profile: "generic@2", type: "contains", attributes: {},
      endpoints: [{ role: "parent", target: "entity:zone3" }, { role: "child", target: entity }] };
  }
  const stored = JSON.parse(scene.extensions[0].source);
  stored.entities["entity:zone0"].text.body = "Pots, seeds, hand tools, garden hoses, spare handles and the winter covers of the beds";
  const source = JSON.stringify({ anatomy: "v2", entities: { ...stored.entities, ...entities } });
  scene.extensions = [{ ...scene.extensions[0], source, contentHash: hashContent(source) }];
  return input;
}
