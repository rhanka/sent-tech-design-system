import { describe, expect, it } from "vitest";
import {
  createDocument,
  createProcessFlowExtension,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  PROCESS_PROFILE_ID,
  quantity,
  relationRef,
  shippedExecutorBindings,
  text,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import {
  declaredProcessCategorySwatch,
  measureProcessBox,
  processCardTint,
  renderProcessCardSvg,
} from "../../src/presentation/process.js";
import { PROCESS_CARD_BOUNDS } from "../../src/layout/process.js";

/**
 * Archify process cards, the owner's 10/12 decision:
 *
 * - the step background is option B — tinted when the VIEW declares a palette
 *   (`categoryTokens` on the presentation, or the figure `palette`), neutral
 *   otherwise, never always-tinted like Archify's own option C;
 * - the card is 16:9, never the component ratio (`460 × 200`);
 * - the content block is centred, there is no icon, and the optional corner
 *   number (`1`, `2`… or `A`, `B`…) carries no pill and never pushes the text
 *   sideways.
 */

const emptyPresentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: [] as { legendRef: ReturnType<typeof entityRef>; category: string; token: string }[],
};

/** Four steps, three roles, one lane-free LR flow, authored corner numbers. */
function workflow(cardinality: "numeric" | "alpha" = "numeric"): SemanticDocument {
  const base = createDocument({ documentId: documentRef(`archify-${cardinality}`), profileRefs: [PROCESS_PROFILE_ID] });
  const step = (id: string, name: string, category: string, number: string) => ({
    id: entityRef(id),
    profile: PROCESS_PROFILE_ID,
    type: "step",
    attributes: { name: text(name), category: text(category), stepNumber: text(number) },
  });
  return {
    ...base,
    entities: {
      "entity:intake": step("intake", "Demande reçue", "demande", cardinality === "numeric" ? "1" : "A"),
      "entity:qualify": step("qualify", "Qualification", "analyse", cardinality === "numeric" ? "2" : "B"),
      "entity:decide": step("decide", "Arbitrage", "analyse", cardinality === "numeric" ? "3" : "C"),
      "entity:close": step("close", "Décision notifiée", "demande", cardinality === "numeric" ? "4" : "D"),
    },
    relations: {
      "relation:intake.qualify": {
        id: relationRef("intake.qualify"),
        profile: PROCESS_PROFILE_ID,
        type: "transition",
        endpoints: [
          { role: "source", target: entityRef("intake") },
          { role: "target", target: entityRef("qualify") },
        ],
        attributes: { label: text("recevoir") },
      },
      "relation:qualify.decide": {
        id: relationRef("qualify.decide"),
        profile: PROCESS_PROFILE_ID,
        type: "transition",
        endpoints: [
          { role: "source", target: entityRef("qualify") },
          { role: "target", target: entityRef("decide") },
        ],
        attributes: { label: text("instruire") },
      },
      "relation:decide.close": {
        id: relationRef("decide.close"),
        profile: PROCESS_PROFILE_ID,
        type: "transition",
        endpoints: [
          { role: "source", target: entityRef("decide") },
          { role: "target", target: entityRef("close") },
        ],
        attributes: { label: text("notifier") },
      },
    },
    extensions: [createProcessFlowExtension({ direction: "LR" })],
  };
}

/** Two lanes so the flow keeps the global single-level ranking of `process@1`. */
function lanedWorkflow(): SemanticDocument {
  const base = workflow();
  return {
    ...base,
    entities: {
      ...base.entities,
      "entity:l1": {
        id: entityRef("l1"),
        profile: PROCESS_PROFILE_ID,
        type: "lane",
        attributes: { name: text("Guichet"), order: quantity(0, "index") },
      },
      "entity:l2": {
        id: entityRef("l2"),
        profile: PROCESS_PROFILE_ID,
        type: "lane",
        attributes: { name: text("Back-office"), order: quantity(1, "index") },
      },
    },
    relations: {
      ...base.relations,
      "relation:l1.intake": {
        id: relationRef("l1.intake"),
        profile: PROCESS_PROFILE_ID,
        type: "inLane",
        endpoints: [
          { role: "lane", target: entityRef("l1") },
          { role: "step", target: entityRef("intake") },
        ],
        attributes: {},
      },
      "relation:l2.qualify": {
        id: relationRef("l2.qualify"),
        profile: PROCESS_PROFILE_ID,
        type: "inLane",
        endpoints: [
          { role: "lane", target: entityRef("l2") },
          { role: "step", target: entityRef("qualify") },
        ],
        attributes: {},
      },
      "relation:l2.decide": {
        id: relationRef("l2.decide"),
        profile: PROCESS_PROFILE_ID,
        type: "inLane",
        endpoints: [
          { role: "lane", target: entityRef("l2") },
          { role: "step", target: entityRef("decide") },
        ],
        attributes: {},
      },
      "relation:l1.close": {
        id: relationRef("l1.close"),
        profile: PROCESS_PROFILE_ID,
        type: "inLane",
        endpoints: [
          { role: "lane", target: entityRef("l1") },
          { role: "step", target: entityRef("close") },
        ],
        attributes: {},
      },
    },
  };
}

