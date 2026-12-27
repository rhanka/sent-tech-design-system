import { DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, createDocument, documentRef, entityRef, enumeration, text } from "@sentropic/diagram-core";
import { shippedSceneBindings, shippedSceneRegistry } from "@sentropic/diagram-canvas/diagramSceneModel";
import "@sentropic/design-system-themes/css/sent-tech.css";
import { mount } from "svelte";
import DiagramSceneFigure from "../../../../src/lib/DiagramSceneFigure.svelte";

for (const profile of ["process@1", "generic@2"] as const) {
  const process = profile === "process@1";
  const source = createDocument({ documentId: documentRef(process ? "process" : "generic"), profileRefs: [profile] });
  const id = entityRef("request");

  mount(DiagramSceneFigure, {
    target: document.querySelector("main")!,
    props: {
      document: {
        ...source,
        entities: {
          [id]: {
            id, profile, type: process ? "step" : "node",
            attributes: { name: text("Examiner la demande"), ...(process ? { kind: enumeration("task") } : {}) },
          },
        },
      },
      bindings: shippedSceneBindings,
      registry: shippedSceneRegistry,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      title: "Parcours municipal de traitement des demandes urgentes",
      labels: { fit: "Ajuster", viewAll: "Tout voir", portrait: "Portrait 9:16" },
      ...(process ? {} : { targetWidth: 1440 }),
    },
  });
}
