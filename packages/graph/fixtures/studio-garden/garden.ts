import type {
  Decision, Evidence, LocalAssertion, LocalGroup, LocalLink, LocalObject,
  LocalStudioData, ObjectId, Precision, StudioConfig,
} from "../../src/studio/navigator/index.js";

const catalogue = {
  valve: ["Vanne", "Vannes", "Valve", "Valves", 140],
  pump: ["Pompe", "Pompes", "Pump", "Pumps", 12],
  sensor: ["Capteur", "Capteurs", "Sensor", "Sensors", 180],
  cabinet: ["Coffret", "Coffrets", "Cabinet", "Cabinets", 24],
  cable: ["Câble", "Câbles", "Cable", "Cables", 260],
  path: ["Chemin", "Chemins", "Route", "Routes", 30],
  program: ["Programme", "Programmes", "Program", "Programs", 40],
  sector: ["Secteur", "Secteurs", "Sector", "Sectors", 8],
  requirement: ["Exigence", "Exigences", "Requirement", "Requirements", 90],
  rule: ["Règle", "Règles", "Rule", "Rules", 40],
  reading: ["Relevé", "Relevés", "Reading", "Readings", 1100],
  document: ["Document", "Documents", "Document", "Documents", 76],
} as const;
type GardenType = keyof typeof catalogue;

const relations = {
  pressure: ["pression relevée par", "relève la pression de", "pressure recorded by", "records pressure of"],
  temperature: ["température relevée par", "relève la température de", "temperature recorded by", "records temperature of"],
  flow: ["débit relevé par", "relève le débit de", "flow recorded by", "records flow of"],
  connected: ["branchée par", "branche", "connected by", "connects"],
  checked: ["vérifiée par", "vérifie", "checked by", "checks"],
  cited: ["citée dans", "cite", "cited in", "cites"],
  replaces: ["remplace", "remplacée par", "replaces", "replaced by"],
  answers: ["répond à", "reçoit une réponse de", "answers", "answered by"],
  controlled: ["contrôlée par", "contrôle", "controlled by", "controls"],
  commanded: ["commandée par", "commande", "commanded by", "commands"],
  protected: ["protégée par", "protège", "protected by", "protects"],
  housed: ["logée dans", "loge", "housed in", "houses"],
  powered: ["alimentée par", "alimente", "powered by", "powers"],
  waters: ["arrose", "arrosé par", "waters", "watered by"],
  paired: ["associé à", "associé à", "paired with", "paired with"],
} as const;
type GardenKind = keyof typeof relations;

const made = ["2026-01-01T12:00:00Z", "2026-01-02T12:00:00Z"] as const;
const versions = ["garden-1", "garden-2"] as const;
function makeEvidence(nextId: () => string) {
  function included(
    precision: Precision,
    file: string,
    quote: string,
    place?: string,
    location: { page?: number; paragraph?: string; box?: [number, number, number, number] } = {},
  ): Evidence {
    const id = nextId();
    const { page, paragraph, box } = location;
    return {
      id, precision, excerpt: "included",
      ...(place !== undefined && { place }),
      citation: {
        citationId: nextId(), locatorKey: nextId(),
        locator: {
          source_file: file,
          ...(page !== undefined && { page }),
          ...(paragraph && { paragraph_id: paragraph }),
          ...(box && { bbox: box }),
        },
        sourceId: nextId(),
        citedAnchor: page === undefined
          ? { kind: "text", ...(paragraph && { paragraphId: paragraph }), quote: { exact: quote } }
          : { kind: "pdf", page, ...(box && { bbox: box }), quote: { exact: quote } },
        evidence: { grounding: "verbatim" },
      },
    };
  }
  const located = [
    included("zone", "garden-sketch.pdf", "The northern valve feeds the second bed.",
      "Garden sketch, page 2, upper right", { page: 2, box: [0.6, 0.1, 0.9, 0.3] }),
    included("cell", "garden-settings.txt", "The trial pressure is four bar.", "Settings workbook, Trials sheet, cell G6"),
    included("shape", "garden-slides.txt", "The dial marks the estimate.", "Garden slides, slide 4, flow dial"),
    included("paragraph", "garden-notes.txt", "The revised trial pressure is five bar.",
      "Garden notes, paragraph 3", { paragraph: "p3" }),
    included("page", "garden-sketch.pdf", "The inventory follows the irrigation plan.",
      "Garden sketch, page 7", { page: 7 }),
    included("document", "garden-notes.txt", "Earlier equipment entries were replaced in the spring.", "Garden notes"),
  ] as const;
  const missingPlace = included("document", "garden-notes.txt", "A garden observation without a marker.");
  const restricted = included("paragraph", "privet-appendix.txt", "The privet appendix stays in the garden archive.",
    "Garden archive, appendix");
  const withheld: Evidence = { id: nextId(), precision: "document", place: "Garden archive", excerpt: "withheld" };
  const hosted: Evidence = { id: nextId(), precision: "page", place: "Garden archive, reference page", excerpt: "from-host" };
  return { located, missingPlace, restricted, withheld, hosted };
}

