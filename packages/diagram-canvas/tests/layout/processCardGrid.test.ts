/**
 * PR #452 r5: property grid over the `process@1` card layout (16:9 cards).
 *
 * Three review rounds each fixed one narrow case and broke another. This file
 * pins the class instead of a case: every viewport width × title length ×
 * wrapping × numbering × branch shape must hold the same four invariants.
 *
 *  - no relation routes through a card it does not connect;
 *  - siblings share one band whenever the band they paint in fits the target,
 *    and leave it only when even the narrowest 16:9 cards cannot fit it (the
 *    legacy top-to-bottom band: see invariant 2 below); every card sits inside
 *    the band it was given;
 *  - every card keeps the 16:9 ratio exactly, on both axes;
 *  - no emitted title/subtitle line is wider than the card it paints in.
 */
import { describe, expect, it } from "vitest";
import {
  createDocument,
  createProcessFlowExtension,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  PROCESS_PROFILE_ID,
  relationRef,
  shippedExecutorBindings,
  text,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { measureProcessBox } from "../../src/presentation/process.js";
import type { LineMeasurer } from "../../src/layout/measure.js";
import { checkRouteSpacing } from "../../src/layout/routeSpacing.js";
import {
  PROCESS_BOX_BOUNDS,
  PROCESS_CARD_BOUNDS,
  PROCESS_LAYOUT_SPACING,
  layoutProcess,
} from "../../src/layout/process.js";
import type { LayoutOptions } from "../../src/layout/types.js";
import type { LayoutResult } from "../../src/layout/types.js";
import type { Rect, Vec2 } from "../../src/transform.js";

const VIEWPORTS = [320, 340, 360, 390, 414, 430, 768, 1024, 1440] as const;

const TITLES = [
  { id: "1-char", value: "A", length: 1 },
  { id: "6-chars", value: "Étape1", length: 6 },
  { id: "15-chars", value: "ABCDEFGHIJKLMNO", length: 15 },
  { id: "30-chars", value: "Vérifier la pièce du dossier X", length: 30 },
  { id: "long-word", value: "CUSTOMER_MANAGEMENT_VERIFICATION_PIPELINE", length: 41 },
] as const;

interface BranchShape {
  readonly id: string;
  readonly steps: readonly (readonly [string, string])[];
  readonly edges: readonly (readonly [string, string])[];
  /** Sibling sets: one rank of the flow, laid out in one row when the band holds them. */
  readonly siblingSets: readonly (readonly string[])[];
}

const SHAPES: readonly BranchShape[] = [
  {
    id: "linear",
    steps: [
      ["s1", "start"],
      ["s2", "task"],
      ["s3", "end"],
    ],
    edges: [
      ["s1", "s2"],
      ["s2", "s3"],
    ],
    siblingSets: [],
  },
  {
    id: "diamond",
    steps: [
      ["start", "start"],
      ["a", "task"],
      ["b", "task"],
      ["end", "end"],
    ],
    edges: [
      ["start", "a"],
      ["start", "b"],
      ["a", "end"],
      ["b", "end"],
    ],
    siblingSets: [["a", "b"]],
  },
  {
    id: "fork",
    steps: [
      ["start", "start"],
      ["a", "task"],
      ["b", "task"],
      ["c", "task"],
      ["end", "end"],
    ],
    edges: [
      ["start", "a"],
      ["start", "b"],
      ["start", "c"],
      ["a", "end"],
      ["b", "end"],
      ["c", "end"],
    ],
    siblingSets: [["a", "b", "c"]],
  },
  {
    // A cyclic shape: the diamond above plus a retry back edge, the recurring
    // r3/r4/r5 class. A stacked column has no free channel between two cards, so
    // a back edge has to leave the column like a forward skip edge does; when the
    // grid held only acyclic shapes nothing exercised that asymmetric direction.
    id: "retry",
    steps: [
      ["start", "start"],
      ["a", "task"],
      ["b", "task"],
      ["end", "end"],
    ],
    edges: [
      ["start", "a"],
      ["start", "b"],
      ["a", "end"],
      ["b", "end"],
      ["end", "a"],
    ],
    siblingSets: [["a", "b"]],
  },
];

const measurer: LineMeasurer = cardLineMeasurer();

function buildDoc(shape: BranchShape, title: string, numbered: boolean, documentId: string): SemanticDocument {
  const base = createDocument({ documentId: documentRef(documentId), profileRefs: [PROCESS_PROFILE_ID] });
  const entities: Record<string, SemanticDocument["entities"][string]> = {};
  for (const [id, kind] of shape.steps) {
    entities[`entity:${id}`] = {
      id: entityRef(id),
      profile: PROCESS_PROFILE_ID,
      type: "step",
      attributes: { name: text(title), kind: enumeration(kind) },
    };
  }
  const relations: Record<string, SemanticDocument["relations"][string]> = {};
  for (const [from, to] of shape.edges) {
    relations[`relation:${from}.${to}`] = {
      id: relationRef(`${from}.${to}`),
      profile: PROCESS_PROFILE_ID,
      type: "transition",
      endpoints: [
        { role: "source", target: entityRef(from) },
        { role: "target", target: entityRef(to) },
      ],
      attributes: {},
    };
  }
  return { ...base, entities, relations, extensions: [createProcessFlowExtension({ numbered })] };
}

function options(targetWidth: number, wrap: boolean): LayoutOptions {
  return {
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureText: (value) => ({ width: value.length * 7.5, height: 18 }),
    measureLines: measurer,
    targetWidth,
    ...(wrap ? { processRowWrap: true } : {}),
  };
}

/**
 * Strict interior test: a route that only touches a card border does not cross
 * it. Every process route is axis-aligned, so the segment bounding box is the
 * segment.
 */
function segmentCrossesRectInterior(a: Vec2, b: Vec2, rect: Rect, inset = 0.5): boolean {
  const left = Math.min(a.x, b.x);
  const right = Math.max(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const bottom = Math.max(a.y, b.y);
  return (
    left < rect.x + rect.width - inset &&
    right > rect.x + inset &&
    top < rect.y + rect.height - inset &&
    bottom > rect.y + inset
  );
}

const round = (value: number): string => String(Math.round(value * 10) / 10);

describe("phone process routes", () => {
  for (const shape of SHAPES.filter((shape) => shape.siblingSets.length > 0)) {
    // 300 forces even the diamond to stack. At 320 only the fork needs bypass lanes.
    it.each([300, 320, 390])(`${shape.id} keeps distinct parallel routes at least 24 units apart at %i px`, (width) => {
      const doc = buildDoc(shape, "ABCDEFGHIJKLMNO", false, `phone-${shape.id}`);
      const result = layoutProcess(doc, options(width, false));
      expect(result.status).toBe("laid-out");
      if (result.status !== "laid-out") return;
      const routes = shape.edges.map(([source, target]) => {
        const id = `occurrence:r.${source}.${target}`;
        const points = result.view.relationOccurrences[id]!.waypoints ?? [];
        expect(points.length, id).toBeGreaterThan(1);
        // A merged trunk is one line. The checker still compares every separated pair.
        return { id, source, target, points, combGroupId: shape.id };
      });
      const { conflicts } = checkRouteSpacing({ routes, rects: new Map(), routeSpacing: 24 });
      expect(conflicts.filter((c) => c.kind === "parallel-segment-spacing" && c.routes.length === 2)).toEqual([]);
    });
  }
});

describe("process@1 card layout properties", () => {
  it("keeps the grid axes honest", () => {
    for (const title of TITLES) expect(Array.from(title.value).length, title.id).toBe(title.length);
  });

  for (const shape of SHAPES) {
    for (const width of VIEWPORTS) {
      it(`${shape.id} at ${String(width)} px holds every invariant`, () => {
        for (const title of TITLES) {
          for (const wrap of [false, true]) {
            for (const numbered of [false, true]) {
              const label = `${shape.id} @${String(width)} px, title ${title.id}, wrap ${wrap ? "on" : "off"}, numbered ${numbered ? "on" : "off"}`;
              const doc = buildDoc(
                shape,
                title.value,
                numbered,
                `grid-${shape.id}-${String(width)}-${title.id}-${wrap ? "wrap" : "plain"}-${numbered ? "n" : "u"}`,
              );
              const result: LayoutResult = layoutProcess(doc, options(width, wrap));
              expect(result.status, label).toBe("laid-out");
              if (result.status !== "laid-out") continue;
              const view = result.view;
              const cards = new Map<string, Rect>();
              for (const [occurrenceId, occurrence] of Object.entries(view.entityOccurrences)) {
                cards.set(occurrenceId.replace("occurrence:e.", ""), occurrence.geometry);
              }

              // 1. No route crosses a card it does not connect.
              for (const [relationId, occurrence] of Object.entries(view.relationOccurrences)) {
                const route = occurrence.waypoints ?? [];
                const own = new Set(
                  occurrence.endpoints.map((endpoint) => endpoint.occurrence.replace("occurrence:e.", "")),
                );
                for (const [cardId, rect] of cards) {
                  if (own.has(cardId)) continue;
                  for (let index = 1; index < route.length; index += 1) {
                    expect(
                      segmentCrossesRectInterior(route[index - 1]!, route[index]!, rect),
                      `${label}: ${relationId} crosses card ${cardId}`,
                    ).toBe(false);
                  }
                }
              }

              // 2. Siblings share one band whenever the band they paint in fits the
              //    target, and leave it only when even the narrowest 16:9 cards
              //    cannot: a two-branch diamond keeps its siblings side by side at a
              //    phone width by spending `PROCESS_CARD_BOUNDS.minWidth`
              //    (144 + 24 + 144 = 312 of 320 px), never by folding them into one
              //    reading column. Only a set that overflows the target at that
              //    narrowest width stacks — that is what stacking is for.
              //
              // The band is the cross axis of a top-to-bottom flow, and only the
              // legacy TB path is governed by it. Two layouts answer to something
              // else, and stacking in them is their contract rather than an
              // overflow response:
              //  - `left-to-right` puts the next member of a rank below the previous
              //    one, so a rank's siblings always descend the cross axis;
              //  - the wrapped path gives every rank its own row — `wrapEligible` in
              //    `layout/process.ts`: "wraps its ranks onto rows (a phone holds one
              //    rank per row)" — and is chosen exactly when the TB band plus
              //    `NARROW_LABEL_RESERVE` cannot fit a phone column. It is the path
              //    that emits label boxes.
              // Invariant 1 still runs on both, so nothing crosses a card there.
              const legacyTb = result.fit.direction === "top-to-bottom" && result.labelBoxes === undefined;
              for (const siblings of shape.siblingSets) {
                const rects = siblings.map((id) => cards.get(id)!);
                if (legacyTb) {
                  const shareBand = rects.every((rect) => Math.abs(rect.y - rects[0]!.y) < 1e-6);
                  const needed =
                    rects.reduce((sum, rect) => sum + rect.width, 0) +
                    PROCESS_LAYOUT_SPACING.siblingGap * (rects.length - 1);
                  if (shareBand) {
                    // Painted widths, not natural ones: a band that only fits after
                    // the cards were re-measured narrower is still one band. The
                    // phone waterfall owns the band up to 390 px; above it, rule
                    // P-R1 keeps the authored TB frame whatever the band, so the
                    // fit is not the grid's business there.
                    if (width <= 390) {
                      expect(
                        needed,
                        `${label}: siblings ${siblings.join("+")} share a band ${round(needed)} px wide in a ${String(width)} px target`,
                      ).toBeLessThanOrEqual(width);
                    }
                  } else {
                    if (width <= 390) {
                      const narrowest =
                        siblings.length * PROCESS_CARD_BOUNDS.minWidth +
                        PROCESS_LAYOUT_SPACING.siblingGap * (siblings.length - 1);
                      expect(
                        narrowest,
                        `${label}: siblings ${siblings.join("+")} stack although ${round(narrowest)} px of narrowest 16:9 cards fits the ${String(width)} px band`,
                      ).toBeGreaterThan(width);
                    }
                    expect(
                      needed,
                      `${label}: siblings ${siblings.join("+")} stack although ${round(needed)} px fits the ${String(width)} px band`,
                    ).toBeGreaterThan(width);
                  }
                }
                for (const rect of rects) {
                  expect(rect.x, `${label}: card starts left of the frame`).toBeGreaterThanOrEqual(-2);
                  expect(rect.x + rect.width, `${label}: card ends outside the frame`).toBeLessThanOrEqual(
                    result.fit.width + 2,
                  );
                }
              }

              // 3. Every card keeps the 16:9 ratio exactly: the card widths are
              // multiples of `widthStep` and both heights land on whole pixels
              // (144×81, 160×90), so a tolerance here would only hide the 144×82
              // the r2 review caught.
              for (const [cardId, rect] of cards) {
                const ratioHeight = (rect.width * PROCESS_CARD_BOUNDS.aspectHeight) / PROCESS_CARD_BOUNDS.aspectWidth;
                expect(
                  rect.height - ratioHeight,
                  `${label}: card ${cardId} is ${round(rect.width)}×${round(rect.height)}`,
                ).toBe(0);
                expect(rect.width, `${label}: card ${cardId} width`).toBeGreaterThanOrEqual(PROCESS_CARD_BOUNDS.minWidth);
                expect(rect.width, `${label}: card ${cardId} width`).toBeLessThanOrEqual(PROCESS_CARD_BOUNDS.maxWidth);
              }

              // 4. No emitted text line is wider than the card it paints in.
              for (const [cardId] of cards) {
                const box = measureProcessBox(doc, entityRef(cardId), { measureLines: measurer });
                const innerWidth = box.width - PROCESS_BOX_BOUNDS.paddingX * 2;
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
                expect(box.titleLines.length, `${label}: card ${cardId} title lines`).toBeLessThanOrEqual(2);
                for (const line of box.titleLines) {
                  expect(widthOf(line), `${label}: card ${cardId} line "${line}" overflows ${round(innerWidth)} px`).toBeLessThanOrEqual(
                    innerWidth,
                  );
                }
                expect(box.width, `${label}: card ${cardId} measured width`).toBeGreaterThanOrEqual(
                  cards.get(cardId)!.width,
                );
                // A card paints at its own 16:9 width, or — when the band could not
                // hold it and its siblings — at the narrowest 16:9 card, never at a
                // third width: the band spends `minWidth` and only `minWidth`.
                const painted = cards.get(cardId)!;
                if (painted.width !== box.width) {
                  expect(painted.width, `${label}: card ${cardId} narrowed to`).toBe(PROCESS_CARD_BOUNDS.minWidth);
                }
                // The scene measures each card against the rect it paints in, so
                // the same overflow rule holds for a card snapped narrower than
                // its natural width (r5 P2: the lines kept the wider wrap).
                const pinned = measureProcessBox(doc, entityRef(cardId), { width: painted.width, measureLines: measurer });
                expect(pinned.width, `${label}: card ${cardId} snapped width`).toBe(painted.width);
                expect(pinned.height, `${label}: card ${cardId} snapped height`).toBe(painted.height);
                const pinnedInner = pinned.width - PROCESS_BOX_BOUNDS.paddingX * 2;
                for (const line of pinned.titleLines) {
                  expect(
                    widthOf(line),
                    `${label}: card ${cardId} snapped line "${line}" overflows ${round(pinnedInner)} px`,
                  ).toBeLessThanOrEqual(pinnedInner);
                }
              }
            }
          }
        }
      });
    }
  }
});
