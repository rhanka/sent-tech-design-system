import { computeLayout } from "@sentropic/graph/processing";
import {
  buildOntologyGraphModel, checkedGraphPositions, makeForceRequest, prepareOntologyGraph,
  type TeachingOntology
} from "@sentropic/diagram-canvas/diagram-render";

const string = "http://www.w3.org/2001/XMLSchema#string";
const words = (en: string, fr: string) => ({ en, fr });
const named = (id: string, fr: string, enDetail: string, frDetail: string) =>
  ({ id, kind: "class" as const, label: words(id, fr), detail: words(enDetail, frDetail) });

export const readingRoom: TeachingOntology = {
  namespace: "https://example.org/reading-room/",
  terms: [
    named("Work", "Œuvre", "A creation that can have a title.", "Une création qui peut porter un titre."),
    named("Book", "Livre", "A work that a library can hold.", "Une œuvre qu’une bibliothèque peut conserver."),
    named("Volume", "Volume", "Another name for Book in this vocabulary.", "Autre nom du Livre dans ce vocabulaire."),
    named("Essay", "Essai", "A work distinct from a book in this vocabulary.", "Une œuvre distincte du livre dans ce vocabulaire."),
    named("Person", "Personne", "Someone who can write a work.", "Quelqu’un qui peut écrire une œuvre."),
    named("Library", "Bibliothèque", "A collection that can hold books.", "Une collection qui peut conserver des livres."),
    { id: string, kind: "datatype", label: words("xsd:string", "xsd:string"), detail: words("Text", "Texte") }
  ],
  predicates: [
    { id: "writes", kind: "object", label: words("writes", "écrit") },
    { id: "holds", kind: "object", label: words("holds", "conserve") },
    { id: "title", kind: "data", label: words("title", "titre") },
    { id: "name", kind: "data", label: words("name", "nom") }
  ],
  assertions: [
    { kind: "signature", predicate: "writes", from: "Person", to: "Work" },
    { kind: "signature", predicate: "holds", from: "Library", to: "Book" },
    { kind: "signature", predicate: "title", from: "Work", to: string },
    { kind: "signature", predicate: "name", from: "Person", to: string },
    { kind: "subclass", from: "Book", to: "Work" },
    { kind: "subclass", from: "Essay", to: "Work" },
    { kind: "disjoint", from: "Book", to: "Essay" },
    { kind: "equivalent", from: "Book", to: "Volume" }
  ]
};

// A cold solve accepts IDs only. No preset, initial positions or pins.
export function solve({ nodes, springs }: ReturnType<typeof makeForceRequest>) {
  const ids = new Set<string>();
  nodes.forEach((node, i) => {
    if (!node.id || node.id.includes("|") || Object.keys(node).length !== 1 ||
        (i && node.id <= nodes[i - 1].id)) throw Error("OG_NODE");
    ids.add(node.id);
  });
  let previous = "";
  for (const { source, target } of springs) {
    const pair = source + "\0" + target;
    if (!ids.has(source) || !ids.has(target) || source >= target || pair <= previous) throw Error("OG_ENDPOINT");
    previous = pair;
  }
  const n = nodes.length;
  const side = 320 * Math.ceil(Math.sqrt(n));
  if (n <= 1) return nodes.map(({ id }) => ({ id, x: side / 2, y: side / 2 }));
  return checkedGraphPositions(nodes, computeLayout(nodes, springs, {
    width: side, height: side, iterations: n <= 300 ? 300 : 120,
    theta: 0.9, repulsion: 1, linkDistance: 1
  }));
}

export function layout(input = readingRoom) {
  const model = buildOntologyGraphModel(input);
  return { model, positions: solve(makeForceRequest(model)) };
}

export function load() {
  const { model, positions } = layout();
  return { scenes: {
    en: prepareOntologyGraph(model, positions, "en"),
    fr: prepareOntologyGraph(model, positions, "fr")
  }};
}