function gardenConfig(): StudioConfig {
  const signs: Record<GardenType, string> = {
    valve: "settings", pump: "cog", sensor: "target", cabinet: "package", cable: "link", path: "workflow",
    program: "code", sector: "map", requirement: "list-checks", rule: "file-check", reading: "trending-up", document: "file-text",
  };
  return {
    schema: "studio-config/1", entry: "types", views: [],
    types: Object.fromEntries(Object.entries(catalogue).map(([id, [fr, pluralFr, en, pluralEn]]) => [id, {
      label: { fr, en }, plural: { fr: pluralFr, en: pluralEn }, sign: signs[id as GardenType],
      record: id === "valve" ? ["description", "priority", "setting", "inspection", "estimate"]
        : id === "rule" ? ["description", "review"]
        : id === "document" ? ["description", "related"] : ["description"],
      columns: id === "rule" ? ["description", "review"] : ["description"],
    }])),
    fields: {
      description: { label: { fr: "Description", en: "Description" } },
      priority: { label: { fr: "Priorité", en: "Priority" } },
      setting: { label: { fr: "Réglage", en: "Setting" } },
      inspection: { label: { fr: "Inspection", en: "Inspection" } },
      estimate: { label: { fr: "Estimation", en: "Estimate" } },
      review: {
        label: { fr: "Suite", en: "Review" },
        filterOptions: [
          { label: { fr: "À arbitrer", en: "To decide" }, value: true },
          { label: { fr: "Arbitrée", en: "Decided" }, value: false },
        ],
      },
      related: { label: { fr: "Lié à", en: "Related to" } },
    },
    links: Object.fromEntries(Object.entries(relations).map(([kind, [outFr, inFr, outEn, inEn]]) => [kind, {
      out: { fr: outFr, en: outEn }, in: { fr: inFr, en: inEn }, group: { fr: outFr, en: outEn },
    }])),
    families: [
      { label: { fr: "Terrain", en: "Grounds" }, types: ["sector", "valve", "pump", "sensor", "cabinet", "cable", "path"] },
      { label: { fr: "Suivi", en: "Monitoring" }, types: ["program", "reading", "requirement", "rule", "document"] },
    ],
    toReview: [
      { label: { fr: "Contestés", en: "Contested" }, states: ["contested"] },
      { label: { fr: "Inconnus", en: "Unknown" }, states: ["unknown"] },
      { label: { fr: "À arbitrer", en: "To decide" }, type: "rule", filters: [{ by: "review", in: [true] }] },
    ],
  };
}

interface GardenEdge {
  id: string;
  from: LocalObject;
  to: LocalObject;
  kind: GardenKind;
  assertion: Omit<LocalAssertion<ObjectId>, "value">;
}

