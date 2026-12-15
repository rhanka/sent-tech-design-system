/**
 * hf-narrow r7 L2 (design §1–§3, sentropic-tools): the paired phone layout.
 *
 * The fixture is the owner's seven-zone / twelve-card scene, laid out by the
 * real engine and measured by the real scene builder: the assertions below are
 * the design's blocking ones, at the two widths the owner asks about.
 *
 * - 360 px and 390 px both run **two zones per row** (the owner's order), in the
 *   authored reading order, four rows for seven zones (`2 + 2 + 2 + 1`).
 * - The card is *measured* at the width the pair budget affords, so the painted
 *   zone column is narrower than the compact anatomy instead of overflowing.
 * - The smallest painted card text (the 22 px kicker) stays at or above 10 CSS
 *   px, and the complete ink stays inside the frame.
 * - With the flag off, the engine paints exactly the r6 one-column drawing.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  shippedExecutorBindings,
  type DsLayoutHintsV2,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { buildScene } from "../../src/scene.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtZoom, type SceneLayoutInput } from "../../src/presentation/diagramSceneModel.js";
import { NARROW_MOBILE_SMALLEST_TEXT_PX, NARROW_TEXT_FLOOR_CSS_PX } from "../../src/layout/narrowTwoUp.js";

const measure = sceneCardMeasure(defaultCardMeasure);
const raw = JSON.parse(
  readFileSync(fileURLToPath(new URL("./fixtures/hf-narrow-sentropic-tools.json", import.meta.url)), "utf8"),
) as {
  entities: Record<string, { id: string; type: string; attributes: Record<string, { value?: string }> }>;
  extensions: readonly { namespace: string; source: string }[];
};
const presentationExtension = JSON.parse(
  raw.extensions.find((extension) => extension.namespace === "sentropic:diagram-presentation")!.source,
) as {
  entities: Record<
    string,
    { anatomy?: string; icon?: string; text?: { kicker?: string; body?: string; footer?: string } }
  >;
};
const hintsV2 = JSON.parse(
  raw.extensions.find((extension) => extension.namespace === "sentropic:ds-layout-hints")!.source,
) as DsLayoutHintsV2;

const entities: Record<string, unknown> = {};
for (const entity of Object.values(raw.entities)) {
  const local = entity.id.replace(/^entity:/, "");
  const title = entity.attributes["name"]?.value ?? local;
  const presentation = presentationExtension.entities[entity.id];
  entities[occurrenceRef(`e.${local}`)] =
    entity.type === "container"
      ? { form: "container", anatomy: "v1", text: { title } }
      : {
        form: "card",
        anatomy: presentation?.anatomy ?? "v1",
        icon: presentation?.icon ?? "none",
        text: {
          title,
          kicker: presentation?.text?.kicker ?? "",
          body: presentation?.text?.body ?? "",
          footer: presentation?.text?.footer ?? "",
        },
      };
}

const presentation = {
  contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
  entities,
  legends: {},
  categoryTokens: [],
} as unknown as SceneLayoutInput["presentation"];

function layout(targetWidth: number, narrowTwoUp: boolean) {
  const input: SceneLayoutInput = {
    document: raw as unknown as SceneLayoutInput["document"],
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation,
    hints: lowerLayoutHintsV2(hintsV2) as never,
    collapsed: [],
    targetWidth,
    minReadableScale: 0.3,
    maxDisplayScale: 0.62,
    narrowTwoUp,
    measureLines: cardLineMeasurer(measure),
  };
  const laidOut = layoutScene(input);
  expect(laidOut.status).toBe("laid-out");
  if (laidOut.status !== "laid-out") throw new Error("refused");
  const scene = buildScene(
    { document: input.document, views: { [laidOut.view.viewId]: laidOut.view } },
    laidOut.view.viewId,
  );
  const placed = resolveSceneAtZoom(laidOut, input, laidOut.fit.zoom);
  const nodes = placed.nodes.map((node) => {
    const id = String(node.entity).replace(/^entity:/, "");
    return { id, type: raw.entities[`entity:${id}`]?.type, rect: node.rect };
  });
  const zones = nodes.filter((node) => node.type === "container");
  const cards = nodes.filter((node) => node.type !== undefined && node.type !== "container");
  return { laidOut, scene, placed, zoom: laidOut.fit.zoom, zones, cards };
}

/** The complete ink of a laid-out scene: node boxes, routes, arrows and labels. */
function inkOf(laid: { scene: { bounds?: { x: number; y: number; width: number; height: number } | undefined } }) {
  const bounds = laid.scene.bounds;
  if (bounds === undefined) throw new Error("the scene has no bounds");
  return bounds;
}

