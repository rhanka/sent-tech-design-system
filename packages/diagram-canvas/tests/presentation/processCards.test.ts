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
  PROCESS_BOX_GEOMETRY,
  declaredProcessCategorySwatch,
  measureProcessBox,
  processCardTint,
  processNumberInset,
  renderProcessBoxSvg,
  renderProcessCardSvg,
  type ProcessBoxModel,
  type ProcessBoxVariant,
} from "../../src/presentation/process.js";
import { PROCESS_BOX_BOUNDS, PROCESS_CARD_BOUNDS } from "../../src/layout/process.js";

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

it.each([390, 1440])("paints the complete subtitles in a vertical process at %i px", (targetWidth) => {
  const base = workflow();
  const subtitles = {
    "entity:qualify": "revue par deux spécialistes",
    "entity:decide": "acceptation du dossier",
  };
  const document = {
    ...base,
    entities: Object.fromEntries(Object.entries(base.entities).map(([id, step]) => [
      id,
      id in subtitles
        ? { ...step, attributes: { ...step.attributes, subtitle: text(subtitles[id as keyof typeof subtitles]) } }
        : step,
    ])),
    extensions: [createProcessFlowExtension({ direction: "TB" })],
  };
  const rendered = render(document, { targetWidth });
  expect(rendered.result.status).toBe("laid-out");
  for (const [id, subtitle] of Object.entries(subtitles)) {
    const box = rendered.scene.nodes.find((node) => node.entity === id)?.processBox;
    expect(box?.direction).toBe("top-to-bottom");
    expect(box?.subtitleLines.join(" ")).toBe(subtitle);
    expect(box?.width).toBe((box?.height ?? 0) * 16 / 9);
    for (const line of box!.subtitleLines) expect(rendered.svg).toContain(`>${line}</text>`);
  }
});

/** A step card measured from scratch, no document plumbing: the painter's own input. */
const cardModel = (
  variant: ProcessBoxVariant,
  options: {
    readonly width?: number;
    readonly height?: number;
    readonly title?: string;
    readonly titleLines?: readonly string[];
    readonly subtitleLines?: readonly string[];
    readonly stepNumber?: string;
  } = {},
): ProcessBoxModel => {
  const title = options.title ?? "Qualification";
  const width = options.width ?? PROCESS_CARD_BOUNDS.minWidth;
  return {
    kind: "flow-node",
    variant,
    title,
    titleLines: options.titleLines ?? [title],
    subtitleLines: options.subtitleLines ?? [],
    width,
    height: options.height ?? (width * PROCESS_CARD_BOUNDS.aspectHeight) / PROCESS_CARD_BOUNDS.aspectWidth,
    direction: "left-to-right",
    ...(options.stepNumber === undefined ? {} : { stepNumber: options.stepNumber }),
  };
};

interface Pt {
  readonly x: number;
  readonly y: number;
}

interface RectBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The painted corner number as the box it occupies: `y` is the text baseline, so
 * the em box opens one `font-size` above it, and a digit advances ~0.6 em.
 */
const numberBoxOf = (svg: string): RectBox | undefined => {
  const match = /<text x="([\d.]+)" y="([\d.]+)" font-size="([\d.]+)"[^>]*data-process-step-badge=""/.exec(svg);
  if (match === null) return undefined;
  const size = Number(match[3]);
  return { x: Number(match[1]), y: Number(match[2]) - size, width: size * 0.6, height: size };
};

const cornersOf = (box: RectBox): Pt[] => [
  { x: box.x, y: box.y },
  { x: box.x + box.width, y: box.y },
  { x: box.x, y: box.y + box.height },
  { x: box.x + box.width, y: box.y + box.height },
];

const insideRect = (point: Pt, box: RectBox): boolean =>
  point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height;

const insideRoundedRect = (point: Pt, box: RectBox, radius: number): boolean => {
  if (!insideRect(point, box)) return false;
  if (radius <= 0) return true;
  const cx = Math.min(Math.max(point.x, box.x + radius), box.x + box.width - radius);
  const cy = Math.min(Math.max(point.y, box.y + radius), box.y + box.height - radius);
  return Math.hypot(point.x - cx, point.y - cy) <= radius + 1e-9;
};