/** A deterministic, entirely invented dataset. The seed affects opaque IDs and pairings. */
export function createGarden(seed = 12031, revision: 0 | 1 = 0) {
  let random = seed >>> 0;
  function step() {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return random;
  }
  const nextId = () => `g-${step().toString(36).padStart(7, "0")}`;
  const passages = makeEvidence(nextId);
  const [zone, cell, shape, paragraph, page, document] = passages.located;
  const byType = new Map<GardenType, LocalObject[]>();
  const types = Object.keys(catalogue) as GardenType[];
  for (const type of types) {
    const [label, , , , count] = catalogue[type];
    byType.set(type, Array.from({ length: count }, (_, index): LocalObject => ({
      head: {
        id: nextId(), types: [type], name: `${label} ${String(index + 1).padStart(4, "0")}`, state: "written",
      },
      evidence: [page.id],
      fields: { description: { value: "Garden equipment" } },
      groups: [],
    })));
  }
  const rows = (type: GardenType) => byType.get(type)!;
  const hub = rows("valve")[11]!;
  hub.head.name = "Vanne V-12";
  hub.code = "V-12";
  hub.aliases = ["Frost gate", "Vanne de gel"];
  const privateSensors = [rows("sensor")[31]!, rows("sensor")[81]!, rows("sensor")[131]!];
  privateSensors.forEach((sensor, index) => {
    sensor.head.name = `Capteur Privet ${index + 1}`;
    sensor.code = `Privet-Sensor-${index + 1}`;
    sensor.aliases = [`Privet alias ${index + 1}`];
  });
  const rules = rows("rule");
  rules.forEach((rule, index) => {
    rule.fields.review = { assertion: { value: index < 9, state: "written", evidence: [page.id] } };
  });
  const privateObjects = [...rules, ...privateSensors];
  const privateField = "priority";
  const privatePriority = 970731;
  const privatePerson = "Privet steward";
  const restrictedPlace = "Garden archive";
  hub.evidence = [zone.id, shape.id, passages.restricted.id, passages.withheld.id];
  hub.fields = {
    description: { value: "Vanne du jardin" },
    [privateField]: { assertion: { value: privatePriority, state: "written", evidence: [passages.restricted.id] } },
    setting: { assertion: {
      value: null, state: "contested", evidence: [cell.id, paragraph.id],
      others: [
        { value: { value: 4, unit: "bar" }, state: "written", evidence: [cell.id] },
        { value: { value: 5, unit: "bar" }, state: "written", evidence: [paragraph.id] },
      ],
    } },
    inspection: { assertion: {
      value: null, state: "unknown", evidence: [passages.missingPlace.id],
      gap: { reason: "not-searched", question: "When is the next inspection?", to: privatePerson },
    } },
    estimate: { assertion: {
      value: 894371, state: "written", evidence: [shape.id],
      computed: { formula: "mean(input observations)", inputs: [privateSensors[0]!.head.id, rows("sensor")[0]!.head.id] },
    } },
  };

  const [markup, long, twinOne, twinTwo, future, absent] = rows("document");
  markup!.head.name = '<img src="x" onerror="garden()">';
  long!.head.name = "x".repeat(120);
  twinOne!.head.name = twinTwo!.head.name = "Document jumeau";
  twinOne!.head.hint = "North path";
  twinTwo!.head.hint = "South path";
  future!.head.state = "future-state";
  future!.fields.description = { assertion: { value: null, state: "future-state", evidence: [] } };
  delete absent!.head.state;
  absent!.fields.description = { assertion: { value: null, evidence: [] } };
  twinOne!.fields.related = { value: { object: privateSensors[0]!.head.id } };
  twinTwo!.fields.related = { assertion: {
    value: null, state: "contested", evidence: [cell.id, paragraph.id],
    others: [
      { value: { object: privateSensors[1]!.head.id }, state: "written", evidence: [cell.id] },
      { value: { object: hub.head.id }, state: "written", evidence: [paragraph.id] },
    ],
  } };

  const edges: GardenEdge[] = [];
  function connect(kind: GardenKind, from: LocalObject, to: LocalObject, assertion: GardenEdge["assertion"]) {
    edges.push({ id: nextId(), kind, from, to, assertion });
  }
  function deduced(why = "The inspection sequence suggests this connection."): GardenEdge["assertion"] {
    // An ambiguous grounding belongs to a deduction. Contested links have two alternatives.
    return { state: "deduced", evidence: [paragraph.id], why };
  }
  function connectHub(kind: GardenKind, targets: LocalObject[]) {
    targets.forEach((target, index) => {
      let assertion: GardenEdge["assertion"] = { state: "written", evidence: [zone.id] };
      if (index % 5 === 1) assertion = deduced("The wording suggests this link with ambiguous grounding.");
      if (index % 5 === 4) assertion = { state: "replaced", evidence: [document.id], outOfDate: "A later entry changed the connection." };
      if (target.head.types.includes("reading")) {
        if (index % 5 === 2) assertion = { state: "unknown", evidence: [passages.hosted.id] };
        if (index % 5 === 3) assertion = { state: "contested", evidence: [cell.id, paragraph.id] };
      }
      if (kind === "checked" && index >= 178) {
        const decision: Decision = { action: "rejected", by: privatePerson, at: made[0], version: versions[0] };
        assertion = { ...assertion, decision };
      }
      if (kind === "pressure" && index < 12 && revision === 1) {
        assertion = { ...assertion, outOfDate: "The next garden survey changed this entry." };
      }
      connect(kind, hub, target, assertion);
    });
  }

  connectHub("pressure", rows("reading"));
  connectHub("temperature", rows("reading"));
  connectHub("flow", rows("reading"));
  connectHub("connected", [...rows("cable"), ...rows("cable").slice(0, 13)]);
  connectHub("checked", rows("sensor"));
  connectHub("cited", [...rows("document"), ...rows("requirement")]);
  connectHub("replaces", rows("valve").filter(valve => valve !== hub));
  connectHub("answers", rows("requirement"));
  connectHub("controlled", rules);
  connectHub("commanded", rows("program"));
  connectHub("protected", rows("path"));
  connectHub("housed", rows("cabinet"));
  connectHub("powered", rows("pump"));
  connectHub("waters", rows("sector"));

  const objects = types.flatMap(rows);
  const pairable = objects.filter(object => object !== hub);
  for (let index = pairable.length - 1; index > 0; index--) {
    const other = step() % (index + 1);
    [pairable[index], pairable[other]] = [pairable[other]!, pairable[index]!];
  }
  for (let index = 0; index < 1000; index += 2) {
    connect("paired", pairable[index]!, pairable[index + 1]!, deduced());
    if (index % 4 === 0) connect("paired", pairable[index]!, pairable[index + 2]!, deduced());
  }

  interface GroupEnd { otherType: string; link: LocalLink }
  type Bucket = { kind: GardenKind; direction: LocalGroup["direction"]; ends: GroupEnd[] };
  const buckets = new Map<LocalObject, Map<string, Bucket>>();
  function addEnd(owner: LocalObject, other: LocalObject, direction: LocalGroup["direction"], edge: GardenEdge) {
    const groups = buckets.get(owner) ?? new Map<string, Bucket>();
    buckets.set(owner, groups);
    const key = `${edge.kind}:${direction}`;
    const group = groups.get(key) ?? { kind: edge.kind, direction, ends: [] };
    groups.set(key, group);
    const state = edge.assertion.state;
    const otherType = other.head.types[0]!;
    const link: LocalLink = {
      ...edge.assertion, id: edge.id,
      value: state === "unknown" || state === "contested" ? null : other.head.id,
      ...(state === "unknown" || state === "contested" ? { endpoint: other.head.id } : {}),
    };
    if (state === "contested") {
      const alternative = direction === "out" ? rows("reading")[0]! : rows("valve")[0]!;
      link.others = [
        { value: other.head.id, state: "written", evidence: [cell.id] },
        { value: alternative.head.id, state: "written", evidence: [paragraph.id] },
      ];
    }
    group.ends.push({ otherType, link });
  }
  for (const edge of edges) {
    addEnd(edge.from, edge.to, "out", edge);
    addEnd(edge.to, edge.from, "in", edge);
  }
  for (const [object, byKind] of buckets) {
    for (const { kind, direction, ends } of byKind.values()) {
      if (ends.length <= 50) {
        object.groups.push({ id: nextId(), kind, direction, links: ends.map(end => end.link) });
        continue;
      }
      const byOtherType = new Map<string, LocalLink[]>();
      for (const end of ends) {
        const links = byOtherType.get(end.otherType) ?? [];
        links.push(end.link);
        byOtherType.set(end.otherType, links);
      }
      for (const [otherType, links] of byOtherType) {
        object.groups.push({ id: nextId(), kind, direction, otherType, links });
      }
    }
  }

  const config = gardenConfig();
  const filters = Object.keys(config.fields);
  const data: LocalStudioData = {
    schema: "studio-data/0", version: versions[revision], made: made[revision],
    audience: { fr: "Jardin", en: "Garden" }, filters, leftOut: [],
    objects,
    evidence: [...passages.located, passages.missingPlace, passages.restricted, passages.withheld, passages.hosted],
  };
  return {
    data, config, hub: hub.head.id, passages,
    privateObjects: privateObjects.map(({ head, aliases, code }) => ({ id: head.id, name: head.name, aliases, code })),
    privateField, privatePriority, privatePerson, restrictedPlace,
  };
}

export type Garden = ReturnType<typeof createGarden>;
