import { readFileSync } from "node:fs";
import {
  allProfilesRegistry, CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  digestOfPreimage as hash, shippedExecutorBindings, type SemanticDocument, type ViewDocument,
} from "@sentropic/diagram-core";
import { createDiagramShapesV1, validateDiagramShapesV1, type ShapesPivot } from "../../src/diagram-shapes-v1.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveScene } from "../../src/presentation/diagramSceneModel.js";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
export const placementDigest = "58acc2357116649d59262ed589c05becfd8befe5517e2ad2d8b6db708dc100db";
export const slotEMU = { x: 0, y: 0, width: 12192000, height: 6858000 };
export const firstBoxEMU = [925209, 277238, 4496340, 2529191];

export function measure(reverse = false, view?: ViewDocument) {
  const { document } = read("../../../diagram-core/fixtures/archimate-m1/valid.json");
  document.documentId = "document:slide-probe";
  document.schemaVersion = CURRENT_SCHEMA_VERSION;
  delete document.entities["entity:scope"];
  delete document.relations["relation:containment"];
  if (reverse) {
    for (const key of ["entities", "relations"]) document[key] = Object.fromEntries(Object.entries(document[key]).reverse());
  }
  const presentation = {
    contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
    entities: Object.fromEntries(Object.keys(document.entities).map(key => [
      key.replace("entity:", "occurrence:e."), { form: "card" as const, text: { title: document.entities[key].attributes.name.value } },
    ])),
    legends: {}, categoryTokens: [],
  };
  const layout = {
    canvas: read("../../package.json").version as string, core: read("../../../diagram-core/package.json").version as string,
    targetWidth: 1440, measureVersion: "cardLineMeasurer(sceneCardMeasure(defaultCardMeasure))/1",
  };
  const options = {
    presentation, hints: {}, metrics: {}, collapsed: [], legend: "none" as const, locale: "en",
    registry: "allProfilesRegistry", bindings: "shippedExecutorBindings",
  };
  const input = {
    document: document as SemanticDocument, presentation, registry: allProfilesRegistry,
    bindings: shippedExecutorBindings, measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    collapsed: options.collapsed, legend: options.legend, targetWidth: layout.targetWidth, ...(view && { view }),
  };
  const result = layoutScene(input);
  if (result.status !== "laid-out" || result.warnings.length) throw new Error(JSON.stringify(result));
  const scene = resolveScene(result, input);
  const { viewId } = result.view;
  const projection = { semanticSubgraph: document, viewDocument: result.view };
  const envelope = {
    schema: "engram.projected-view-envelope/v1",
    pin: {
      sourcePin: {
        kind: "corpus-snapshot", commitOid: "sha1:be3ba206171aaa80b78834a93c2358d7f3f08a75",
        sourceGraphDigestSha256: hash(document),
      },
      viewId, viewVersion: "0.1.0", templateDigestSha256: hash({ profile: "archimate@2", viewId }),
      presentationDigestSha256: hash(presentation), viewSemanticDigestSha256: hash(document),
      viewPresentationDigestSha256: hash(result.view.presentation), parameterBindingsDigestSha256: hash({}),
    },
    metadata: { label: "Example scheduling", kind: "structural", status: "active" },
    ...projection, projectionDigestSha256: hash(projection),
  };
  return { envelope, input: { scene, viewId, layout, options } };
}

const invalid = "codec-input-invalid";
export const negativeCases = [
  { mutation: "omit shapes", code: "codec-input-missing", path: "shapes" },
  { mutation: "unsupported request", code: "codec-frame-unsupported", path: "frame" },
  { mutation: "unknown contract", code: "codec-contract-unsupported", path: "shapes.pin" },
  { mutation: "stale instance", code: invalid, path: "shapes.contentDigest" },
  { mutation: "stale geometry", code: invalid, path: "shapes.body.placement.geometry.digest" },
  { mutation: "wrong source", code: invalid, path: "shapes.body.source" },
  { mutation: "wrong layer", code: invalid, path: "shapes.body.nodes" },
  { mutation: "swapped roles", code: invalid, path: "shapes.body.edges" },
  { mutation: "wrong side", code: invalid, path: "shapes.body.placement.sides.occurrence:r.usage.source" },
  { mutation: "lost box", code: invalid, path: "shapes.body.placement.geometry.boxes" },
  { mutation: "clipped bend", code: invalid, path: "shapes.body.placement.geometry.routes.occurrence:r.usage" },
];

export function buildFixture(measured: ReturnType<typeof measure>, pivot: ShapesPivot) {
  const result = createDiagramShapesV1({ ...measured.input, pivot });
  if (result.status !== "ok") throw new Error(JSON.stringify(result));
  const input = { envelope: measured.envelope, ranks: [], frame: "slide-16:9", shapes: result.shapes };
  const reader = validateDiagramShapesV1(input.shapes, pivot, input.frame);
  if (reader.status !== "ok" || hash(reader.placement) !== placementDigest) throw new Error(JSON.stringify(reader));
  return { input, expected: { pivot, reader, placementDigest, slotEMU, firstBoxEMU }, negativeCases };
}
