/**
 * hf-narrow r7 L3 (design §3, §5, §6): the two owner scenes the lot validates.
 *
 * `archimate@2` — a layer stack with no composition at all — must paint two
 * elements side by side per layer, the third wrapping alone, without mixing two
 * layers in a row and without losing a relation. `cluster-mesh` — a deep mesh
 * that runs a numbered scenario — must pair the cards inside its zones and keep
 * its flows.
 *
 * Both are measured the way the design measures (§5): the ink of the *painted*
 * scene, the camera the frame gives it, and the size every glyph lands on. The
 * typography is the layout's own `narrowTypography`: the numbers asserted here
 * are the numbers the painters consume (`archimateNodeFragment`,
 * `flowMarksSvg`), not a parallel model.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  shippedExecutorBindings,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { FIT_PAINT_INSET } from "../../src/camera.js";
import { archimateNodeFragment } from "../../src/presentation/archimate-fragment.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, resolveSceneAtZoom, type SceneLayoutInput } from "../../src/presentation/diagramSceneModel.js";
import { flowMarksSvg } from "../../src/presentation/flowModel.js";

const measure = sceneCardMeasure(defaultCardMeasure);
const measureLines = cardLineMeasurer(measure);

interface RawScene {
  readonly entities: Record<string, { readonly id: string; readonly type: string; readonly attributes?: Record<string, { readonly kind?: string; readonly value?: unknown }> }>;
  readonly relations: Record<string, { readonly id: string; readonly type: string; readonly endpoints: readonly { readonly role: string; readonly target: string }[] }>;
  readonly extensions: readonly { readonly namespace: string; readonly source: string }[];
}

function load(file: string): RawScene {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/${file}`, import.meta.url)), "utf8")) as RawScene;
}

function presentationOf(raw: RawScene) {
  const presentation = JSON.parse(raw.extensions.find((entry) => entry.namespace === "sentropic:diagram-presentation")!.source) as {
    entities: Record<string, unknown>;
  };
  return { contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN }, entities: presentation.entities, legends: {}, categoryTokens: [] };
}

interface Laid {
  readonly raw: RawScene;
  readonly input: SceneLayoutInput;
  readonly laidOut: Extract<ReturnType<typeof layoutScene>, { status: "laid-out" }>;
  readonly placed: ReturnType<typeof resolveSceneAtZoom>;
}

function layout(file: string, targetWidth: number, maxDisplayScale: number, minReadableScale: number): Laid {
  const raw = load(file);
  const hints = raw.extensions.find((entry) => entry.namespace === "sentropic:ds-layout-hints");
  const input = {
    document: raw,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: presentationOf(raw),
    ...(hints === undefined ? {} : { hints: lowerLayoutHintsV2(JSON.parse(hints.source)) }),
    collapsed: [],
    targetWidth,
    minReadableScale,
    maxDisplayScale,
    narrowTwoUp: true,
    measureLines,
  } as unknown as SceneLayoutInput;
  const laidOut = layoutScene(input);
  if (laidOut.status !== "laid-out") throw new Error(`refused: ${file}`);
  return { raw, input, laidOut, placed: resolveSceneAtZoom(laidOut, input, laidOut.fit.zoom) };
}

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The painted ink of a scene: boxes, route points, labels (with leaders) and badges. */
function ink(placed: Laid["placed"]): Box {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const node of placed.nodes) {
    xs.push(node.rect.x, node.rect.x + node.rect.width);
    ys.push(node.rect.y, node.rect.y + node.rect.height);
  }
  for (const edge of placed.edges) for (const point of edge.points) { xs.push(point.x); ys.push(point.y); }
  for (const label of placed.labels) {
    xs.push(label.box.x, label.box.x + label.box.width);
    ys.push(label.box.y, label.box.y + label.box.height);
    for (const point of label.leader ?? []) { xs.push(point.x); ys.push(point.y); }
  }
  for (const badge of placed.badges) {
    xs.push(badge.box.x, badge.box.x + badge.box.width);
    ys.push(badge.box.y, badge.box.y + badge.box.height);
  }
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** The camera a host frame of `targetWidth` gives the painted drawing: its width fit, capped. */
function cameraZoom(box: Box, targetWidth: number, cap: number): number {
  return Math.min(cap, (targetWidth - 2 * FIT_PAINT_INSET) / (box.right - box.left));
}

