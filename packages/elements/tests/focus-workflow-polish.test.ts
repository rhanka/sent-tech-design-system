/**
 * Focus / process@1 workflow polish (peer report, 1440 px reading page).
 *
 * Three observable defects, each measured from the painted SVG or from the
 * shipped stylesheet, never from internal state:
 *
 *  - 2a: the arrowheads of a wide process drawing are painted at the 0.45
 *    clearance reference, so a 12 px label sits beside a ~33 px head. They must
 *    be sized at the zoom they are painted at, like the r7 heads. The phone
 *    (narrow) variant keeps its reference sizing.
 *  - 2b: the static / noscript drawing is a block of 972 px inside a 1440 px
 *    reading page and there is no auto margin, so it sticks to the left edge
 *    with a ~470 px gutter on the right. It must be centred.
 *  - 2c: guard. Every link label sits centred on its own route and no foreign
 *    connector is painted under its pill (REQ-R7-33: a label never moves beside
 *    its path behind a leader line).
 *  - 1: the page or host locale wins over the inferred one, for the process@1
 *    role legend and the accessible step table.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { renderProcessTable } from "@sentropic/diagram-canvas/focus-bridge";
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";

interface Section {
  readonly id: string;
  readonly alt: string;
  readonly scene: unknown;
}

const here = dirname(fileURLToPath(import.meta.url));
const sections = (JSON.parse(readFileSync(join(here, "fixtures", "focus-interim-dossier-sections.json"), "utf8")) as {
  readonly sections: readonly Section[];
}).sections;
const section = sections.find((candidate) => candidate.id === "parcours-remise")!;
const scene = readDossierScene(section.id, section.scene);

/** A 1440 px reading page, the frame the peers measured against. */
const PAGE_WIDTH = 1440;
/** The wide reading column the Focus dossier draws in. */
const WIDE_COLUMN = 992;

const pageCss = readFileSync(new URL("../src/element/dom/dossier-page.css", import.meta.url), "utf8");

interface Vec2 { readonly x: number; readonly y: number }
interface Head { readonly id: string; readonly tip: Vec2; readonly length: number; readonly width: number }

const numbers = (path: string): number[] => (path.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);

/** Untrimmed world-space arrowhead triangle, read from its painted `M tip L left L right Z`. */
function heads(svg: string): Head[] {
  return [...svg.matchAll(/<path data-connector-part="head" data-head-for="([^"]*)"[^>]* d="([^"]+)"/g)].map((match) => {
    const values = numbers(match[2]!);
    const [tipX, tipY, leftX, leftY, rightX, rightY] = values as [
      number, number, number, number, number, number,
    ];
    const baseX = (leftX + rightX) / 2;
    const baseY = (leftY + rightY) / 2;
    return {
      id: match[1]!,
      tip: { x: tipX, y: tipY },
      length: Math.hypot(tipX - baseX, tipY - baseY),
      width: Math.hypot(leftX - rightX, leftY - rightY),
    };
  });
}

function rootAttributes(svg: string): Map<string, string> {
  const root = svg.match(/<svg[^>]*>/)![0];
  const attributes = new Map<string, string>();
  for (const match of root.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)) attributes.set(match[1]!, match[2]!);
  return attributes;
}

function labels(svg: string): Map<string, { x: number; y: number; width: number; height: number }> {
  const found = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const match of svg.matchAll(
    /<g data-scene-label="([^"]*)" transform="translate\(([-\d.]+) ([-\d.]+)\)"[^>]*><rect width="([\d.]+)" height="([\d.]+)"/g,
  )) {
    found.set(match[1]!, {
      x: Number(match[2]), y: Number(match[3]), width: Number(match[4]), height: Number(match[5]),
    });
  }
  return found;
}

function routes(svg: string): Map<string, Vec2[]> {
  const found = new Map<string, Vec2[]>();
  for (const match of svg.matchAll(/<path data-scene-edge="([^"]*)"[^>]* d="([^"]+)"/g)) {
    const values = numbers(match[2]!);
    const points: Vec2[] = [];
    for (let index = 0; index < values.length - 1; index += 2) {
      points.push({ x: values[index]!, y: values[index + 1]! });
    }
    found.set(match[1]!, points);
  }
  return found;
}

