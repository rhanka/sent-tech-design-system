import type { SemanticDocument } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { defaultCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { drawElement, sceneElement, sceneNotation, type ElementContext } from "../../src/presentation/notation.js";
import type { SceneNodeModel } from "../../src/presentation/diagramSceneModel.js";

const entity = (id: string, profile: string, type: string) => ({
  [`entity:${id}`]: { id: `entity:${id}`, profile, type, attributes: { name: { kind: "text", value: id } } },
});
const document = {
  documentId: "document:notation", profileRefs: ["archimate@2"], relations: {},
  entities: {
    ...entity("component", "archimate@2", "application-component"),
    ...entity("junction", "archimate@2", "junction"),
    ...entity("group", "archimate@2", "grouping"),
    ...entity("card", "generic@2", "node"),
    ...entity("zone", "generic@2", "container"),
  },
} as unknown as SemanticDocument;

const node = (id: string, kind: "card" | "zone", extra: object = {}): SceneNodeModel => ({
  occurrence: `occurrence:e.${id}`, entity: `entity:${id}`, kind, collapsed: false, text: id,
  rect: { x: 0, y: 0, width: 200, height: 100 },
  presentation: { form: kind === "zone" ? "container" : "card", anatomy: "v2", text: { title: `The ${id}` } },
  ...extra,
}) as unknown as SceneNodeModel;

const context = (extra: Partial<ElementContext> = {}): ElementContext => ({
  document, live: true, measure: defaultCardMeasure, measureFor: () => defaultCardMeasure, foldableCards: true,
  strings: { expand: (title) => `Expand ${title}`, collapse: (title) => `Collapse ${title}` },
  ...extra,
});
const project = (target: SceneNodeModel, extra?: Partial<ElementContext>) => sceneElement(target, () => target.rect, context(extra));
const cardOf = (target: SceneNodeModel, extra?: Partial<ElementContext>) => {
  const element = project(target, extra);
  if (element.role !== "card") throw new Error(`expected a card, got ${element.role}`);
  return element.props;
};
const containerOf = (target: SceneNodeModel, extra?: Partial<ElementContext>) => {
  const element = project(target, extra);
  if (element.role !== "container") throw new Error(`expected a container, got ${element.role}`);
  return element.props;
};

describe("one card and one container for every notation", () => {
  it("gives an atlas and an ArchiMate card the same component, and a drawing to the second only", () => {
    expect(cardOf(node("card", "card")).drawing).toBeUndefined();
    const drawn = cardOf(node("component", "card"));
    expect(drawn.drawing?.markup).toContain("<");
    expect(drawn.title).toBe("The component");
  });

  it("gives an atlas and an ArchiMate container the same component", () => {
    expect(containerOf(node("zone", "zone"))).toMatchObject({ toggleLabel: "Collapse The zone", collapsed: false });
    expect(containerOf(node("group", "zone"))).toMatchObject({ toggleLabel: "Collapse group", drawing: { toggle: { profile: "Archimate" } } });
  });

  it("lets the notation decide what folds", () => {
    expect(cardOf(node("card", "card")).toggle?.label).toBe("Collapse The card");
    expect(cardOf(node("component", "card")).toggle?.label).toBe("Collapse component");
    expect(cardOf(node("junction", "card")).toggle).toBeUndefined();
    expect(cardOf(node("card", "card"), { foldableCards: false }).toggle).toBeUndefined();
  });

  it("never folds the authored legend of an r7 view", () => {
    const legend = node("zone", "zone", { presentation: { form: "legend", anatomy: "v2", text: { title: "Legend" } } });
    expect(containerOf(legend, { r7Connectors: true }).toggleLabel).toBeUndefined();
  });

  it("resizes a drawing during a transition without painting it again", () => {
    const target = node("component", "card");
    const drawing = drawElement(target, context())!;
    const element = sceneElement(target, () => ({ width: 50, height: 25 }), context(), drawing);
    if (element.role !== "card") throw new Error("expected a card");
    expect(element.props.drawing?.markup).toBe(drawing.markup);
    expect(element.props.drawing?.svg?.["viewBox"]).toBe("0 0 50 25");
  });

  it("bounds the camera of a document written in one notation only", () => {
    const pure = { ...document, entities: entity("component", "archimate@2", "application-component") } as unknown as SemanticDocument;
    expect(sceneNotation(pure).scale).toEqual({ max: expect.any(Number), min: expect.any(Number) });
    expect(sceneNotation(document).scale).toBeUndefined();
  });
});
