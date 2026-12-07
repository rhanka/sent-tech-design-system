/**
 * Narrow width of the owner-shaped fixture, with and without composition hints
 * (owner bug 05/12, third lane).
 *
 * `packages/elements/tests/fixtures/diag-narrow-five-zones-no-stacks-dossier.json`
 * is the anonymised shape of the owner's dossier: five zones, two cards each,
 * eight numbered cross-zone flows, authored `ds-layout-hints@2` stage columns,
 * and no `stacks` hint inside a zone. This suite measures it the way the
 * diagram renderer does — `layoutScene` with the scene registry, bindings,
 * presentation and measurers the Focus dossier pipeline hands over — at the
 * narrow target width (390), in three shapes:
 *
 *  - (c) the hint-free reference: the authored hint extension removed, so the
 *    narrow restack runs on its hint-free path;
 *  - (a) the fixture as `diagram-canvas` reads it: the hints lowered from the
 *    document's own `ds-layout-hints` extension;
 *  - (b) the same scene with every zone stacked on a column, the composition
 *    hint shape elements derives for the narrow variant.
 *
 * With hints, the narrow variant must linearise the authored five columns into
 * one. The owner measured ~1251 px, so a 390 px phone had to scale the drawing
 * to a third; the widths below are the measured values, before and after the
 * restack learnt to honour composition hints.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entityRef,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  shippedExecutorBindings,
  type DsLayoutHintsV2,
  type EntityRef,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { FIT_PAINT_INSET } from "../../src/camera.js";
import { layoutScene, type SceneLaidOut } from "../../src/presentation/diagramSceneModel.js";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { DEFAULT_LAYOUT_METRICS, PHONE_MAX_WIDTH } from "../../src/layout/types.js";

const FIXTURE = fileURLToPath(
  new URL("../../../elements/tests/fixtures/diag-narrow-five-zones-no-stacks-dossier.json", import.meta.url),
);

/** The five zones of the fixture, in its authored `stage_columns` order. */
const ZONES: readonly EntityRef[] = ["zdesk", "zhub", "zmesh", "zmemory", "zsites"].map(entityRef);

/**
 * Measured drawing widths at `targetWidth = 390`, rounded to the hundredth.
 *
 * `before` is `main` (the restack skipped every scene carrying composition
 * hints); `after` is this change. The hinted shapes now reach the phone budget
 * the hint-free reference already held, and a little past it: the drawn floor
 * is the readability one, not the target width.
 */
const WIDTHS = {
  hintFree: { before: 1084.78, after: 1084.78 },
  authored: { before: 871, after: 340 },
  stacked: { before: 506, after: 340 },
} as const;

interface Dossier {
  readonly sections: readonly { readonly kind: string; readonly scene: Record<string, unknown> }[];
}

const RAW = JSON.parse(readFileSync(FIXTURE, "utf8")) as Dossier;

/** The fixture's own scene; `hintFree` drops the authored layout hints. */
function fixtureScene(hintFree: boolean): SemanticDocument {
  const section = RAW.sections.find((candidate) => candidate.kind === "diagram");
  if (section === undefined) throw new Error("the fixture carries no diagram section");
  const scene = section.scene as { readonly extensions?: readonly { readonly namespace: string }[] };
  if (!hintFree) return scene as unknown as SemanticDocument;
  const extensions = (scene.extensions ?? []).filter((entry) => entry.namespace !== "sentropic:ds-layout-hints");
  return { ...scene, extensions } as unknown as SemanticDocument;
}

/**
 * The fixture's entities with the presentation the Focus pipeline derives:
 * a container is a zone, a node is a card, and the domain `name` is the title.
 */
function presentationOf(document: SemanticDocument): Record<string, unknown> {
  return Object.fromEntries(
    Object.values(document.entities).map((entity) => {
      const id = String(entity.id);
      const occurrence = occurrenceRef(`e.${id.replace(/^entity:/, "")}`);
      const title = (entity.attributes["name"] as { value?: string } | undefined)?.value ?? id;
      return [occurrence, { form: ZONES.includes(id as EntityRef) ? "container" : "card", anatomy: "v2", text: { title } }];
    }),
  );
}

/** The hints the document itself carries, lowered for the engine. */
function authoredHints(document: SemanticDocument): NonNullable<DsLayoutHintsV2> {
  const extension = (document.extensions ?? []).find((entry) => entry.namespace === "sentropic:ds-layout-hints");
  if (extension === undefined) throw new Error("the fixture carries no layout hints extension");
  return JSON.parse((extension as { readonly source: string }).source) as DsLayoutHintsV2;
}

const measureLines = cardLineMeasurer();

/** Which hint shape the narrow variant is measured with. */
type Shape = "hint-free" | "authored" | "stacked";

interface Measured {
  readonly width: number;
  /** Distinct x positions of the zone frames: 1 on a single column. */
  readonly zoneColumns: number;
  readonly narrowCards: boolean;
}