const insideEllipse = (point: Pt, box: RectBox): boolean =>
  ((point.x - (box.x + box.width / 2)) / (box.width / 2)) ** 2 +
    ((point.y - (box.y + box.height / 2)) / (box.height / 2)) ** 2 <=
  1 + 1e-9;

const insidePolygon = (point: Pt, points: readonly Pt[]): boolean => {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i]!;
    const b = points[j]!;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
};

const parsePoints = (value: string): Pt[] =>
  value
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [x, y] = pair.split(",").map(Number);
      return { x: x!, y: y! };
    });

/** Rectilinear `d` (M/H/L/V/Z) as a polygon: the `document` fold is the only path here. */
const parseRectilinear = (d: string): Pt[] => {
  const points: Pt[] = [];
  let cursor: Pt = { x: 0, y: 0 };
  const tokens = d.match(/[MHVLZ]|-?[\d.]+/g) ?? [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    if (token === "M" || token === "L") {
      cursor = { x: Number(tokens[i + 1]), y: Number(tokens[i + 2]) };
      points.push(cursor);
      i += 2;
    } else if (token === "H") {
      cursor = { x: Number(tokens[i + 1]), y: cursor.y };
      points.push(cursor);
      i += 1;
    } else if (token === "V") {
      cursor = { x: cursor.x, y: Number(tokens[i + 1]) };
      points.push(cursor);
      i += 1;
    }
  }
  return points;
};

/**
 * The outline the painter actually emitted, as a container test: a point is
 * inside when it falls in ANY emitted shape, so a `store` is its body rect plus
 * its rim ellipse, a `subprocess` its outer plus inner rect, and so on.
 */
const outlineOf = (svg: string): ((point: Pt) => boolean) => {
  const tests: ((point: Pt) => boolean)[] = [];
  for (const match of svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"(?: rx="([\d.]+)")?/g)) {
    const box = { x: Number(match[1]), y: Number(match[2]), width: Number(match[3]), height: Number(match[4]) };
    const radius = match[5] === undefined ? 0 : Number(match[5]);
    tests.push((point) => insideRoundedRect(point, box, radius));
  }
  for (const match of svg.matchAll(/<ellipse cx="([\d.]+)" cy="([\d.]+)" rx="([\d.]+)" ry="([\d.]+)"/g)) {
    const box = {
      x: Number(match[1]) - Number(match[3]),
      y: Number(match[2]) - Number(match[4]),
      width: Number(match[3]) * 2,
      height: Number(match[4]) * 2,
    };
    tests.push((point) => insideEllipse(point, box));
  }
  for (const match of svg.matchAll(/<polygon points="([^"]+)"/g)) {
    const points = parsePoints(match[1]!);
    tests.push((point) => insidePolygon(point, points));
  }
  for (const match of svg.matchAll(/<path d="([^"]+)"/g)) {
    const points = parseRectilinear(match[1]!);
    if (points.length >= 3) tests.push((point) => insidePolygon(point, points));
  }
  return (point) => tests.some((test) => test(point));
};