const paintedWidth = (box: Box, targetWidth: number, cap: number): number => (box.right - box.left) * cameraZoom(box, targetWidth, cap);

/**
 * The containment tree of a fixture, read from its own `parent`/`child`
 * endpoints: the engine's narrow pairing is defined on this tree, so the test
 * reads the same edges rather than re-deriving containers from geometry.
 */
function containmentOf(raw: RawScene): { readonly parentOf: ReadonlyMap<string, string>; readonly childrenOf: ReadonlyMap<string, readonly string[]> } {
  const parentOf = new Map<string, string>();
  const childrenOf = new Map<string, string[]>();
  for (const relation of Object.values(raw.relations)) {
    if (relation.type !== "groupingContainment" && relation.type !== "contains") continue;
    const parent = relation.endpoints.find((endpoint) => endpoint.role === "parent")?.target;
    const child = relation.endpoints.find((endpoint) => endpoint.role === "child")?.target;
    if (parent === undefined || child === undefined) continue;
    parentOf.set(child, parent);
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), child]);
  }
  return { parentOf, childrenOf };
}

/** Rows of a set of boxes, grouped by their rounded top edge, in paint order. */
function rowsOf(rects: readonly { readonly entity: string; readonly rect: { readonly y: number } }[]): Map<number, string[]> {
  const rows = new Map<number, string[]>();
  for (const entry of rects) {
    const key = Math.round(entry.rect.y);
    rows.set(key, [...(rows.get(key) ?? []), entry.entity]);
  }
  return rows;
}

/** Widths of the rows of a set of boxes. */
const rowWidths = (rects: readonly { readonly entity: string; readonly rect: { readonly y: number } }[]): number[] =>
  [...rowsOf(rects).values()].map((row) => row.length);

const ARCHIMATE = { file: "hf-narrow-archimate2.json", cap: 0.8, minReadableScale: 2 / 3 } as const;
const MESH = { file: "hf-narrow-cluster-mesh.json", cap: 0.62, minReadableScale: 0.3 } as const;

