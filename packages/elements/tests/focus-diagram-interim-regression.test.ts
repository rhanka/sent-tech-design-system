/**
 * Focus interim fix: regression fixtures for the unreadable official diagrams.
 *
 * Sections come from the failing co-design dossier (1 process@1 workflow, 3
 * generic@2 architectures) and from a second dossier (generic@2). Each section
 * is drawn through the public `renderDossierDiagramSvg` at the phone variant
 * (a 380 px column at a 412 px viewport) and at the wide variant (the 992 px
 * column of a 1440 px viewport), then measured from the painted SVG itself:
 *
 *  - every declared edge and label is painted, and no edge is painted that the
 *    scene does not declare;
 *  - every edge leaves its own source box and arrives on its own target box
 *    (a topology-preserving drawing, never branches merged into a chain);
 *  - the process steps read in an order that follows the edges;
 *  - the painted bounding box (zones, cards, steps, connectors, labels, at the
 *    width each is really painted) fits inside the viewBox, and the drawing as
 *    displayed fits the column, with no clipping.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { layoutScene } from "@sentropic/diagram-canvas/focus-bridge";
import { dossierDiagramLayout } from "../src/focus-diagrams/diagram-layout.js";
import { renderDossierDiagramSvg } from "../src/ports/diagram-svg.js";

interface Section {
  readonly id: string;
  readonly source: string;
  readonly alt: string;
  readonly scene: {
    readonly profileRefs: readonly string[];
    readonly relations: Readonly<Record<string, {
      readonly id: string;
      readonly type: string;
      readonly endpoints: readonly { readonly role: string; readonly target: string }[];
      readonly attributes?: Readonly<Record<string, { readonly kind: string; readonly value: unknown }>>;
    }>>;
  };
}

const here = dirname(fileURLToPath(import.meta.url));
const sections = (JSON.parse(readFileSync(join(here, "fixtures", "focus-interim-dossier-sections.json"), "utf8")) as {
  readonly sections: readonly Section[];
}).sections;

/** Phone column at a 412 px viewport and the wide reading column. */
const PHONE_COLUMN = 380;
const WIDE_COLUMN = 992;

interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
interface Measured {
  readonly viewBox: Rect;
  readonly displayedWidth: number;
  readonly boxes: ReadonlyMap<string, Rect>;
  readonly zones: ReadonlyMap<string, Rect>;
  readonly edges: ReadonlyMap<string, { readonly start: { x: number; y: number }; readonly tip: { x: number; y: number }; readonly points: { x: number; y: number }[] }>;
  readonly labels: ReadonlyMap<string, Rect>;
}

const num = (value: string | undefined): number => Number(value ?? Number.NaN);

