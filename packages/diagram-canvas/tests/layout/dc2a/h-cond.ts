import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { m3ProfileRegistry, shippedExecutorBindings, type SemanticDocument, type ViewDocument } from "@sentropic/diagram-core";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../../src/presentation/diagramCardModel.js";

export function hCondInput(name: "architecture" | "ontology", folded: boolean) {
  const load = (suffix: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/h-cond/appctx-${name}.${suffix}.json`, import.meta.url).href).replace(/^\/@fs(?=\/)/, ""), "utf8"));
  const document = load("semantic") as SemanticDocument;
  const view = load(`view-${name}`) as ViewDocument;
  const diagram = view.presentation.diagram!;
  // The archived h-cond captures pin their original one-line caption geometry.
  const entities = Object.fromEntries(Object.entries(diagram.entities).map(([id, entry]) => [
    id, entry.text.footer === undefined ? entry : { ...entry, legacyFooterCaption: true },
  ]));
  return { document, view, presentation: { ...diagram, entities }, registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings, measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    collapsed: folded ? Object.values(view.groups).flatMap(group => group.occurrence === undefined ? [] : [group.occurrence]) : [] };
}

// DC-2a snapshots require the original channel sizing and off-line labels.
// Default architecture callers still use hCondInput and get R7.
export function legacyHCondInput(...args: Parameters<typeof hCondInput>) {
  return { ...hCondInput(...args), legacyConnectors: true };
}
