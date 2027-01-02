import {
  createDocument, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef, entityRef, occurrenceRef, relationRef, text,
  type Entity, type Relation,
} from "@sentropic/diagram-core";
import { shippedSceneBindings, shippedSceneRegistry } from "@sentropic/diagram-canvas/diagramSceneModel";
import "@sentropic/design-system-themes/css/sent-tech.css";
import { mount } from "svelte";
import DiagramSceneFigure from "../../../../src/lib/DiagramSceneFigure.svelte";

const params = new URLSearchParams(location.search);
document.documentElement.dataset.colorMode = params.get("mode") === "dark" ? "dark" : "light";

function entity(id: string, type: string, name: string): Entity {
  return {
    id: entityRef(id), profile: "generic@2", type,
    attributes: { name: text(name) },
  };
}

function relation(id: string, from: string, to: string): Relation {
  return {
    id: relationRef(id), profile: "generic@2", type: "contains",
    endpoints: [
      { role: "parent", target: entityRef(from) },
      { role: "child", target: entityRef(to) },
    ],
    attributes: {},
  };
}

const entities = [
  entity("orion", "container", "Orion"),
  entity("opale", "node", "Opale"),
  entity("agate", "node", "Agate"),
];
const presentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: Object.fromEntries(entities.map((entry) => [
    occurrenceRef(`e.${entry.id.slice("entity:".length)}`),
    {
      form: entry.id === entityRef("orion") ? "container" : "card",
      anatomy: "v2",
      text: { title: entry.attributes.name?.kind === "text" ? entry.attributes.name.value : "" },
    } as const,
  ])),
  relations: {},
  legends: {},
  categoryTokens: [],
} as const;

mount(DiagramSceneFigure, {
  target: document.querySelector("main")!,
  props: {
    document: {
      ...createDocument({ documentId: documentRef("fold-toggle-hover"), profileRefs: ["generic@2"] }),
      entities: Object.fromEntries(entities.map((entry) => [entry.id, entry])),
      relations: Object.fromEntries([
        relation("contains-opale", "orion", "opale"),
        relation("contains-agate", "orion", "agate"),
      ].map((entry) => [entry.id, entry])),
    },
    presentation,
    collapsed: [occurrenceRef("e.orion")],
    bindings: shippedSceneBindings,
    registry: shippedSceneRegistry,
    title: "Orion",
  },
});
