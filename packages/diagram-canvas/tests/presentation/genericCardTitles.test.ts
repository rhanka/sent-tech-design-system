import { expect, it } from "vitest";
import {
  createDocument,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  m3ProfileRegistry,
  shippedExecutorBindings,
  text,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { cardLineMeasurer, type CardLayout } from "../../src/presentation/diagramCardModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

it.each([
  ["Coordination interservices des demandes urgentes", " "],
  ["InterdepartmentalRequestCoordinationAndEscalation", ""],
])("paints the whole generic@2 card title %s inside its laid-out box", (title, separator) => {
  const profile = "generic@2";
  const id = entityRef("coordination");
  const document: SemanticDocument = {
    ...createDocument({ documentId: documentRef("generic-title"), profileRefs: [profile] }),
    entities: { [id]: { id, profile, type: "node", attributes: { name: text(title) } } },
  };
  let card: CardLayout | undefined;
  const rendered = renderSceneSvg({
    document,
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: { "occurrence:e.coordination": { form: "card", anatomy: "v2", text: { title, body: "Délai de réponse", footer: "Suivi" } } },
      legends: {},
      categoryTokens: [],
    },
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureLines: cardLineMeasurer(),
    collapsed: [],
    targetWidth: 1440,
  }, {
    onComponentLayout: (_node, layout) => { if ("title" in layout) card = layout; },
  });
  expect(rendered.result.status).toBe("laid-out");
  expect(rendered.result.view?.presentation?.diagram?.entities["occurrence:e.coordination"]).not.toHaveProperty("completeTitle");
  expect(card?.title.map((line) => line.text).join(separator)).toBe(title);
  for (const line of card!.title) expect(rendered.svg).toContain(`>${line.text}</text>`);
  expect(card?.body.map((line) => line.text).join(" ")).toBe("Délai de réponse");
  expect(card?.footerLines.map((line) => line.text).join(" ")).toBe("Suivi");
  expect(rendered.scene.nodes[0]?.rect).toMatchObject(card!.box);
  expect(card!.title.at(-1)!.baseline).toBeLessThan(card!.body[0]!.baseline);
  expect(card!.body.at(-1)!.baseline).toBeLessThan(card!.footerLines[0]!.baseline);
});

it("preserves the governance title pins when saving and reloading its view", async () => {
  const { governanceDocument, governancePresentation, governanceDepthParityStart } =
    await import("../../../../apps/docs/src/lib/diagram-scenes/governance.js");
  const input = {
    document: governanceDocument, presentation: governancePresentation,
    depthParityStart: governanceDepthParityStart,
    registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
    measureLines: cardLineMeasurer(), collapsed: [], targetWidth: 1440,
  };
  const before = renderSceneSvg(input);
  const saved = JSON.parse(JSON.stringify(before.result.view));
  const pins = Object.entries(governancePresentation.entities)
    .filter(([, entry]) => entry.form === "card" && entry.completeTitle === false);
  expect(pins.length).toBeGreaterThan(0);
  for (const [id] of pins) expect(saved.presentation.diagram.entities[id].completeTitle).toBe(false);
  const after = renderSceneSvg({
    ...input, view: saved,
    presentation: { ...saved.presentation.diagram, entities: Object.fromEntries(
      Object.entries(governancePresentation.entities).map(([id, entry]) => {
        if (entry.form !== "card") return [id, entry];
        const { completeTitle: _savedInView, ...card } = entry;
        return [id, card];
      }),
    ) },
  });
  expect(after.svg).toBe(before.svg);
});

it("leaves a short title's presentation free of an automatic completeTitle pin", () => {
  const profile = "generic@2";
  const id = entityRef("short");
  const document: SemanticDocument = {
    ...createDocument({ documentId: documentRef("short-title"), profileRefs: [profile] }),
    entities: { [id]: { id, profile, type: "node", attributes: { name: text("Store") } } },
  };
  const rendered = renderSceneSvg({
    document,
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: { "occurrence:e.short": { form: "card", text: { title: "Store" } } },
      legends: {},
      categoryTokens: [],
    },
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureLines: cardLineMeasurer(),
    collapsed: [],
  });
  expect(rendered.scene.nodes[0]?.presentation).not.toHaveProperty("completeTitle");
  expect(rendered.svg).toContain(">Store</text>");
});