/** Boxes the drawing paints, keyed by occurrence, read from their translate. */
function boxes(svg: string): Map<string, { x: number; y: number; width: number; height: number }> {
  const found = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const match of svg.matchAll(
    /<g data-scene-occurrence="([^"]+)"[^>]* transform="translate\(([-\d.]+) ([-\d.]+)\)">[\s\S]{0,240}?<rect x="1" y="1" width="([\d.]+)" height="([\d.]+)"/g,
  )) {
    found.set(match[1]!, {
      x: Number(match[2]), y: Number(match[3]), width: Number(match[4]), height: Number(match[5]),
    });
  }
  return found;
}

function segmentDistance(point: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

/**
 * The box body the artist sees: `boxes()` reads the `<rect x="1" y="1">`
 * inside the group's translate, so the painted border sits one world unit in.
 */
function bodyOf(box: { x: number; y: number; width: number; height: number }): { left: number; top: number; right: number; bottom: number } {
  return { left: box.x + 1, top: box.y + 1, right: box.x + 1 + box.width, bottom: box.y + 1 + box.height };
}

/** Distance to the four finite border segments of a box body, never to their lines. */
function distanceToBorder(body: { left: number; top: number; right: number; bottom: number }, point: Vec2): number {
  const corners: readonly [Vec2, Vec2][] = [
    [{ x: body.left, y: body.top }, { x: body.right, y: body.top }],
    [{ x: body.right, y: body.top }, { x: body.right, y: body.bottom }],
    [{ x: body.right, y: body.bottom }, { x: body.left, y: body.bottom }],
    [{ x: body.left, y: body.bottom }, { x: body.left, y: body.top }],
  ];
  return Math.min(...corners.map(([a, b]) => segmentDistance(point, a, b)));
}

/** Liang–Barsky: does the segment cross the box at all? */
function crossesBox(a: Vec2, b: Vec2, box: { x: number; y: number; width: number; height: number }): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let enter = 0;
  let exit = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const ratio = q / p;
    if (p < 0) {
      if (ratio > exit) return false;
      if (ratio > enter) enter = ratio;
    } else {
      if (ratio < enter) return false;
      if (ratio < exit) exit = ratio;
    }
    return true;
  };
  return clip(-dx, a.x - box.x) && clip(dx, box.x + box.width - a.x)
    && clip(-dy, a.y - box.y) && clip(dy, box.y + box.height - a.y) && enter <= exit;
}

const wide = prepareDossierDiagram(section.id, section.alt, scene).expanded.svg;
const narrow = prepareDossierDiagram(section.id, section.alt, scene, { targetWidth: 390 }).expanded.svg;

describe("process@1 wide arrowheads are sized at the zoom they are painted at (item 2a)", () => {
  it("keeps every head within the r7 spec of the 12 px label they sit beside", () => {
    const painted = heads(wide);
    expect(painted.length).toBeGreaterThanOrEqual(11);
    for (const head of painted) {
      // r7 `default` tier is 14.8 × 12.4 CSS px; a head never outgrows the text block it annotates.
      expect(head.length, head.id).toBeLessThanOrEqual(19.2);
      expect(head.width, head.id).toBeLessThanOrEqual(16);
    }
  });

  it("leaves the phone (narrow) variant on the 0.45 reference (PR #441 owns it)", () => {
    const painted = heads(narrow);
    expect(painted.length).toBeGreaterThanOrEqual(11);
    // 14.8 CSS px sized at the clearance reference, unclamped by a short arrival.
    expect(Math.max(...painted.map((head) => head.length))).toBeCloseTo(14.8 / 0.45, 1);
    // And the wide drawing is the only one that gained r7 head sizing.
    expect(Math.max(...painted.map((head) => head.length)))
      .toBeGreaterThan(Math.max(...heads(wide).map((head) => head.length)));
  });
});

