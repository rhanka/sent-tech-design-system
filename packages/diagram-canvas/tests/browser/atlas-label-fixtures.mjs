const example = {
  kind: "report",
  schemaVersion: 2,
  ref: "report:atlas-labels",
  sources: [],
  citations: [],
  annexes: [],
  evidenceGroups: [],
  subject: "Arrow labels",
  hash: "draft:atlas",
  cursor: "draft:1",
  interactions: [],
  provenance: { source: "fixture:atlas-labels", readAt: "2026-10-17T00:00:00Z" },
  amendmentTrace: [],
  readability: {
    ownerRequestQuote: "Show every arrow label.",
    stakes: "Readers need to follow the drawing on a phone.",
    stakesLevel: "medium",
    readingBudgetMinutes: 1,
    glossary: [],
  },
};
const text = value => ({ kind: "text", value });
const entity = key => "entity:" + key;
const profile = "generic@2";

function extension(namespace, data) {
  const source = JSON.stringify(data);
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(source)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return { namespace, schemaVersion: "2", scope: { kind: "document" }, validation: "validated",
    contentHash: "fnv1a64:" + hash.toString(16).padStart(16, "0"), source };
}

function atlas(title, columns, cards, containment, links, anatomy) {
  const scene = {
    documentId: "document:atlas", schemaVersion: { major: 1, minor: 1 }, revision: 0,
    profileRefs: [profile], typeDefinitions: {}, ports: {}, resources: {},
    entities: {}, relations: {}, extensions: [],
  };
  const entities = {};
  for (const [key, title, body, icon] of cards) {
    const id = entity(key);
    const container = anatomy === "v1" && columns.includes(key);
    scene.entities[id] = { id, profile, type: container ? "container" : "node", attributes: { name: text(title) } };
    entities[id] = { text: { title, kicker: container ? "Collection" : "Étape",
      ...(container ? { subtitle: body } : { body }) },
      ...(icon ? { anatomy, icon, status: "existing" } : {}) };
  }
  for (const [index, [from, to, label]] of [...containment, ...links].entries()) {
    const id = "relation:r" + index;
    const roles = label ? ["source", "target"] : ["parent", "child"];
    scene.relations[id] = { id, profile, type: label ? "link" : "contains",
      endpoints: [from, to].map((key, i) => ({ role: roles[i], target: entity(key) })),
      attributes: label ? { label: text(label) } : {} };
  }
  scene.extensions.push(
    extension("sentropic:diagram-presentation", { anatomy, entities }),
    extension("sentropic:ds-layout-hints", {
      vocabulary: "ds-layout-hints@2", mode: "stage-columns", grids: { root: {
        stage_columns: columns,
        transverse_bands: [{ id: "row", items: columns.map(entity) }],
        cells: Object.fromEntries(columns.map(key => [entity(key), { column: key }])),
      } },
    }),
  );
  const diagram = { kind: "diagram", id: "atlas", targetRef: "atlas", syntax: "mermaid", alt: title,
    source: "flowchart LR\n" + links.map(([a, b, label]) => `${a} -->|${label}| ${b}`).join("\n"), scene };
  return { diagram, document: { ...example, title, sections: [diagram] }, labels: links.map(([, , label]) => label) };
}

const bank = links => atlas("Observatoire des oiseaux", ["hill", "river", "forest"], [
    ["hill", "Haute colline", "Les cinq nichoirs"], ["river", "Près de la rivière", "Les oiseaux observés"],
    ["forest", "Sous les arbres", "Les résultats de juin"],
    ["nest", "Vieux nichoirs", "Des branches ramassées au cours de la promenade", "db"],
    ["hawk", "Grands faucons", "Les oiseaux déjà observés au bord de l’eau", "web"],
    ["owl", "Jeunes chouettes", "Les animaux repérés durant les nuits du mois", "web"],
    ["count", "Comptages", "Les notes griffonnées au fil des sorties nocturnes", "api"],
    ["send", "Carnet final", "Une page par famille et par lieu", "web"],
  ], [["hill", "nest"], ["river", "hawk"], ["river", "owl"], ["forest", "count"], ["forest", "send"]],
  links, "v1");

export const slashLabel = "Envoie au registre partagé les entrées/sorties du mois";
export const atlases = {
  slash: atlas("Registre des entrées et sorties", ["origin", "destination"], [
    ["origin", "Comptabilité", "Prépare le relevé"], ["destination", "Registre partagé", "Conserve le relevé"],
    ["entry", "Relevé mensuel", "Total des opérations", "db"], ["review", "Contrôle", "Vérifications de juin", "web"],
  ], [["origin", "entry"], ["destination", "review"]],
    [["entry", "review", slashLabel], ["entry", "review", "Confirme le relevé"]], "v1"),
  small: atlas("Atelier des lucioles", ["pick", "wash", "dry"], [
    ["pick", "Cueillir", "Trouver les fleurs"], ["wash", "Nettoyer", "Préparer les pétales"],
    ["dry", "Sécher", "Ouvrir les fenêtres"],
  ], [], [["pick", "wash", "puis"], ["wash", "dry", "puis"]], "v2"),
  banks: bank([["nest", "hawk", "compare"], ["nest", "owl", "cible"], ["hawk", "send", "recadre"],
    ["owl", "send", "propose"], ["send", "count", "soumet"]]),
  leaders: bank([["nest", "hawk", "appelle"], ["nest", "owl", "écrasement"], ["hawk", "send", "appelle"],
    ["owl", "send", "écrase"], ["send", "count", "validation"]]),
};
