import {
  ARCHIMATE_CATALOGUE,
  createDocument,
  documentRef,
  entityRef,
  enumeration,
} from "@sentropic/diagram-core";
import { renderArchimateSparxCard } from "../presentation/archimate-sparx.js";
import { defaultCardMeasure, sceneCardMeasure } from "../presentation/diagramCardModel.js";
import { profile } from "./project.js";

export const palette = ARCHIMATE_CATALOGUE.map((row) => ({
  ...row,
  name: row.name.replace(/([a-z])([A-Z])/g, "$1 $2"),
}));
export type Concept = (typeof palette)[number];

const measure = sceneCardMeasure(defaultCardMeasure);
const document = createDocument({ documentId: documentRef("palette"), profileRefs: [profile] });
/** Use the same notation, silhouettes and glyphs as the drawing. */
export function miniature({ id: type, layer }: Concept) {
  const entity = entityRef(type);
  const attributes = type === "junction" ? { operator: enumeration("and") } : { layer: enumeration(layer) };
  return renderArchimateSparxCard({
    document: { ...document, entities: { [entity]: { id: entity, type, profile, attributes } } },
    entity,
    text: { title: "" },
    width: 140,
    height: 96,
    collapsed: false,
    zone: type === "grouping",
    measure,
    live: true,
  });
}