const render = (
  document: SemanticDocument,
  options: {
    readonly palette?: Readonly<Record<string, string>>;
    readonly categoryTokens?: typeof emptyPresentation.categoryTokens;
    readonly targetWidth?: number;
  } = {},
) =>
  renderSceneSvg({
    document,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: { ...emptyPresentation, categoryTokens: options.categoryTokens ?? [] },
    measureLines: cardLineMeasurer(),
    collapsed: [],
    targetWidth: options.targetWidth ?? 1280,
    ...(options.palette === undefined ? {} : { palette: options.palette }),
  });

const tintOf = (svg: string): string | undefined => /\bfill="(color-mix\(in srgb, [^"]*\)")/.exec(svg)?.[1];

describe("process@1 step cards carry the Archify anatomy (owner 10/12)", () => {
  it("lays every step out at exactly 16:9, never the 460 × 200 component ratio", () => {
    for (const document of [workflow(), lanedWorkflow()]) {
      for (const targetWidth of [1440, 390]) {
        const rendered = render(document, { targetWidth });
        expect(rendered.result.status).toBe("laid-out");
        const cards = rendered.scene.nodes
          .map((node) => node.processBox)
          .filter((box): box is NonNullable<typeof box> => box !== undefined && box.kind === "flow-node");
        expect(cards.length).toBe(4);
        for (const box of cards) {
          expect(box.width % PROCESS_CARD_BOUNDS.widthStep).toBe(0);
          expect(box.width).toBeGreaterThanOrEqual(PROCESS_CARD_BOUNDS.minWidth);
          expect(box.width).toBeLessThanOrEqual(PROCESS_CARD_BOUNDS.maxWidth);
          expect(box.height).toBe((box.width * PROCESS_CARD_BOUNDS.aspectHeight) / PROCESS_CARD_BOUNDS.aspectWidth);
          expect(box.width / box.height).toBeCloseTo(16 / 9, 6);
          expect(box.width / box.height).not.toBeCloseTo(460 / 200, 3);
        }
        // The scene rect the host gives the card is the same 16:9 frame.
        for (const node of rendered.scene.nodes) {
          if (node.processBox?.kind !== "flow-node") continue;
          expect(node.rect.width).toBe(node.processBox.width);
          expect(node.rect.height).toBe(node.processBox.height);
        }
      }
    }
  });

  it("paints a neutral surface when the view declares no palette", () => {
    const rendered = render(workflow());
    expect(rendered.result.status).toBe("laid-out");
    const cards = [...rendered.svg.matchAll(/<g class="st-diagramProcessBox"[^>]*>/g)].map((match) => match[0]);
    expect(cards).toHaveLength(4);
    for (const card of cards) {
      expect(card).toContain('data-process-surface="neutral"');
      // The role colour still frames the card; only the surface stays neutral.
      expect(card).toContain("data-process-category=");
    }
    expect(rendered.svg).toContain('fill="var(--st-semantic-surface-raised, #ffffff)"');
    expect(tintOf(rendered.svg)).toBeUndefined();
  });

  it("tints the surface when the presentation declares a category palette", () => {
    const rendered = render(workflow(), {
      categoryTokens: [
        { legendRef: entityRef("demande"), category: "demande", token: "category1" },
        { legendRef: entityRef("analyse"), category: "analyse", token: "category2" },
      ],
    });
    expect(rendered.result.status).toBe("laid-out");
    const cards = [...rendered.svg.matchAll(/<g class="st-diagramProcessBox"[^>]*>/g)].map((match) => match[0]);
    expect(cards).toHaveLength(4);
    for (const card of cards) expect(card).toContain('data-process-surface="tint"');
    const tints = [...rendered.svg.matchAll(/fill="(color-mix\(in srgb, [^"]*\))"/g)].map((match) => match[1]!);
    expect(new Set(tints).size).toBe(2);
    expect(tints.some((tint) => /^color-mix\(in srgb, var\(--st-semantic-data-category1, #[0-9a-f]{6}\) 14%/i.test(tint))).toBe(true);
    expect(tints.some((tint) => /^color-mix\(in srgb, var\(--st-semantic-data-category2, #[0-9a-f]{6}\) 14%/i.test(tint))).toBe(true);
    expect(tints.every((tint) => tint.endsWith("var(--st-semantic-surface-raised, #ffffff))"))).toBe(true);
  });

  it("lets the figure palette declare the tint and win over a presentation entry", () => {
    const rendered = render(workflow(), {
      palette: { analyse: "#0f766e", demande: "category5" },
      categoryTokens: [{ legendRef: entityRef("analyse"), category: "analyse", token: "category2" }],
    });
    expect(rendered.result.status).toBe("laid-out");
    const tints = [...rendered.svg.matchAll(/fill="(color-mix\(in srgb, [^"]*\))"/g)].map((match) => match[1]!);
    // `analyse` follows the prop, `demande` the slot name the prop asks for.
    expect(tints).toContain(processCardTint("#0f766e"));
    expect(tints.some((tint) => /var\(--st-semantic-data-category5, #[0-9a-f]{6}\)/i.test(tint))).toBe(true);
    expect(tints.some((tint) => /var\(--st-semantic-data-category2, #[0-9a-f]{6}\)/i.test(tint))).toBe(false);
  });

  it("centres the block, keeps the corner number out of a pill and never shifts the text", () => {
    const doc = workflow();
    const box = measureProcessBox(doc, entityRef("qualify"), {
      stepNumber: "2",
      measureLines: cardLineMeasurer(),
    });
    const card = renderProcessCardSvg(box);
    // Every text run is centred on the card axis, number included in the count.
    const xs = [...card.matchAll(/<text x="([\d.]+)"/g)].map((match) => Number(match[1]));
    expect(xs.length).toBeGreaterThan(0);
    for (const x of xs.filter((value) => value !== 8)) expect(x).toBe(box.width / 2);
    expect(card.match(/text-anchor="middle"/g)).toHaveLength(box.titleLines.length);
    // The number is a bare text run in the corner: no pill, no rounded badge.
    expect(card).toContain('data-process-step-badge=""');
    expect(card).toContain('y="19"');
    expect(card).not.toMatch(/<rect x="8" y="6"/);
    expect(card).not.toContain("rx=\"10\" fill=\"var(--st-semantic-surface-subtle");
    // Centred vertically too: the block starts as far from the top as it ends from the bottom.
    const firstBaseline = Number(/<text x="[\d.]+" y="([\d.]+)" text-anchor="middle" font-size="14"/.exec(card)?.[1]);
    const blockHeight = box.titleLines.length * 18 + (box.subtitleLines.length > 0 ? 2 + box.subtitleLines.length * 16 : 0);
    expect(firstBaseline - 14).toBeCloseTo((box.height - blockHeight) / 2, 6);
    expect(card).not.toContain("st-diagramCard-icon");
  });

  it("accepts letters as corner numbers", () => {
    const rendered = render(workflow("alpha"));
    expect(rendered.result.status).toBe("laid-out");
    for (const letter of ["A", "B", "C", "D"]) {
      expect(rendered.svg).toContain(`data-process-step-badge="">${letter}</text>`);
    }
    expect(rendered.svg).not.toContain('data-process-step-badge="">1<');
  });

  it("renders the three surfaces as portable golden SVG", () => {
    const neutral = renderProcessCardSvg(
      measureProcessBox(workflow(), entityRef("qualify"), { stepNumber: "2", measureLines: cardLineMeasurer() }),
    );
    const tinted = renderProcessCardSvg(
      measureProcessBox(workflow(), entityRef("qualify"), {
        stepNumber: "2",
        measureLines: cardLineMeasurer(),
        categorySwatches: new Map([
          [
            "analyse",
            declaredProcessCategorySwatch({
              swatchFill: "var(--st-semantic-data-category2, #f28e2b)",
              accent: "var(--st-semantic-data-category2, #f28e2b)",
            }),
          ],
        ]),
      }),
    );
    expect(neutral).toMatchSnapshot();
    expect(tinted).toMatchSnapshot();
    // Byte-stable across runs: the same card, twice, is the same string.
    expect(
      renderProcessCardSvg(
        measureProcessBox(workflow(), entityRef("qualify"), { stepNumber: "2", measureLines: cardLineMeasurer() }),
      ),
    ).toBe(neutral);
  });

  it("leaves dataflow@1 lineage nodes on their shaped, text-driven box", () => {
    const base = createDocument({ documentId: documentRef("dataflow-untouched"), profileRefs: ["dataflow@1"] });
    const doc: SemanticDocument = {
      ...base,
      entities: {
        "entity:store": {
          id: entityRef("store"),
          profile: "dataflow@1",
          type: "node",
          attributes: { name: text("Entrepôt"), kind: enumeration("store") },
        },
      },
      relations: {},
    };
    const box = measureProcessBox(doc, entityRef("store"), { width: 180, height: 60 });
    expect(box.variant).toBe("store");
    expect(box.height).toBe(60);
    expect(box.width / box.height).not.toBeCloseTo(16 / 9, 3);
  });
});
