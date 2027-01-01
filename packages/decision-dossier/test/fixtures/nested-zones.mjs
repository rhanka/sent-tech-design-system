import { hashContent } from "@sentropic/diagram-core";
import example from "../../example/greenhouse.json" with { type: "json" };
import nativeDiagram from "./native-diagram.json" with { type: "json" };

/** A drawing of folded zones. `zones` maps each zone to the cards or zones it holds. */
function zonedDrawing(id, profile, zones, links, { subtitles = {}, grids } = {}) {
  const visual = { ...structuredClone(nativeDiagram), id };
  const { scene } = visual;
  const archimate = profile === "archimate@2";
  const ref = name => "entity:" + name;
  const title = name => name[0].toUpperCase() + name.slice(1).replaceAll("-", " ");
  const held = new Set(Object.values(zones).flat());
  const entity = (name, type, attributes) => [ref(name), { id: ref(name), profile, type,
    attributes: { name: { kind: "text", value: title(name) }, ...attributes } }];
  scene.profileRefs = [profile];
  scene.entities = Object.fromEntries([...new Set([...Object.keys(zones), ...held])].map(name => name in zones
    ? entity(name, archimate ? "grouping" : "container", archimate && { aspect: { kind: "enum", value: "composite" } })
    : entity(name, archimate ? "application-component" : "node",
      archimate && { layer: { kind: "enum", value: "application" }, aspect: { kind: "enum", value: "active" } })));
  const relation = (key, type, attributes, roles) => ["relation:" + key, { id: "relation:" + key, profile, type, attributes,
    endpoints: Object.entries(roles).map(([role, name]) => ({ role, target: ref(name) })) }];
  scene.relations = Object.fromEntries([
    ...Object.entries(zones).flatMap(([parent, children]) => children.map(child =>
      relation("holds-" + child, archimate ? "groupingContainment" : "contains", {}, { parent, child }))),
    ...links.map(([source, target, label], index) => relation("link-" + index, archimate ? "association" : "link",
      archimate ? { directed: { kind: "boolean", value: true } } : { label: { kind: "text", value: label } }, { source, target })),
  ]);
  const extension = (namespace, value) => {
    const source = JSON.stringify(value);
    return { ...structuredClone(nativeDiagram.scene.extensions[0]), namespace, source, contentHash: hashContent(source) };
  };
  scene.extensions = [extension("sentropic:diagram-presentation", {
    anatomy: archimate ? "v2" : "v1",
    entities: Object.fromEntries(Object.keys(scene.entities).map(key => {
      const name = key.slice("entity:".length);
      const text = { kicker: name in zones ? "Place" : "Tool", title: title(name) };
      if (subtitles[name]) text.subtitle = subtitles[name];
      else text.body = "Checked every spring, repaired in the autumn";
      return [key, { form: name in zones ? "container" : "card", text }];
    })),
    ...(archimate && { relations: Object.fromEntries(links.map(([, , label], index) => ["occurrence:r.link-" + index, { label }])) }),
  })];
  if (grids) scene.extensions.push(extension("sentropic:ds-layout-hints", { vocabulary: "ds-layout-hints@2", mode: "stage-columns", grids }));
  if (archimate) {
    const row = (items, index) => ({ id: "r" + index, items: items.map(ref) });
    const roots = Object.keys(zones).filter(name => !held.has(name));
    scene.extensions.push(extension("sentropic:ds-layout-hints", {
      vocabulary: "ds-layout-hints@2", mode: "stage-columns", rootOrder: roots.map(ref),
      grids: {
        root: { transverse_bands: roots.map((name, index) => row([name], index)) },
        ...Object.fromEntries(Object.entries(zones).map(([name, items]) => [ref(name), { transverse_bands: [row(items, 0)] }])),
      },
    }));
  }
  visual.collapsed = Object.keys(zones).map(name => "occurrence:e." + name);
  return visual;
}

const places = [{
  shed: ["spade", "fork", "rake", "hoe"], greenhouse: ["tomatoes", "nursery", "peppers"], nursery: ["trays", "lamps", "labels"],
  yard: ["cart", "crates", "scales"], cellar: ["apples", "roots", "jars", "cider"], orchard: ["pears", "plums", "ladder"],
}, [
  ["shed", "greenhouse", "Tools each morning"], ["greenhouse", "yard", "Harvest of the day"], ["yard", "cellar", "Full crates"],
  ["orchard", "yard", "Picked fruit"], ["cellar", "shed", "Empty jars"], ["trays", "peppers", "Seedlings"],
  ["lamps", "tomatoes", "Light"], ["crates", "apples", "Sorted apples"], ["ladder", "rake", "Returned at night"],
]];

/** Two places above and three below, in an authored grid. */
const step = (from, to) => ({ column: "s" + from, ...(to && { to_column: "s" + to, justify: "end" }) });
const stagedGrid = { root: {
  stage_columns: Array.from({ length: 10 }, (_, index) => "s" + (index + 1)),
  transverse_bands: [{ id: "top", items: ["entity:shed", "entity:greenhouse"] }, { id: "low", items: ["entity:cellar", "entity:yard", "entity:orchard"] }],
  cells: { "entity:shed": step(1), "entity:greenhouse": step(2, 5), "entity:cellar": step(1), "entity:yard": step(2, 5), "entity:orchard": step(6, 10) },
} };

/** A map of nested places, the same map with its places set by the author, and an ArchiMate sheet of five zones, every zone folded. */
export function nestedZones() {
  const input = structuredClone(example);
  input.root.document.context.visuals = [
    zonedDrawing("garden-map", "generic@2", ...places),
    zonedDrawing("garden-places", "generic@2", ...places, { grids: stagedGrid }),
    zonedDrawing("garden-sheet", "archimate@2", {
      sensing: ["gauge", "probe"], control: ["clock", "valve"], record: ["journal", "archive"], display: ["screen", "alarm"], care: ["planner", "stock"],
    }, [
      ["gauge", "clock", "informs"], ["clock", "valve", "opens"], ["valve", "journal", "writes to"], ["journal", "archive", "moves to"],
      ["journal", "screen", "feeds"], ["probe", "alarm", "triggers"], ["planner", "stock", "counts"],
    ], { subtitles: { sensing: "Read every minute", control: "Changed by the gardener", record: "Kept for ten years", display: "Seen from the gate", care: "Reviewed each week" } }),
  ];
  return input;
}