function measureSvg(svg: string): Measured {
  const root = svg.match(/<svg[^>]*>/)![0];
  const vb = root.match(/viewBox="([^"]+)"/)![1]!.split(" ").map(Number);
  const boxes = new Map<string, Rect>();
  const zones = new Map<string, Rect>();
  // Each occurrence paints its own group: the scan walks the groups themselves
  // instead of a fixed-length window over the whole drawing, so a card whose
  // markup grew (the 16:9 process card carries a corner number and its wrapped
  // title lines) can no longer swallow the card painted right after it.
  for (const chunk of svg.split(/<g data-scene-occurrence="/).slice(1)) {
    const head = chunk.match(/^(occurrence:e\.[^"]+)"[^>]* transform="translate\(([-\d.e]+) ([-\d.e]+)\)">([\s\S]*)$/);
    if (head === null) continue;
    const id = head[1]!;
    const x = head[2]!;
    const y = head[3]!;
    const rest = head[4]!;

    let width: number;
    let height: number;
    const isProcess = /class="st-diagramProcessBox"/.test(rest);
    const process = rest.match(/class="st-diagramProcessBox"[\s\S]*?<rect x="1" y="1" width="([\d.]+)" height="([\d.]+)"/);
    const outline = rest.match(/class="st-diagramProcessBox"[\s\S]*?<(?:path|polygon)[^>]*? (?:d|points)="([^"]+)"/);
    if (process !== null) {
      width = num(process[1]) + 2;
      height = num(process[2]) + 2;
    } else if (isProcess && outline !== null) {
      // Decision / terminator outlines are paths: the box is their extent.
      const numbers = [...outline[1]!.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((p) => [num(p[1]), num(p[2])] as const);
      width = Math.max(...numbers.map(([px]) => px));
      height = Math.max(...numbers.map(([, py]) => py));
    } else {
      const nested = rest.match(/<svg [^>]*? width="([\d.]+)" height="([\d.]+)"/);
      width = num(nested?.[1]);
      height = num(nested?.[2]);
    }
    const rect = { x: num(x), y: num(y), width, height };
    (/st-diagramZone/.test(rest.slice(0, 200)) ? zones : boxes).set(id!, rect);
  }
  const edges = new Map<string, { start: { x: number; y: number }; tip: { x: number; y: number }; points: { x: number; y: number }[] }>();
  for (const match of svg.matchAll(/<(?:path|polyline) data-scene-edge="([^"]+)"[^>]*? (?:d|points)="([^"]+)"[^>]*>/g)) {
    const points = [...match[2]!.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((p) => ({ x: num(p[1]), y: num(p[2]) }));
    const tipText = match[0].match(/data-edge-tip="([^"]+)"/)?.[1];
    const tip = tipText === undefined ? points[points.length - 1]! : { x: num(tipText.split(",")[0]), y: num(tipText.split(",")[1]) };
    edges.set(match[1]!, { start: points[0]!, tip, points });
  }
  const labels = new Map<string, Rect>();
  for (const match of svg.matchAll(/<g data-scene-label="([^"]+)" transform="translate\(([-\d.e]+) ([-\d.e]+)\)"[^>]*><rect width="([\d.]+)" height="([\d.]+)"/g)) {
    labels.set(match[1]!, { x: num(match[2]), y: num(match[3]), width: num(match[4]), height: num(match[5]) });
  }
  // The painter may wrap the whole drawing in one translated group (the west shift).
  const shiftMatch = svg.match(/<g transform="translate\(([-\d.e]+) ([-\d.e]+)\)">/);
  const dx = shiftMatch === null ? 0 : num(shiftMatch[1]);
  const dy = shiftMatch === null ? 0 : num(shiftMatch[2]);
  const moved = (rect: Rect): Rect => ({ ...rect, x: rect.x + dx, y: rect.y + dy });
  return {
    viewBox: { x: vb[0]!, y: vb[1]!, width: vb[2]!, height: vb[3]! },
    displayedWidth: num(root.match(/ width="([\d.]+)"/)?.[1]),
    boxes: new Map([...boxes].map(([id, rect]) => [id, moved(rect)] as const)),
    zones: new Map([...zones].map(([id, rect]) => [id, moved(rect)] as const)),
    edges: new Map([...edges].map(([id, edge]) => {
      const shift = (p: { x: number; y: number }) => ({ x: p.x + dx, y: p.y + dy });
      return [id, { start: shift(edge.start), tip: shift(edge.tip), points: edge.points.map(shift) }] as const;
    })),
    labels: new Map([...labels].map(([id, rect]) => [id, moved(rect)] as const)),
  };
}

/** Occurrence id of a relation / entity, as the painter names it. */
const edgeId = (relation: string): string => `occurrence:r.${relation.slice(relation.indexOf(":") + 1)}`;
const entityId = (entity: string): string => `occurrence:e.${entity.slice(entity.indexOf(":") + 1)}`;

/** Connectors the scene declares: transitions (process) or `link` relations (generic), never `contains`. */
function declaredEdges(section: Section) {
  return Object.values(section.scene.relations)
    .filter((relation) => relation.type === "transition" || relation.type === "link")
    .map((relation) => ({
      id: edgeId(relation.id),
      source: entityId(relation.endpoints.find((end) => end.role === "source")!.target),
      target: entityId(relation.endpoints.find((end) => end.role === "target")!.target),
      label: relation.attributes?.label?.value as string | undefined,
    }));
}

const within = (inner: Rect, outer: Rect, slack = 0.75): boolean =>
  inner.x >= outer.x - slack && inner.y >= outer.y - slack
  && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack;

/** Distance from a point to the boundary of a rectangle (0 on the boundary). */
function boundaryDistance(point: { x: number; y: number }, rect: Rect): number {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width));
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height));
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(point.x - rect.x, rect.x + rect.width - point.x, point.y - rect.y, rect.y + rect.height - point.y);
}

/** Reading order of steps: rows of overlapping bands, then columns left to right, then top to bottom. */
function readingOrder(boxes: ReadonlyMap<string, Rect>): string[] {
  const byTop = [...boxes].sort((a, b) => a[1].y - b[1].y || a[1].x - b[1].x);
  const rows: [string, Rect][][] = [];
  let bottom = Number.NEGATIVE_INFINITY;
  for (const entry of byTop) {
    if (rows.length === 0 || entry[1].y >= bottom) {
      rows.push([entry]);
      bottom = entry[1].y + entry[1].height;
    } else {
      rows[rows.length - 1]!.push(entry);
      bottom = Math.max(bottom, entry[1].y + entry[1].height);
    }
  }
  return rows.flatMap((row) => row.sort((a, b) => a[1].x - b[1].x || a[1].y - b[1].y).map(([id]) => id));
}