describe("the static wide drawing is centred in the 1440 px page (item 2b)", () => {
  it("paints 972 px of a 1440 px page, so only a centring rule keeps it off the left edge", () => {
    const attributes = rootAttributes(wide);
    const painted = Number(attributes.get("width"));
    expect(painted).toBeGreaterThan(WIDE_COLUMN - 40);
    expect(painted).toBeLessThan(PAGE_WIDTH - 100);
    expect(attributes.get("data-viewport-width")).toBe(String(WIDE_COLUMN));
  });

  it("centres the static drawing with an auto inline margin instead of pinning it left", () => {
    const viewport = pageCss.match(/\.st-dossier__diagramViewport\s*>\s*svg\s*\{[^}]*\}/);
    expect(viewport).not.toBeNull();
    expect(viewport![0]).toContain("margin-inline: auto");
    // `display: block` + `max-width: 100%` stay: they are what makes the auto margin apply and safe.
    expect(viewport![0]).toContain("display: block");
    expect(viewport![0]).toContain("max-width: 100%");

    const statics = pageCss.match(/\.st-dossier__diagramNoScript img,\s*\.st-dossier__diagramFallback\s*\{[^}]*\}/);
    expect(statics).not.toBeNull();
    expect(statics![0]).toContain("margin-inline: auto");
    expect(statics![0]).toContain("max-width: 100%");
  });
});

describe("every process link label stays attached to its own link (item 2c guard)", () => {
  it("centres each pill on its own route and paints no foreign connector under it", () => {
    const pills = labels(wide);
    const edges = routes(wide);
    expect(pills.size).toBeGreaterThanOrEqual(11);
    expect(edges.size).toBeGreaterThanOrEqual(11);
    for (const [id, box] of pills) {
      const own = edges.get(id);
      expect(own, `no route painted for ${id}`).toBeDefined();
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      let distance = Number.POSITIVE_INFINITY;
      for (let index = 1; index < own!.length; index += 1) {
        distance = Math.min(distance, segmentDistance(centre, own![index - 1]!, own![index]!));
      }
      expect(distance).toBeLessThanOrEqual(0.5);
      for (const [otherId, points] of edges) {
        if (otherId === id) continue;
        for (let index = 1; index < points.length; index += 1) {
          expect(crossesBox(points[index - 1]!, points[index]!, box), `${otherId} painted under ${id}`).toBe(false);
        }
      }
    }
  });

  it("arrives on the border of the box it joins", () => {
    const painted = boxes(wide);
    const remise = painted.get("occurrence:e.remise")!;
    expect(remise).toBeDefined();
    // The head tip is the dock point: the shaft itself stops one pullback short.
    const head = heads(wide).find((candidate) => candidate.id === "occurrence:r.session-remise")!;
    expect(head).toBeDefined();
    // The dock keeps the 1.5 px box stroke plus its half-stroke clear, so the
    // tip lands a couple of world px outside the geometric border.
    expect(distanceToBorder(bodyOf(remise), head.tip)).toBeLessThanOrEqual(3);
    // The measure is the four finite border segments, not the border lines: a
    // tip that slid along the extension of an edge is off the box, so it must
    // fail here even where the old line-distance read 0.
    const alongTheRightEdge = { x: remise.x + remise.width, y: bodyOf(remise).bottom + 40 };
    expect(Math.abs(alongTheRightEdge.x - (remise.x + remise.width))).toBe(0);
    expect(distanceToBorder(bodyOf(remise), alongTheRightEdge)).toBeGreaterThan(3);
  });
});

describe("the page locale wins over inference (item 1)", () => {
  it("carries the page language into the layout every host mounts", () => {
    const french = prepareDossierDiagram(section.id, section.alt, scene, { locale: "fr-FR" });
    expect(french.layout.locale).toBe("fr-FR");
    // The same tag reaches the live figure through the layout props.
    expect(prepareDossierDiagram(section.id, section.alt, scene).layout.locale).toBeUndefined();
  });

  it("writes the accessible step table in the page locale", () => {
    const doc = (prepareDossierDiagram(section.id, section.alt, scene, { locale: "fr" }).layout.document);
    const french = renderProcessTable(doc, "fr");
    expect(french).toContain("Étapes et transitions");
    expect(french).toContain("Suivant / Condition");
    expect(french).not.toContain("Process steps and transitions");
    const english = renderProcessTable(doc, "en");
    expect(english).toContain("Process steps and transitions");
  });
});
