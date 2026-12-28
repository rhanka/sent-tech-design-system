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
import {
  CARD_GEOMETRY, COMPLETE_CARD_GEOMETRY, cardLineMeasurer, defaultCardMeasure, lineBoxHeight, sceneCardMeasure, type CardLayout,
} from "../../src/presentation/diagramCardModel.js";
import { renderCardSvgFromPresentation } from "../../src/presentation/renderCardSvg.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { atlasTitles } from "../../test-support/atlasTitles.js";

function expectFullSize(card: CardLayout) {
  const height = lineBoxHeight(CARD_GEOMETRY.title.size);
  for (const [index, line] of card.title.entries()) {
    expect(line.size).toBe(32);
    if (index > 0) expect(line.baseline - card.title[index - 1]!.baseline).toBe(height);
  }
  expect(card.title.at(-1)!.baseline + height - 32).toBeLessThanOrEqual(card.bodyArea.top);
  expect(card.bodyBottom).toBeLessThanOrEqual(card.bodyArea.bottom);
}

it("uses the free height of the original Atlas card for three full-size lines", () => {
  const title = "Coordination interservices des demandes urgentes";
  const output = renderCardSvgFromPresentation({ form: "card", anatomy: "v2", text: { title } },
    { entityId: "entity:coordination", profile: "generic@2" });
  if (output.kind !== "card" || output.result.kind !== "rendered") throw new Error("Expected a rendered card");
  const { layout } = output.result;
  expect(layout.box).toEqual({ width: 460, height: 200 });
  expect(layout.title.map(line => line.text)).toEqual(["Coordination", "interservices des", "demandes urgentes"]);
  expectFullSize(layout);
});

it("uses one width increment when both the heading and the description overflow", () => {
  const title = "Route registre MCP par app (cible)";
  const card = { form: "card", text: {
    kicker: "Service", title, body: "Portée de lecture\nAccès délégué", detail: "Audit des accès", footer: "MCP",
  } } as const;
  const output = renderCardSvgFromPresentation(card, { entityId: "entity:route", profile: "generic@2" });
  if (output.kind !== "card" || output.result.kind !== "rendered") throw new Error("Expected a rendered card");
  const { layout } = output.result;
  expect(layout.title.map(line => line.text).join(" ")).toBe(title);
  expectFullSize(layout);
  expect(layout.box.width).toBe(CARD_GEOMETRY.width + COMPLETE_CARD_GEOMETRY.widthStep);
  expect(layout.box.height).toBeGreaterThan(CARD_GEOMETRY.height);
  expect(layout.body).toHaveLength(CARD_GEOMETRY.allocatedLines.body);
  expect(layout.bodyBottom).toBeLessThan(layout.ruleY!);
});

for (const locale of ["fr", "en"] as const) {
  it.each([320, 390, 1440])(`keeps the ${locale} cluster-mesh titles whole at 32 px in SVG at %i`, targetWidth => {
    const input = atlasTitles(locale);
    const seen: string[] = [];
    const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
    const { svg, scene } = renderSceneSvg({ ...input, measureLines, targetWidth }, {
      onComponentLayout(node, card) {
        if (!("title" in card)) throw new Error("Expected a card");
        const { title, body, footer } = input.presentation.entities[node.occurrence]!.text;
        seen.push(node.occurrence);
        expect(card.title.map(line => line.text).join(" ")).toBe(title);
        expect(card.title.length).toBeLessThanOrEqual(2);
        expectFullSize(card);
        expect(card.box).toMatchObject({ width: node.rect.width, height: node.rect.height });
        expect(card.body.map(line => line.text).join(" ")).toBe(body);
        expect(card.footerLines.map(line => line.text).join(" ")).toBe(footer);
        expect(card.bodyBottom).toBeLessThan(card.ruleY!);
      },
    });
    expect(seen.sort()).toEqual(Object.keys(input.presentation.entities).sort());
    expect(scene.nodes.some(node => node.rect.height > CARD_GEOMETRY.height)).toBe(true);
    expect(svg).toContain('font-size="32"');
  });
}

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
  expectFullSize(card!);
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
  expectFullSize(recovered.layout);
  expect(recovered.layout.body.length).toBeGreaterThan(original.layout.body.length);
  expect(recovered.layout.title.map(({ text }) => text).join("")).toBe(title);
  expect(recovered.layout.body.map(({ text }) => text).join(" ")).toBe(body);
  expect(recovered.layout.bodyBottom).toBeLessThan(recovered.layout.ruleY!);
  expect(recovered.svg).toContain(">Service desk</text>");
  expect(recovered.diagnostics).not.toContainEqual(expect.objectContaining({ code: "card-overflow" }));
});