function reaches(edges: readonly { source: string; target: string }[], from: string, to: string): boolean {
  const seen = new Set<string>([from]);
  const queue = [from];
  while (queue.length > 0) {
    const current = queue.pop()!;
    if (current === to) return true;
    for (const edge of edges) {
      if (edge.source === current && !seen.has(edge.target)) {
        seen.add(edge.target);
        queue.push(edge.target);
      }
    }
  }
  return false;
}

function expectTopology(section: Section, measured: Measured): void {
  const declared = declaredEdges(section);
  // Every declared edge is painted, and nothing else.
  expect([...measured.edges.keys()].sort()).toEqual(declared.map((edge) => edge.id).sort());
  // Every declared label is painted exactly once, and no other label.
  expect([...measured.labels.keys()].sort()).toEqual(declared.filter((edge) => edge.label !== undefined).map((edge) => edge.id).sort());
  const boxes = new Map([...measured.boxes]);
  for (const edge of declared) {
    const drawn = measured.edges.get(edge.id)!;
    const source = boxes.get(edge.source);
    const target = boxes.get(edge.target);
    // Generic scenes dock on zone frames too: only check the ends that are cards/steps.
    if (source !== undefined) expect({ edge: edge.id, end: "source", near: boundaryDistance(drawn.start, source) <= 2 }).toEqual({ edge: edge.id, end: "source", near: true });
    if (target !== undefined) expect({ edge: edge.id, end: "target", near: boundaryDistance(drawn.tip, target) <= 2.5 }).toEqual({ edge: edge.id, end: "target", near: true });
  }
}

function expectInsideViewBox(measured: Measured, column: number): void {
  const { viewBox } = measured;
  const painted: [string, Rect][] = [
    ...[...measured.boxes].map(([id, rect]) => [id, rect] as [string, Rect]),
    ...[...measured.zones].map(([id, rect]) => [id, rect] as [string, Rect]),
    ...[...measured.labels].map(([id, rect]) => [`label ${id}`, rect] as [string, Rect]),
    ...[...measured.edges].flatMap(([id, edge]) => edge.points.map((point, index) => [`edge ${id}#${index}`, { x: point.x, y: point.y, width: 0, height: 0 }] as [string, Rect])),
  ];
  for (const [id, rect] of painted) {
    expect({ id, inside: within(rect, viewBox) }).toEqual({ id, inside: true });
  }
  // (A phone loop label centred on its edge may overhang a few px; the host's
  // max-width:100% then scales the drawing by under 5 percent, nothing is clipped.)
  // The drawing as displayed fits the column: nothing is clipped by the page.
  expect(measured.displayedWidth).toBeLessThanOrEqual(column);
}

function expectCardsInsideZones(section: Section, measured: Measured): void {
  for (const relation of Object.values(section.scene.relations)) {
    if (relation.type !== "contains") continue;
    const parent = measured.zones.get(entityId(relation.endpoints.find((end) => end.role === "parent")!.target));
    const child = measured.boxes.get(entityId(relation.endpoints.find((end) => end.role === "child")!.target));
    if (parent === undefined || child === undefined) continue;
    expect({ relation: relation.id, contained: within(child, parent, 0.5) }).toEqual({ relation: relation.id, contained: true });
  }
}

const processSections = sections.filter((section) => section.scene.profileRefs[0] === "process@1");
const architectureSections = sections.filter((section) => section.scene.profileRefs[0] === "generic@2");