/** Every variant a step card or a lineage node can paint as. */
const VARIANTS: readonly ProcessBoxVariant[] = [
  "task",
  "start",
  "end",
  "decision",
  "subprocess",
  "source",
  "transform",
  "store",
  "sink",
  "document",
];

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

  it("snaps a host-supplied width into the ratio, so direct measurement is 16:9 too", () => {
    const doc = workflow();
    for (const width of [100, 150, 180, 200, 400]) {
      const box = measureProcessBox(doc, entityRef("qualify"), { width, measureLines: cardLineMeasurer() });
      expect(box.width % PROCESS_CARD_BOUNDS.widthStep).toBe(0);
      expect(box.width).toBeGreaterThanOrEqual(PROCESS_CARD_BOUNDS.minWidth);
      expect(box.width).toBeLessThanOrEqual(PROCESS_CARD_BOUNDS.maxWidth);
      expect(box.height).toBe((box.width * PROCESS_CARD_BOUNDS.aspectHeight) / PROCESS_CARD_BOUNDS.aspectWidth);
      expect(box.width / box.height).toBeCloseTo(16 / 9, 6);
    }
    // The 180 px rect from the review measures a 160 x 90 card, never 180 x 101.
    const wide = measureProcessBox(doc, entityRef("qualify"), { width: 180 });
    expect([wide.width, wide.height]).toEqual([PROCESS_CARD_BOUNDS.maxWidth, 90]);
    expect(wide.height).not.toBe(Math.round((180 * 9) / 16));
  });

  it("re-fits the wrapped lines when an explicit width snaps the card narrower", () => {
    const base = createDocument({ documentId: documentRef("archify-narrow-width"), profileRefs: [PROCESS_PROFILE_ID] });
    const doc: SemanticDocument = {
      ...base,
      entities: {
        "entity:wide": {
          id: entityRef("wide"),
          profile: PROCESS_PROFILE_ID,
          type: "step",
          attributes: { name: text("ABCDEFGHIJKLMNO xyz") },
        },
      },
    };
    const measurer = cardLineMeasurer();
    // The public default-parameter path, the one the review probed: with no
    // measurer the module fits lines by its own `approxTextWidth` rule, so the
    // 15-character word really does fit the 128 px column of a 160 px card.
    const natural = measureProcessBox(doc, entityRef("wide"));
    expect([natural.width, natural.height]).toEqual([PROCESS_CARD_BOUNDS.maxWidth, 90]);
    expect(natural.titleLines).toEqual(["ABCDEFGHIJKLMNO", "xyz"]);
    // r5 review P2: the width snapped to the 144 px card but the lines stayed
    // wrapped for the 160 px one, so the 15-character line painted ~117.6 px in
    // a 112 px text column. The ratio snaps, and now the text follows it.
    const snapped = measureProcessBox(doc, entityRef("wide"), { width: PROCESS_CARD_BOUNDS.minWidth });
    expect([snapped.width, snapped.height]).toEqual([PROCESS_CARD_BOUNDS.minWidth, 81]);
    const innerWidth = snapped.width - PROCESS_BOX_BOUNDS.paddingX * 2;
    expect(snapped.titleLines.length).toBeGreaterThan(0);
    for (const line of snapped.titleLines) {
      expect(Array.from(line).length * PROCESS_BOX_BOUNDS.titleSize * 0.56, line).toBeLessThanOrEqual(innerWidth);
    }
    // Same contract with a caller-measured font: the lines are wrapped against
    // the snapped column, so the measurer's own advance fits it too.
    const measuredSnap = measureProcessBox(doc, entityRef("wide"), {
      width: PROCESS_CARD_BOUNDS.minWidth,
      measureLines: measurer,
    });
    expect([measuredSnap.width, measuredSnap.height]).toEqual([PROCESS_CARD_BOUNDS.minWidth, 81]);
    const widthOf = (line: string): number => {
      const measured = measurer({
        text: line,
        role: "title",
        availableWidth: Number.MAX_SAFE_INTEGER,
        allocatedLines: 1,
        folded: false,
      });
      return Math.max(
        Array.from(line).length * PROCESS_BOX_BOUNDS.titleSize * 0.56,
        measured.width * (PROCESS_BOX_BOUNDS.titleSize / 32),
      );
    };
    expect(measuredSnap.titleLines.length).toBeGreaterThan(0);
    for (const line of measuredSnap.titleLines) {
      expect(widthOf(line), line).toBeLessThanOrEqual(innerWidth);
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
    // A square-cornered card keeps the base inset; the baseline sits one number
    // size below it, and the em box never crosses the outline.
    expect(card).toContain(`x="8" y="${PROCESS_BOX_GEOMETRY.numberInset + PROCESS_BOX_GEOMETRY.numberSize}"`);
    expect(card).toContain(`font-size="${PROCESS_BOX_GEOMETRY.numberSize}"`);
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

  it("suppresses the authored step numbers when the flow is unnumbered", () => {
    const base = workflow();
    const doc: SemanticDocument = {
      ...base,
      extensions: [createProcessFlowExtension({ direction: "LR", numbered: false })],
    };
    const rendered = render(doc);
    expect(rendered.result.status).toBe("laid-out");
    // Every step still carries an authored `stepNumber`: the paint drops them all.
    expect(rendered.svg).not.toContain("data-process-step-badge");
    // The measurement drops them too, so no host can read them back from the box.
    const box = measureProcessBox(doc, entityRef("qualify"), { numbered: false });
    expect(box.stepNumber).toBeUndefined();
    expect(renderProcessCardSvg(box)).not.toContain("data-process-step-badge");
    // Numbered is still the default: the same document keeps its numbers.
    expect(render(base).svg).toContain('data-process-step-badge="">2<');
  });

  it("renders a dataflow@1 lineage scene as shaped, neutral nodes", () => {
    const base = createDocument({ documentId: documentRef("dataflow-lineage"), profileRefs: ["dataflow@1"] });
    const node = (id: string, name: string, kind: "source" | "transform" | "store" | "sink" | "document", format?: string) =>
      ({
        id: entityRef(id),
        profile: "dataflow@1" as const,
        type: "node" as const,
        attributes: {
          name: text(name),
          kind: enumeration(kind),
          ...(format === undefined ? {} : { format: text(format) }),
        },
      });
    const flow = (from: string, to: string, label: string) => ({
      id: relationRef(`${from}.${to}`),
      profile: "dataflow@1" as const,
      type: "flow" as const,
      endpoints: [
        { role: "source" as const, target: entityRef(from) },
        { role: "target" as const, target: entityRef(to) },
      ],
      attributes: { label: text(label) },
    });
    const doc: SemanticDocument = {
      ...base,
      entities: {
        "entity:collecte": node("collecte", "Collecte", "source"),
        "entity:normalise": node("normalise", "Normalisation", "transform"),
        "entity:entrepot": node("entrepot", "Entrepôt", "store", "parquet"),
        "entity:export": node("export", "Export", "sink"),
        "entity:contrat": node("contrat", "Contrat de données", "document"),
      },
      relations: {
        "relation:collecte.normalise": flow("collecte", "normalise", "brut"),
        "relation:normalise.entrepot": flow("normalise", "entrepot", "propre"),
        "relation:entrepot.export": flow("entrepot", "export", "quotidien"),
        "relation:contrat.collecte": flow("contrat", "collecte", "cadre"),
      },
    };
    const rendered = render(doc);
    expect(rendered.result.status).toBe("laid-out");
    const nodes = rendered.scene.nodes
      .map((sceneNode) => sceneNode.processBox)
      .filter((box): box is NonNullable<typeof box> => box !== undefined && box.kind === "flow-node");
    expect(nodes).toHaveLength(5);
    // Lineage nodes keep their shaped, text-driven box: never the card ratio.
    for (const box of nodes) {
      expect(box.height).not.toBe((box.width * PROCESS_CARD_BOUNDS.aspectHeight) / PROCESS_CARD_BOUNDS.aspectWidth);
      expect(box.width).toBeGreaterThanOrEqual(PROCESS_BOX_BOUNDS.minWidth);
      expect(box.width).toBeLessThanOrEqual(PROCESS_BOX_BOUNDS.maxWidth);
    }
    // One painter, five shapes: each lineage kind paints its own outline.
    expect([...new Set(nodes.map((box) => box.variant))].sort()).toEqual(["document", "sink", "source", "store", "transform"]);
    expect(rendered.svg).toContain('<polygon points="15,1 ');
    expect(rendered.svg).toContain('data-dataflow-fold=""');
    expect(rendered.svg).toContain("<ellipse ");
    // Neutral stays neutral: no palette is declared, so nothing tints a lineage node.
    const surfaces = [...rendered.svg.matchAll(/data-process-surface="(\w+)"/g)].map((match) => match[1]!);
    expect(surfaces).toHaveLength(5);
    expect(new Set(surfaces)).toEqual(new Set(["neutral"]));
    expect(rendered.svg).not.toContain("color-mix(");
    expect(rendered.svg).toMatchSnapshot();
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

  it("keeps one golden per card state the author can reach", () => {
    const measurer = cardLineMeasurer();
    const title = "Qualification des demandes entrantes";
    const numbered = renderProcessCardSvg(
      measureProcessBox(workflow(), entityRef("close"), { stepNumber: "4", measureLines: measurer }),
    );
    const unnumbered = renderProcessCardSvg(
      measureProcessBox(workflow(), entityRef("close"), { numbered: false, measureLines: measurer }),
    );
    // Partial palette: one category declared, the other still engine-assigned.
    const partial = render(workflow(), {
      categoryTokens: [{ legendRef: entityRef("analyse"), category: "analyse", token: "category2" }],
    });
    // Multiline title plus a subtitle: the 16:9 card the text actually fills.
    const multiline = renderProcessCardSvg(
      cardModel("task", { width: PROCESS_CARD_BOUNDS.maxWidth, title, titleLines: ["Qualification des", "demandes entrantes"], subtitleLines: ["48 h"], stepNumber: "4" }),
    );
    const lettered = renderProcessCardSvg(
      measureProcessBox(workflow("alpha"), entityRef("decide"), { stepNumber: "C", measureLines: measurer }),
    );
    expect(partial.result.status).toBe("laid-out");
    const partialSurfaces = [...partial.svg.matchAll(/<g class="st-diagramProcessBox" data-process-variant="task"[^>]*data-process-category="([^"]+)"[^>]*data-process-surface="(\w+)"/g)].map(
      (match) => [match[1]!, match[2]!] as const,
    );
    expect(partialSurfaces).toHaveLength(4);
    // `analyse` is declared, `demande` is not: exactly the declared cards tint.
    expect(partialSurfaces.filter(([category]) => category === "analyse").every(([, surface]) => surface === "tint")).toBe(true);
    expect(partialSurfaces.filter(([category]) => category === "demande").every(([, surface]) => surface === "neutral")).toBe(true);
    // Goldens: numbered, unnumbered, multiline + subtitle, lettered, partial palette.
    expect(numbered).toMatchSnapshot();
    expect(unnumbered).toMatchSnapshot();
    expect(multiline).toMatchSnapshot();
    expect(lettered).toMatchSnapshot();
    expect(partial.svg).toMatchSnapshot();
    // The opt-outs are visible in the goldens themselves, not only in an assertion.
    expect(numbered).toContain('data-process-step-badge="">4<');
    expect(unnumbered).not.toContain("data-process-step-badge");
    expect(lettered).toContain('data-process-step-badge="">C<');
    expect(multiline).toContain(">48 h<");
  });
});

describe("corner numbers clear the outline of every variant", () => {
  const cardSizes = [
    { width: PROCESS_CARD_BOUNDS.minWidth, height: (PROCESS_CARD_BOUNDS.minWidth * PROCESS_CARD_BOUNDS.aspectHeight) / PROCESS_CARD_BOUNDS.aspectWidth },
    { width: PROCESS_CARD_BOUNDS.maxWidth, height: (PROCESS_CARD_BOUNDS.maxWidth * PROCESS_CARD_BOUNDS.aspectHeight) / PROCESS_CARD_BOUNDS.aspectWidth },
  ] as const;

  for (const variant of VARIANTS) {
    for (const { width, height } of cardSizes) {
      it(`keeps the ${variant} number inside its outline at ${width} × ${height}`, () => {
        const svg = renderProcessBoxSvg(cardModel(variant, { width, height, stepNumber: "7" }));
        const number = numberBoxOf(svg);
        expect(number).toBeDefined();
        const inside = outlineOf(svg);
        for (const corner of cornersOf(number!)) {
          expect(inside(corner)).toBe(true);
        }
      });
    }
  }

  it("only pushes the number right where the outline has no corner", () => {
    const xOf = (variant: ProcessBoxVariant): number =>
      processNumberInset(variant, PROCESS_CARD_BOUNDS.minWidth, (PROCESS_CARD_BOUNDS.minWidth * PROCESS_CARD_BOUNDS.aspectHeight) / PROCESS_CARD_BOUNDS.aspectWidth).x;
    // A square corner keeps the base inset: same x the shaped box always had.
    for (const variant of ["task", "transform", "subprocess", "store", "sink", "document"] as const) {
      expect(xOf(variant)).toBe(PROCESS_BOX_GEOMETRY.numberInset);
    }
    // The capsule cap, the decision chamfer and the source slant each have no
    // corner to sit in, so the number steps right by its own chord.
    expect(xOf("start")).toBe(26);
    expect(xOf("end")).toBe(26);
    expect(xOf("decision")).toBe(22);
    expect(xOf("source")).toBe(21);
    for (const variant of ["start", "end", "decision", "source"] as const) {
      expect(xOf(variant)).toBeGreaterThan(PROCESS_BOX_GEOMETRY.numberInset);
    }
  });

  it("keeps the number legal when the card shrinks to its narrowest", () => {
    // The 16:9 floor is the tightest capsule: the number still clears the cap.
    const svg = renderProcessBoxSvg(cardModel("start", { width: PROCESS_CARD_BOUNDS.minWidth, stepNumber: "12" }));
    const number = numberBoxOf(svg)!;
    expect(number.x + number.width).toBeLessThan(PROCESS_CARD_BOUNDS.minWidth / 2);
    expect(outlineOf(svg)(cornersOf(number)[0]!)).toBe(true);
  });
});

/**
 * r7 review P1. An arrival head is sized from the run it lands on, so a band
 * folded into one reading column — both bypass lanes down the same side, every
 * route docking on a half-length last run — painted 32.889 world units of
 * arrowhead on two of the four edges while the other two took 11 (measured on
 * the real figure in `scratchpad/evidence-1612/pr452`). At 320 px a
 * two-branch diamond keeps its siblings side by side on the narrowest 16:9 card
 * (144 + 24 + 144 = 312 of 320), and every arrival lands on a run long enough
 * that one head never grows out of the class of the others.
 */
describe("process@1 arrowheads stay in one class at a phone width", () => {
  const diamond = (retry: boolean): SemanticDocument => {
    const base = createDocument({
      documentId: documentRef(retry ? "phone-retry-320" : "phone-branch-320"),
      profileRefs: [PROCESS_PROFILE_ID],
    });
    const step = (id: string, name: string, kind: string): SemanticDocument["entities"][string] => ({
      id: entityRef(id),
      profile: PROCESS_PROFILE_ID,
      type: "step",
      attributes: { name: text(name), kind: enumeration(kind) },
    });
    const transition = (from: string, to: string, retryEdge = false): SemanticDocument["relations"][string] => ({
      id: relationRef(`${from}.${to}`),
      profile: PROCESS_PROFILE_ID,
      type: "transition",
      endpoints: [
        { role: "source", target: entityRef(from) },
        { role: "target", target: entityRef(to) },
      ],
      attributes: retryEdge ? { kind: enumeration("retry") } : {},
    });
    return {
      ...base,
      entities: {
        "entity:start": step("start", "Départ", "start"),
        "entity:a": step("a", "ABCDEFGHIJKLMNO", "task"),
        "entity:b": step("b", "B", "task"),
        "entity:end": step("end", "Fin", "end"),
      },
      relations: {
        "relation:start.a": transition("start", "a"),
        "relation:start.b": transition("start", "b"),
        "relation:a.end": transition("a", "end"),
        "relation:b.end": transition("b", "end"),
        ...(retry ? { "relation:end.a": transition("end", "a", true) } : {}),
      },
      extensions: [createProcessFlowExtension({ numbered: false })],
    };
  };

  for (const retry of [false, true]) {
    it(`keeps every 320 px arrival head in one class${retry ? ", retry edge included" : ""}`, () => {
      const rendered = render(diamond(retry), { targetWidth: 320 });
      expect(rendered.result.status).toBe("laid-out");
      // Two-up, on the narrowest 16:9 card: the band is what keeps the routes apart.
      const cards = rendered.scene.nodes
        .map((node) => node.processBox)
        .filter((box): box is NonNullable<typeof box> => box !== undefined && box.kind === "flow-node");
      expect(cards.map((card) => card.width)).toEqual([144, 144, 144, 144]);
      const heads = rendered.scene.edges.map((edge) => edge.head);
      expect(heads.every((head) => head !== undefined)).toBe(true);
      const lengths = heads.map((head) => head!.lengthWorld);
      // The spec head is 14.8 CSS px at a 1x paint: no arrival takes more than
      // 16 world units here, and none is twice the smallest one.
      expect(Math.max(...lengths)).toBeLessThanOrEqual(16);
      expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThanOrEqual(2.2);
      // The head never eats more than two thirds of the run it lands on.
      for (const edge of rendered.scene.edges) {
        const run = edge.points.at(-1)!;
        const previous = edge.points.at(-2)!;
        const lastRun = Math.hypot(run.x - previous.x, run.y - previous.y);
        expect(edge.head!.lengthWorld, `${edge.occurrence} head on a ${lastRun} unit run`).toBeLessThanOrEqual(
          lastRun * 0.67 + 1,
        );
      }
    });
  }
});