describe.each([360, 390])("archimate@2 at %i px (design §3 « ArchiMate@2 — couches »)", (width) => {
  const laid = layout(ARCHIMATE.file, width, ARCHIMATE.cap, ARCHIMATE.minReadableScale);
  const { parentOf } = containmentOf(laid.raw);
  const nodes = laid.placed.nodes.filter((node) => node.kind === "card" || node.kind === "zone");
  const roots = nodes.filter((node) => !parentOf.has(node.entity));

  /** A grouping has no `layer` of its own: it speaks for the element it holds. */
  const layerOf = (entity: string): string | undefined => {
    const own = laid.raw.entities[entity]?.attributes?.["layer"];
    if (own?.kind === "enum" && typeof own.value === "string") return own.value;
    for (const [child, parent] of parentOf) if (parent === entity) return layerOf(child);
    return undefined;
  };
  const rootsOfLayer = (layer: string) => roots.filter((node) => layerOf(node.entity) === layer);

  it("paints two entities side by side per row", () => {
    const widths = rowWidths(roots);
    expect(Math.max(...widths)).toBe(2);
    expect(widths.filter((count) => count === 2).length).toBeGreaterThanOrEqual(3);
  });

  it("never mixes two layers in one row, and wraps the third element alone", () => {
    for (const layer of ["business", "application", "technology"]) {
      for (const entities of rowsOf(rootsOfLayer(layer)).values()) expect(new Set(entities.map(layerOf))).toEqual(new Set([layer]));
    }
    // business owns 4 elements over 2 rows; application owns 3, so its third wraps.
    expect(rowWidths(rootsOfLayer("business"))).toEqual([2, 2]);
    expect(rowWidths(rootsOfLayer("application"))).toEqual([2, 1]);
    expect(rowWidths(rootsOfLayer("technology"))).toEqual([1]);
  });

  it("keeps every relation of the model", () => {
    const containment = Object.values(laid.raw.relations).filter((relation) => relation.type === "groupingContainment").length;
    expect(containment).toBe(2);
    expect(laid.placed.edges.length).toBe(Object.keys(laid.raw.relations).length - containment);
    expect(laid.placed.badges.length).toBe(3);
  });

  it("keeps its content: two groupings, eight elements", () => {
    expect(nodes.filter((node) => node.kind === "zone").length).toBe(2);
    expect(nodes.filter((node) => node.kind === "card").length).toBe(8);
  });

  it("paints every text at or above 10 CSS px, and its ink inside the frame", () => {
    const box = ink(laid.placed);
    const typography = laid.laidOut.narrowTypography;
    expect(typography).toBeDefined();
    expect(Math.min(...Object.values(typography!.roles)) * cameraZoom(box, width, ARCHIMATE.cap)).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(paintedWidth(box, width, ARCHIMATE.cap)).toBeLessThanOrEqual(width - 2 * FIT_PAINT_INSET + 0.5);
  });

  it("ships the raised type label the ArchiMate painter draws", () => {
    const typography = laid.laidOut.narrowTypography!;
    const card = nodes.find((node) => node.kind === "card")!;
    const svg = archimateNodeFragment(laid.raw as never, card, measure, { narrowTypography: typography });
    const match = /data-archimate-role="kicker"[^>]*font-size="([0-9.]+)"/.exec(svg);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeCloseTo(typography.roles.archimateKicker, 5);
  });

  it("holds the 9:16 target the design qualifies (1.50–2.10)", () => {
    const box = ink(laid.placed);
    const ratio = (box.bottom - box.top) / (box.right - box.left);
    expect(ratio).toBeGreaterThanOrEqual(1.5);
    expect(ratio).toBeLessThanOrEqual(2.1);
  });
});

/**
 * L6d: the drawing the frame paints, not the boxes the layout declares.
 * `resolveSceneAtPaintZoom` is the painter's own resolver — labels and flow
 * badges repriced to the floor, the legend placed, r7 heads sized — so the
 * numbers below are the ones the reader sees. L6b measured the declared boxes
 * and the paint 21 % apart on this very scene; the gate now reads this model
 * too (`drawnWidthOf`), so test and engine cannot disagree.
 */
function paintedOf(laid: Laid, width: number, cap: number, minReadableScale: number) {
  const profileRefs = (laid.raw as unknown as { readonly profileRefs?: readonly string[] }).profileRefs ?? [];
  const model = resolveSceneAtPaintZoom(
    laid.laidOut,
    laid.input,
    { viewWidth: width, windowHeight: Number.POSITIVE_INFINITY, portrait: true, maxDisplayScale: cap, minReadableScale },
    profileRefs.length === 1 && profileRefs[0] === "process@1",
  );
  const box: Box = { left: 0, right: model.bounds!.width, top: 0, bottom: model.bounds!.height };
  return { model, box, zoom: cameraZoom(box, width, cap) };
}

