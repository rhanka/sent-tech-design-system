/**
 * Owner rule (21/12): only a card that contains other cards folds. A leaf card
 * never has a fold toggle. The Vue suite pins the same cases.
 */
import { render } from "@testing-library/svelte";
import { expect, it } from "vitest";
import { shippedSceneBindings, shippedSceneRegistry } from "@sentropic/diagram-canvas/diagramSceneModel";
import { flowFixture } from "../../../diagram-canvas/test-support/flowFixture.js";
import archimate from "../../../diagram-core/fixtures/archimate-m1/valid.json";
import DiagramSceneFigure, { type DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";

const { document: flows, presentation } = flowFixture(1, { folded: true });
const archimatePresentation = {
  legends: {}, categoryTokens: [],
  entities: Object.fromEntries(["scope", "clerk", "handling", "roster"].map((id) =>
    [`occurrence:e.${id}`, { form: id === "scope" ? "container" : "card", text: { title: id } }])),
};

it.each([
  ["generic@2", { ...flows, typeDefinitions: {}, relations: Object.fromEntries(Object.entries(flows.relations).filter(([, { type }]) => type === "contains")) }, presentation, "zone", ["a", "b", "outside"]],
  ["generic@2 with numbered flows", flows, presentation, "zone", ["a", "b", "outside"]],
  ["archimate@2", { ...archimate.document, schemaVersion: flows.schemaVersion }, archimatePresentation, "scope", ["clerk", "handling", "roster"]],
])("%s: the container has a fold toggle and no leaf card has one", (_, document, forms, container, leaves) => {
  const { container: root } = render(DiagramSceneFigure, { props: {
    document, presentation: forms, registry: shippedSceneRegistry, bindings: shippedSceneBindings,
  } as unknown as DiagramSceneFigureProps });
  const node = (id: string) => root.querySelector(`[data-scene-occurrence="occurrence:e.${id}"]`)!;
  expect(node(container).querySelectorAll('button[aria-expanded="true"]')).toHaveLength(1);
  for (const leaf of leaves) {
    expect(node(leaf).getAttribute("data-scene-kind")).toBe("card");
    expect(node(leaf).querySelector("button[aria-expanded]")).toBeNull();
  }
});
