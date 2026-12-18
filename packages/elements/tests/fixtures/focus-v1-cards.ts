// A small public library with three zones, so the phone layout restacks the grid.
export const body = "Verify the requested collection and record the scheduled pickup";
export const origin = "Source · Library operations register";

function extension(name: string, value: unknown) {
  const source = JSON.stringify(value);
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(source)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return {
    namespace: `sentropic:${name}`, schemaVersion: "2", scope: { kind: "document" }, validation: "validated",
    contentHash: `fnv1a64:${hash.toString(16).padStart(16, "0")}`, source,
  };
}

export function libraryScene(footer?: string, description = body) {
  const desks = ["Loans", "Returns", "Archives"];
  const entities: Record<string, unknown> = {};
  const relations: Record<string, unknown> = {};
  const entries: Record<string, unknown> = {};
  const columns = desks.map((_, i) => `c${i}`);
  const roots = desks.map(name => `entity:${name}`);
  for (const [i, name] of desks.entries()) {
    const parent = roots[i]!;
    const child = `${parent}.desk`;
    for (const [id, title] of [[parent, name], [child, "Service desk"]] as const) {
      entities[id] = {
        id, profile: "archimate@2", type: id === parent ? "grouping" : "business-actor",
        attributes: id === parent ? { name: { kind: "text", value: title }, aspect: { kind: "enum", value: "composite" } } : {
          name: { kind: "text", value: title }, layer: { kind: "enum", value: "business" },
          aspect: { kind: "enum", value: "active" },
        },
      };
      entries[id] = id === parent
        ? { form: "container", text: { kicker: "Library", title, subtitle: "Opening hours" } }
        : { form: "card", text: { kicker: "Staff", title, body: description, footer } };
    }
    const id = `relation:in.${name}`;
    relations[id] = {
      id, profile: "archimate@2", type: "groupingContainment", attributes: {},
      endpoints: [{ role: "parent", target: parent }, { role: "child", target: child }],
    };
  }
  return {
    documentId: "document:library", schemaVersion: { major: 1, minor: 1 }, revision: 0,
    profileRefs: ["archimate@2"], entities, relations, typeDefinitions: {}, ports: {}, resources: {},
    extensions: [
      extension("diagram-presentation", { anatomy: "v1", entities: entries }),
      extension("ds-layout-hints", {
        vocabulary: "ds-layout-hints@2", mode: "stage-columns",
        grids: { root: {
          stage_columns: columns, transverse_bands: [{ id: "desks", items: roots }],
          cells: Object.fromEntries(roots.map((id, i) => [id, { column: columns[i] }])),
        } },
      }),
    ],
  };
}

export const twoLineOrigin = "Source · Central library operations and circulation register";

export function genericDeskScene() {
  const id = "entity:desk";
  return {
    documentId: "document:desk", schemaVersion: { major: 1, minor: 1 }, revision: 0,
    profileRefs: ["generic@2"], relations: {}, typeDefinitions: {}, ports: {}, resources: {},
    entities: {
      [id]: { id, profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Service desk" } } },
    },
    extensions: [extension("diagram-presentation", {
      anatomy: "v1",
      entities: { [id]: { form: "card", text: { kicker: "Staff", body: "Record pickup", footer: twoLineOrigin } } },
    })],
  };
}