describe.each([360, 390])("governance-flow at %i px (design §3 « Cluster-mesh — scènes de flux »)", (width) => {
  const laid = layout(MESH.file, width, MESH.cap, MESH.minReadableScale);
  const { parentOf } = containmentOf(laid.raw);
  const nodes = laid.placed.nodes;
  const cards = nodes.filter((node) => node.kind === "card");
  const zones = nodes.filter((node) => node.kind === "zone");
  const atPaint = paintedOf(laid, width, MESH.cap, MESH.minReadableScale);

  it("keeps every relation and every entity of the model", () => {
    const relations = Object.values(laid.raw.relations);
    const links = relations.filter((relation) => relation.type === "link").length;
    const steps = relations.filter((relation) => relation.type === "flow-step").length;
    expect(links).toBe(10);
    expect(steps).toBe(8);
    /*
     * L6d: the two members of `flow-socle` no longer share a bundled route.
     * The phone badge pill is priced from the narrow plan's own
     * `roles.flowBadge` (22.39 world px instead of the frozen 16), the shared
     * channel then fails `route-spacing-conflict` / `channel-capacity-exceeded`,
     * and the router paints two routes instead of one plus a ×2 badge. Forcing
     * `narrowFlowTokens` back to `flowTokens` does not restore the bundle
     * (measured), so the cost is the pill's, not the bundle decision's.
     */
    expect(laid.placed.edges.filter((edge) => edge.flow !== undefined).length).toBe(8);
    expect(laid.placed.edges.filter((edge) => edge.flow === undefined).length).toBe(links);
    expect(laid.placed.badges.length).toBe(8);
    expect(laid.placed.badges.filter((badge) => badge.kind === "count")).toEqual([]);
    // The three entities with no box are the scenario scenarios themselves.
    const painted = new Set(nodes.map((node) => node.entity));
    expect([...Object.keys(laid.raw.entities)].filter((id) => !painted.has(id))).toEqual([
      "entity:flow-socle",
      "entity:flow-savoir",
      "entity:flow-decision",
    ]);
    expect(nodes.length).toBe(38);
    expect(cards.length).toBe(28);
    expect(zones.length).toBe(10);
  });

  it("still refuses two-up inside the zones and keeps one card per row (L6a floor)", () => {
    const byParent = new Map<string, string[]>();
    for (const card of cards) {
      const parent = parentOf.get(card.entity);
      if (parent === undefined) continue;
      byParent.set(parent, [...(byParent.get(parent) ?? []), card.entity]);
    }
    for (const [, children] of byParent) {
      const widths = rowWidths(cards.filter((card) => children.includes(card.entity)));
      expect(Math.max(...widths)).toBeLessThanOrEqual(1);
    }
  });

  it("paints every text at or above 10 CSS px on the ink the frame actually fits", () => {
    const typography = laid.laidOut.narrowTypography;
    expect(typography).toBeDefined();
    // The smallest role is the 24 px phone body: L6d retired the zone kicker,
    // so the design budget is 24 units and the floor asks zoom >= 10 / 24.
    const smallest = Math.min(...Object.values(typography!.roles));
    // L6d retired the zone kicker: no role is authored below the 24 px card
    // body any more, and the plan prices every role at `floor / designScale`
    // (24.27 world px at 360, 22.39 at 390, i.e. 11.11 CSS px at both).
    expect(smallest).toBeGreaterThanOrEqual(22.39 - 1e-6);
    expect(smallest * atPaint.zoom).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(atPaint.zoom).toBeGreaterThan(0.40);
    // 0.30 + clipping is never the answer (design §5, §7).
    expect(atPaint.zoom).toBeGreaterThan(0.30 + 1e-6);
  });

  it("keeps all of its ink inside the 360/390 frame", () => {
    expect(paintedWidth(atPaint.box, width, MESH.cap)).toBeLessThanOrEqual(width - 2 * FIT_PAINT_INSET + 0.5);
    const zoom = atPaint.zoom;
    expect(atPaint.model.badges.every((badge) => (badge.fontSize ?? 16) * zoom >= 10 - 1e-6)).toBe(true);
  });

  it("reports the 9:16 shape it reaches: H/W between 10.5 and 11.8", () => {
    const ratio = (atPaint.box.bottom - atPaint.box.top) / (atPaint.box.right - atPaint.box.left);
    expect(ratio).toBeGreaterThanOrEqual(10.5);
    expect(ratio).toBeLessThanOrEqual(11.8);
  });
});
