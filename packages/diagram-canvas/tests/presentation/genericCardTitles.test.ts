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
import { renderCardSvgFromPresentation } from "../../src/presentation/renderCardSvg.js";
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

it("gives the rewrapped body room between a recovered title and the footer in direct SVG", () => {
  const title = "InterdepartmentalRequestCoordinationAndEscalationAcrossSeveralOperatingRegions"
    + "IncludingSupplementaryReviewForDisputedDecisionsAndRequestsThatRequireWrittenAuthorization"
    + "FromTheSupervisingOfficeBeforeTheyCanBeResolved";
  const body = "Check every request for policy exceptions before agreeing on a response with the local team.";
  const card = { form: "card", text: { title, body, footer: "Service desk" } } as const;
  const render = (profile?: string) => {
    const output = renderCardSvgFromPresentation(card, { entityId: "entity:desk", profile });
    if (output.kind !== "card" || output.result.kind !== "rendered") throw new Error("Expected a rendered card");
    return output.result;
  };
  const original = render();
  const recovered = render("generic@2");
  expect(original.diagnostics).toContainEqual(expect.objectContaining({ slot: "title", reason: "truncated" }));
  expect(recovered.layout.headerBlockHeight).toBeGreaterThan(original.layout.headerBlockHeight);
  expect(recovered.layout.body.length).toBeGreaterThan(original.layout.body.length);
  expect(recovered.layout.title.map(({ text }) => text).join("")).toBe(title);
  expect(recovered.layout.body.map(({ text }) => text).join(" ")).toBe(body);
  expect(recovered.layout.bodyBottom).toBeLessThan(recovered.layout.ruleY!);
  expect(recovered.svg).toContain(">Service desk</text>");
  expect(recovered.diagnostics).not.toContainEqual(expect.objectContaining({ code: "card-overflow" }));
});
