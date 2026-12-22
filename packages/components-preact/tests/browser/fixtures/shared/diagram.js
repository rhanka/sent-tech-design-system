// The scenes of the diagram check, rendered by both fixtures: the synthetic
// foldable scene (generic@2) and the archimate@2 organization view, straight
// from the `diagram-canvas` fixtures.
import { shippedSceneBindings, shippedSceneRegistry } from "@sentropic/diagram-canvas/diagramSceneModel";
import organization from "../../../../../diagram-canvas/tests/fixtures/archimate-sparx/organization.scene.json";
import fold from "../../../../../diagram-canvas/tests/fixtures/synthetic-foldable-scene.json";

function archimate() {
  const { scene, title } = organization;
  const { source } = scene.extensions.find(({ namespace }) => namespace === "sentropic:diagram-presentation");
  const parents = new Set(Object.values(scene.relations)
    .filter(({ type }) => type === "groupingContainment")
    .map(({ endpoints }) => endpoints.find(({ role }) => role === "parent").target));
  const occurrence = (entity) => entity.replace(/^entity:/, "occurrence:e.");
  const entities = Object.fromEntries(Object.entries(JSON.parse(source).entities).map(([entity, { text }]) =>
    [occurrence(entity), { form: parents.has(entity) ? "container" : "card", anatomy: "v2", text: text ?? {} }]));
  return {
    title,
    document: scene,
    presentation: { contractPin: fold.presentation.contractPin, entities, legends: {}, categoryTokens: [] },
    folds: [...parents].map(occurrence),
  };
}

function foldable() {
  const { document, presentation, hints, depthParityStart, containers } = fold;
  return { title: "Scene", document, presentation, hints, depthParityStart, folds: containers.map(({ occurrence }) => occurrence) };
}

const query = new URLSearchParams(location.search);
const { folds, ...scene } = query.get("scene") === "archimate" ? archimate() : foldable();
export const props = {
  ...scene,
  registry: shippedSceneRegistry,
  bindings: shippedSceneBindings,
  defaultFolds: query.get("folded") === "1" ? folds : [],
};