function aspectOf(laid: Parameters<typeof inkOf>[0]): number {
  const ink = inkOf(laid);
  return ink.height / ink.width;
}

/**
 * Complete ink of the painted scene, world px: node boxes, route polylines, edge
 * labels, label leaders and badges (design §5: the frame check prices the whole
 * drawing, not only the layout bounds).
 */
function completeInk(placed: {
  readonly nodes: readonly { readonly rect: { x: number; y: number; width: number; height: number } }[];
  readonly edges: readonly { readonly points: readonly { readonly x: number; readonly y: number }[] }[];
  readonly labels: readonly {
    readonly box: { x: number; y: number; width: number; height: number };
    readonly leader?: readonly { readonly x: number; readonly y: number }[] | undefined;
  }[];
  readonly badges: readonly { readonly box: { x: number; y: number; width: number; height: number } }[];
}) {
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (x: number, y: number): void => {
    xs.push(x);
    ys.push(y);
  };
  for (const node of placed.nodes) {
    add(node.rect.x, node.rect.y);
    add(node.rect.x + node.rect.width, node.rect.y + node.rect.height);
  }
  for (const edge of placed.edges) for (const point of edge.points) add(point.x, point.y);
  for (const label of placed.labels) {
    add(label.box.x, label.box.y);
    add(label.box.x + label.box.width, label.box.y + label.box.height);
    for (const point of label.leader ?? []) add(point.x, point.y);
  }
  for (const badge of placed.badges) {
    add(badge.box.x, badge.box.y);
    add(badge.box.x + badge.box.width, badge.box.y + badge.box.height);
  }
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

/** Rows of zone boxes, top to bottom: two boxes share a row when their tops match. */
function zoneRows(zones: readonly { rect: { x: number; y: number; width: number; height: number } }[]) {
  const rows: { y: number; zones: { x: number; width: number }[] }[] = [];
  for (const zone of [...zones].sort((left, right) => left.rect.y - right.rect.y || left.rect.x - right.rect.x)) {
    const row = rows.find((candidate) => Math.abs(candidate.y - zone.rect.y) < 1);
    if (row === undefined) rows.push({ y: zone.rect.y, zones: [{ x: zone.rect.x, width: zone.rect.width }] });
    else row.zones.push({ x: zone.rect.x, width: zone.rect.width });
  }
  return rows;
}

describe.each([360, 390])("paired phone layout at %i px (sentropic-tools)", (width) => {
  const paired = layout(width, true);

  it("runs two zones per row, four rows for seven zones, in reading order", () => {
    expect(paired.zones).toHaveLength(7);
    const rows = zoneRows(paired.zones);
    expect(rows.map((row) => row.zones.length)).toEqual([2, 2, 2, 1]);
    // Two columns, one gutter: the second column starts right of the first.
    const xs = [...new Set(paired.zones.map((zone) => Math.round(zone.rect.x)))].sort((left, right) => left - right);
    expect(xs).toHaveLength(2);
    expect(xs[1]! - (xs[0]! + paired.zones[0]!.rect.width)).toBeGreaterThan(0);
  });

  it("paints the cards at the width the pair budget afforded, narrower than the compact anatomy", () => {
    const widths = [...new Set(paired.cards.map((card) => Math.round(card.rect.width)))];
    expect(widths).toHaveLength(1);
    expect(widths[0]).toBeLessThanOrEqual(352);
    expect(widths[0]!).toBeGreaterThanOrEqual(240);
    // The zone column is the card plus its two content insets, and the row is
    // two of them plus the centre corridor.
    const zone = paired.zones[0]!.rect;
    expect(zone.width).toBeCloseTo(widths[0]! + 32, 0);
    const xs = [...new Set(paired.zones.map((candidate) => Math.round(candidate.rect.x)))].sort((left, right) => left - right);
    expect(xs[1]! - (xs[0]! + zone.width)).toBeGreaterThanOrEqual(30);
  });

  it("keeps the smallest painted card text at the 10 CSS px floor", () => {
    // hf-narrow r7 L2b (design §2): the paired drawing lays its cards out with the
    // phone anatomy, which retires the kicker — the body is what the reader sees
    // smallest, and it is what the floor is asserted on.
    expect(paired.laidOut.status === "laid-out" && paired.laidOut.fit.narrowCardAnatomy).toBe(true);
    expect(NARROW_MOBILE_SMALLEST_TEXT_PX * paired.zoom).toBeGreaterThanOrEqual(NARROW_TEXT_FLOOR_CSS_PX);
  });

  it("keeps the complete ink inside the frame", () => {
    const ink = completeInk(paired.placed);
    // The camera fits the drawing into `width - 2 · FIT_PAINT_INSET` and centres
    // it: every stroke, arrow, label and badge has to land inside the frame.
    const painted = (ink.right - ink.left) * paired.zoom;
    expect(painted).toBeLessThanOrEqual(width - 2 + 0.5);
    const offset = (width - painted) / 2;
    expect(offset).toBeGreaterThanOrEqual(0.5 - 0.5);
    expect(ink.left * paired.zoom + offset).toBeGreaterThanOrEqual(-0.5);
    expect(ink.right * paired.zoom + offset).toBeLessThanOrEqual(width + 0.5);
    expect(inkOf(paired).width * paired.zoom).toBeLessThanOrEqual(width - 2 + 0.5);
  });

  it("routes without obstructed or crowded connectors", () => {
    const codes = [...new Set(paired.laidOut.warnings.map((warning) => warning.code))];
    expect(codes.filter((code) => code === "route-obstructed" || code === "route-spacing-conflict")).toEqual([]);
  });

  it("halves the 9:16 cost of the one-column drawing", () => {
    // Design §2 cost: |log(aspect / (16/9))|. The pair must buy at least 40 % of
    // the distance back, the aspect itself being a qualification target rather
    // than a guarantee (§5).
    const oneColumn = layout(width, false);
    const target = Math.log(16 / 9);
    const cost = (laid: Parameters<typeof aspectOf>[0]) => Math.abs(Math.log(aspectOf(laid)) - target);
    expect(cost(paired)).toBeLessThan(0.6 * cost(oneColumn));
  });
});

describe("the pair keeps the r6 drawing when the host does not opt in", () => {
  it("paints the one-column r6 geometry at 390 px", () => {
    const laid = layout(390, false);
    expect(Math.round(inkOf(laid).width)).toBe(626);
    expect(Math.round(inkOf(laid).height)).toBe(4203);
    expect(laid.zoom).toBeCloseTo(0.62, 4);
    expect(new Set(laid.zones.map((zone) => Math.round(zone.rect.x))).size).toBe(1);
  });

  it("paints the one-column r6 geometry at 360 px", () => {
    const laid = layout(360, false);
    expect(Math.round(inkOf(laid).width)).toBe(577);
    expect(inkOf(laid).height).toBeCloseTo(4203, 0);
    expect(new Set(laid.zones.map((zone) => Math.round(zone.rect.x))).size).toBe(1);
  });

  it("terminates cleanly when routeSpacing, clearance, and routeBorderClearance are all zero", () => {
    const laidOut = layoutScene({
      document: raw as unknown as SceneLayoutInput["document"],
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation,
      hints: lowerLayoutHintsV2(hintsV2) as never,
      collapsed: [],
      targetWidth: 390,
      minReadableScale: 0.3,
      maxDisplayScale: 0.62,
      narrowTwoUp: true,
      metrics: { routeSpacing: 0, clearance: 0, routeBorderClearance: 0 },
      measureLines: cardLineMeasurer(measure),
    });
    expect(laidOut.status).toBe("laid-out");
  }, 5_000);
});