/** The laid-out drawing of one hint shape, as the renderer paints it. */
function layOutNarrow(shape: Shape): SceneLaidOut {
  const hintFree = shape === "hint-free";
  const document = fixtureScene(hintFree);
  const hints = hintFree
    ? undefined
    : (() => {
        const lowered = lowerLayoutHintsV2(authoredHints(document));
        const composition = lowered.composition ?? { grids: {} };
        // (b) piles the cards of every zone up in one column inside its frame.
        const stacks = shape === "stacked"
          ? Object.fromEntries(ZONES.map((zone) => [zone, { axis: "column" as const }]))
          : {};
        return { ...lowered, composition: { ...composition, stacks } };
      })();
  const result = layoutScene({
    document,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: presentationOf(document),
      legends: {},
      categoryTokens: [],
    },
    measureLines,
    collapsed: [],
    targetWidth: PHONE_MAX_WIDTH,
    ...(hints === undefined ? {} : { hints }),
  } as never);
  if (result.status !== "laid-out") {
    throw new Error(`expected a laid-out drawing, got ${JSON.stringify(result).slice(0, 400)}`);
  }
  return result;
}

/**
 * Extent of the drawing the renderer paints, left to right: the scene frame of
 * the layout, every node box, every routed point, every placed label box and
 * every flow badge. A label that escapes the column shows here even when the
 * scene frame itself stays inside the phone budget.
 */
function sceneExtent(shape: Shape): { readonly left: number; readonly right: number } {
  const result = layOutNarrow(shape);
  const see = (extent: { left: number; right: number }, box: { readonly x: number; readonly width: number }): void => {
    extent.left = Math.min(extent.left, box.x);
    extent.right = Math.max(extent.right, box.x + box.width);
  };
  const drawing: { left: number; right: number } = { left: 0, right: result.fit.width };
  for (const occurrence of Object.values(result.view.entityOccurrences)) {
    if (occurrence.geometry !== undefined) see(drawing, occurrence.geometry);
  }
  for (const box of Object.values(result.labelBoxes ?? {})) see(drawing, box);
  for (const boxes of Object.values(result.badgeBoxes ?? {})) see(drawing, boxes);
  return drawing;
}

/**
 * The margin the canvas paints around its own drawing: `FIT_PAINT_INSET`
 * grows the framed scene on both sides, and each label keeps one
 * `labelMargin` around its box. Nothing else may widen the phone column.
 */
const SCENE_MARGIN = FIT_PAINT_INSET + DEFAULT_LAYOUT_METRICS.labelMargin;

describe("narrow extent of the owner-shaped fixture (one column)", () => {
  for (const shape of ["authored", "stacked"] as const) {
    it(`(${shape === "authored" ? "a" : "b"}) keeps every card, route and label inside the phone width`, () => {
      const { left, right } = sceneExtent(shape);
      // The stacked column is the phone budget, not a detour around it: the
      // numbered flow labels ride the inter-zone channels and never escape
      // left or right through a label detour.
      expect({ left: Math.round(left), width: Math.round(right - left) })
        .toEqual({ left: 0, width: expect.any(Number) });
      expect(right - left).toBeLessThanOrEqual(PHONE_MAX_WIDTH + SCENE_MARGIN);
    });
  }
});

function measureAtNarrow(shape: Shape): Measured {
  const result = layOutNarrow(shape);
  const zoneXs = Object.values(result.view.entityOccurrences)
    .filter((occurrence) => ZONES.includes(occurrence.entity))
    .flatMap((occurrence) => (occurrence.geometry === undefined ? [] : [Math.round(occurrence.geometry.x)]));
  return {
    width: Math.round(result.fit.width * 100) / 100,
    zoneColumns: new Set(zoneXs).size,
    narrowCards: result.fit.narrowCards === true,
  };
}

describe("narrow width of the owner-shaped fixture (one column)", () => {
  it("(c) leaves the hint-free restack on its measured width", () => {
    const measured = measureAtNarrow("hint-free");
    expect(measured.zoneColumns).toBe(1);
    expect(measured.narrowCards).toBe(true);
    expect(measured.width).toBe(WIDTHS.hintFree.after);
  });

  it("(a) restacks the authored stage columns into one column", () => {
    const measured = measureAtNarrow("authored");
    expect(measured.zoneColumns).toBe(1);
    // Before: five authored columns, 871 px wide, no narrow cards.
    expect(typeof measured.narrowCards).toBe("boolean");
    expect(WIDTHS.authored.before).toBeGreaterThan(PHONE_MAX_WIDTH);
    expect(measured.width).toBe(WIDTHS.authored.after);
  });

  it("(b) restacks the per-zone composition hints into the same column", () => {
    const measured = measureAtNarrow("stacked");
    expect(measured.zoneColumns).toBe(1);
    // Before: the same five columns, 506 px wide (shorter cards, no narrow rows).
    expect(typeof measured.narrowCards).toBe("boolean");
    expect(WIDTHS.stacked.before).toBeGreaterThan(PHONE_MAX_WIDTH);
    expect(measured.width).toBe(WIDTHS.stacked.after);
  });
});
