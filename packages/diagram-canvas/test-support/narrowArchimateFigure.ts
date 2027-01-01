import {
  createDocument, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, documentRef, entityRef, enumeration,
  m3ProfileRegistry, occurrenceRef, relationRef, shippedExecutorBindings, text, type SemanticDocument,
} from "@sentropic/diagram-core";
import type { ScenePresentation } from "@sentropic/diagram-canvas/diagramSceneModel";

export function narrowArchimateFigure() {
  const profile = "archimate@2";
  const cards = ["Scope", "Schedule", "Requests", "Intake", "Review", "Routing", "Dispatch", "Catalog", "Archive"];
  const arrows = [
    ["Scope", "Schedule", "sets dates"],
    ["Scope", "Requests", "sets limits"],
    ["Schedule", "Intake", "opens intake"],
    ["Requests", "Review", "queues work"],
    ["Intake", "Routing", "hands over"],
    ["Review", "Dispatch", "clears work"],
    ["Routing", "Catalog", "logs route"],
    ["Dispatch", "Archive", "files item"],
    ["Catalog", "Archive", "indexes item"],
  ] as const;
  const document: SemanticDocument = {
    ...createDocument({ documentId: documentRef("first-paint-narrow-archimate"), profileRefs: [profile] }),
    entities: Object.fromEntries(cards.map(name => [entityRef(name), {
      id: entityRef(name), profile, type: "application-component",
      attributes: { name: text(name), layer: enumeration("application"), aspect: enumeration("active") },
    }])),
    relations: Object.fromEntries(arrows.map(([from, to, label], index) => {
      const id = relationRef(`step-${index}`);
      return [id, { id, profile, type: "flow", attributes: { label: text(label) },
        endpoints: [{ role: "source", target: entityRef(from) }, { role: "target", target: entityRef(to) }] }];
    })),
  };
  const presentation: ScenePresentation = {
    contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
    legends: {}, categoryTokens: [],
    entities: Object.fromEntries(cards.map(title => [occurrenceRef(`e.${title}`), { form: "card", text: { title } }])),
    relations: Object.fromEntries(Object.keys(document.relations).map(id => [id, { strokeStyle: "dashed" as const }])),
  };
  return { document, presentation, registry: m3ProfileRegistry, bindings: shippedExecutorBindings };
}