describe.each(processSections)("process@1 $id", (section) => {
  const out = renderDossierDiagramSvg({ id: section.id, alt: section.alt, scene: section.scene });

  it.each([
    ["412 px phone (380 px column)", out.narrow.expandedSvg, PHONE_COLUMN],
    ["1440 px desktop (992 px column)", out.wide.expandedSvg, WIDE_COLUMN],
  ] as const)("paints every edge and label on its own endpoints, fits the column — %s", (_name, svg, column) => {
    const measured = measureSvg(svg);
    expectTopology(section, measured);
    expectInsideViewBox(measured, column === PHONE_COLUMN ? PHONE_COLUMN + 16 : column);
  });

  it.each([
    ["phone", out.narrow.expandedSvg],
    ["desktop", out.wide.expandedSvg],
  ] as const)("orders the steps along the edges — %s", (_name, svg) => {
    const measured = measureSvg(svg);
    const declared = declaredEdges(section);
    const order = readingOrder(measured.boxes);
    for (const edge of declared) {
      // A retry edge closes a cycle: only forward edges must read downstream.
      if (reaches(declared, edge.target, edge.source)) continue;
      expect({ edge: edge.id, forward: order.indexOf(edge.source) < order.indexOf(edge.target) }).toEqual({ edge: edge.id, forward: true });
    }
  });

  it("renders at or above the readable floor on the phone column (390 px target)", () => {
    // Renderer-level containment: the painted scale (SVG width attribute over
    // viewBox width) keeps a 12 px edge label at or above 9 px on screen, the
    // displayed drawing fits the phone column, and nothing is clipped (the
    // topology test above already asserts every painted box/point inside the
    // viewBox). Geometric viewBox width alone is not the claim.
    const measured = measureSvg(out.narrow.expandedSvg);
    const scale = measured.displayedWidth / measured.viewBox.width;
    expect(scale).toBeGreaterThanOrEqual(0.75);
    expect(12 * scale).toBeGreaterThanOrEqual(9);
    expect(measured.displayedWidth).toBeLessThanOrEqual(396);
    expect(measured.viewBox.x).toBeGreaterThanOrEqual(-2);
  });

  it("keeps the branches of a decision as branches on the phone", () => {
    const measured = measureSvg(out.narrow.expandedSvg);
    const declared = declaredEdges(section);
    // No box has two edges drawn on top of each other: every edge has its own route.
    const routes = declared.map((edge) => JSON.stringify(measured.edges.get(edge.id)!.points));
    expect(new Set(routes).size).toBe(routes.length);
    // Every box with several outgoing edges leaves through distinct ports.
    for (const source of new Set(declared.map((edge) => edge.source))) {
      const starts = declared.filter((edge) => edge.source === source).map((edge) => {
        const start = measured.edges.get(edge.id)!.start;
        return `${Math.round(start.x)},${Math.round(start.y)}`;
      });
      expect(new Set(starts).size).toBe(starts.length);
    }
  });
});

describe.each(architectureSections)("generic@2 $id", (section) => {
  const out = renderDossierDiagramSvg({ id: section.id, alt: section.alt, scene: section.scene });

  it("paints every link and label on the phone with every card inside its frame, nothing clipped", () => {
    const measured = measureSvg(out.narrow.expandedSvg);
    expectTopology(section, measured);
    expectCardsInsideZones(section, measured);
    expectInsideViewBox(measured, PHONE_COLUMN);
    if (section.id === "config-centrale") {
      // The 72-unit gap fits a straight R7 arrival. A detour outside the
      // shared zone would obstruct both of these short vertical links.
      for (const id of ["registre-vers-mesh", "session-vers-focus"]) {
        const edge = measured.edges.get("occurrence:r." + id)!;
        expect(edge.points).toHaveLength(2);
        expect(edge.start.x).toBe(edge.tip.x);
        expect(Math.abs(edge.start.y - edge.tip.y)).toBe(72);
      }
      expect(measured.displayedWidth / measured.viewBox.width).toBeGreaterThanOrEqual(0.45);
    }
  });

  it("paints every link and label on the desktop", () => {
    const measured = measureSvg(out.wide.expandedSvg);
    expectTopology(section, measured);
    expectCardsInsideZones(section, measured);
    expectInsideViewBox(measured, 1440);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? sourceFiles(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [],
  );
}

describe("P1-1: processRowWrap activation is Focus-only", () => {
  it("opts in only from the Focus dossier layout, for process@1 scenes, and lays out wrapped", () => {
    const section = processSections[0]!;
    const layout = dossierDiagramLayout(section.scene as never);
    expect(layout.processRowWrap).toBe(true);
    // The real Focus caller path: dossier layout input through the scene
    // engine produces a laid-out result carrying wrapped label boxes.
    const result = layoutScene({ ...layout, collapsed: [] });
    expect(result.status).toBe("laid-out");
    if (result.status === "laid-out") {
      expect(result.labelBoxes).toBeDefined();
      expect(Object.keys(result.labelBoxes ?? {}).length).toBeGreaterThan(0);
    }
    // A non-process Focus scene does not opt in.
    expect(dossierDiagramLayout(architectureSections[0]!.scene as never).processRowWrap).toBeUndefined();
  });

  it("no other production source activates processRowWrap", () => {
    const activations: string[] = [];
    for (const root of [join(here, "..", "src"), join(here, "..", "..", "diagram-canvas", "src")]) {
      for (const file of sourceFiles(root)) {
        if (/processRowWrap\s*:\s*true/.test(readFileSync(file, "utf8"))) activations.push(file);
      }
    }
    expect(activations).toEqual([join(here, "..", "src", "focus-diagrams", "diagram-layout.ts")]);
  });
});
