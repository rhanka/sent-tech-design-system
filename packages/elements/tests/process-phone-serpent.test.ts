/**
 * Lot L4 (owner 9:16) — `process@1` reads as a serpent on a phone.
 *
 * The owner's complaint (`graphiques verticaux`, the 9:16 rule never applied) on
 * the process path: a 13-step chain was drawn as 13 stacked rows, H/L = 5,93 at
 * the 390 px phone target. §3 of the design makes a linear chain a serpent —
 * two steps per row, odd rows right to left, the row-to-row transition straight
 * down the column it just finished — and keeps the topological ranks for
 * branches, cycles and swimlanes instead of inventing a chain.
 *
 * This file measures the painted SVG, not the layout structs: the drawing the
 * host receives at 360 and 390 px, its aspect ratio, its smallest painted text
 * and its full ink extent inside the viewBox.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";

interface Section {
  readonly id: string;
  readonly alt: string;
  readonly scene: {
    readonly profileRefs: readonly string[];
    readonly entities: Readonly<Record<string, unknown>>;
    readonly relations: Readonly<Record<string, unknown>>;
    readonly presentation?: unknown;
  };
}

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (file: string): readonly Section[] =>
  (JSON.parse(readFileSync(join(here, "fixtures", file), "utf8")) as { readonly sections: readonly Section[] }).sections;

const interim = fixture("focus-interim-dossier-sections.json");
const remote = fixture("diag-narrow-remote-r20-dossier.json");
const sectionOf = (sections: readonly Section[], id: string): Section => {
  const section = sections.find((entry) => entry.id === id);
  if (section === undefined) throw new Error(`missing section ${id}`);
  return section;
};

/** Phone targets the design qualifies at (§5). */
const PHONE_TARGETS = [360, 390] as const;
/** The qualification band of §5: a target, not an acquired measure. */
const ASPECT_BAND = [1.5, 2.1] as const;
/** The typographic floor of §5, CSS px. */
const TEXT_FLOOR = 10;

interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
interface Point { readonly x: number; readonly y: number }
interface Painted {
  readonly viewBox: Rect;
  readonly displayedWidth: number;
  readonly scale: number;
  readonly boxes: ReadonlyMap<string, Rect>;
  readonly edges: ReadonlyMap<string, { readonly points: readonly Point[]; readonly tip: Point }>;
  readonly labels: ReadonlyMap<string, Rect>;
  readonly fontSizes: readonly number[];
}

const num = (value: string | undefined): number => Number(value ?? Number.NaN);

/** Read back what the painter actually drew: boxes, connectors, labels, text sizes. */
function paint(svg: string): Painted {
  const root = svg.match(/<svg[^>]*>/)![0];
  const vb = root.match(/viewBox="([^"]+)"/)![1]!.split(" ").map(Number);
  const viewBox: Rect = { x: vb[0]!, y: vb[1]!, width: vb[2]!, height: vb[3]! };
  // The painter may wrap the whole drawing in one translated group (the west shift).
  const shift = svg.match(/<g transform="translate\(([-\d.e]+) ([-\d.e]+)\)">/);
  const dx = shift === null ? 0 : num(shift[1]);
  const dy = shift === null ? 0 : num(shift[2]);
  const moved = (rect: Rect): Rect => ({ ...rect, x: rect.x + dx, y: rect.y + dy });

  const boxes = new Map<string, Rect>();
  for (const match of svg.matchAll(/data-scene-occurrence="(occurrence:e\.[^"]+)"[^>]* transform="translate\(([-\d.e]+) ([-\d.e]+)\)">([\s\S]{0,700})/g)) {
    const body = match[4]!;
    const outline = body.match(/class="st-diagramProcessBox"[\s\S]*?<(?:path|polygon)[^>]*? (?:d|points)="([^"]+)"/);
    const plain = body.match(/class="st-diagramProcessBox"[\s\S]*?<rect x="1" y="1" width="([\d.]+)" height="([\d.]+)"/);
    let size: { width: number; height: number } | undefined;
    if (plain !== null) size = { width: num(plain[1]) + 2, height: num(plain[2]) + 2 };
    else if (outline !== null) {
      const corners = [...outline[1]!.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((pair) => [num(pair[1]), num(pair[2])] as const);
      size = { width: Math.max(...corners.map(([x]) => x)), height: Math.max(...corners.map(([, y]) => y)) };
    }
    if (size !== undefined) {
      boxes.set(match[1]!, moved({ x: num(match[2]), y: num(match[3]), ...size }));
    }
  }

  const edges = new Map<string, { readonly points: readonly Point[]; readonly tip: Point }>();
  for (const match of svg.matchAll(/<(?:path|polyline) data-scene-edge="([^"]+)"[^>]*? (?:d|points)="([^"]+)"[^>]*>/g)) {
    const points = [...match[2]!.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)]
      .map((pair) => ({ x: num(pair[1]) + dx, y: num(pair[2]) + dy }));
    // The painter trims the shaft by its arrowhead and prints the real tip.
    const tipText = match[0].match(/data-edge-tip="([^"]+)"/)?.[1];
    const tip = tipText === undefined
      ? points[points.length - 1]!
      : { x: num(tipText.split(",")[0]) + dx, y: num(tipText.split(",")[1]) + dy };
    edges.set(match[1]!, { points, tip });
  }

  const labels = new Map<string, Rect>();
  for (const match of svg.matchAll(/<g data-scene-label="([^"]+)" transform="translate\(([-\d.e]+) ([-\d.e]+)\)"[^>]*><rect width="([\d.]+)" height="([\d.]+)"/g)) {
    labels.set(match[1]!, moved({ x: num(match[2]), y: num(match[3]), width: num(match[4]), height: num(match[5]) }));
  }

  // Emitted sizes, `<defs>` templates excluded (they are not painted).
  const fontSizes = [...new Set([...svg.replace(/<defs>[\s\S]*?<\/defs>/g, "")
    .matchAll(/font-size="([\d.]+)"/g)].map((match) => num(match[1])))];

  return {
    viewBox,
    displayedWidth: num(root.match(/ width="([\d.]+)"/)?.[1]),
    scale: num(root.match(/data-display-scale="([\d.]+)"/)?.[1]),
    boxes,
    edges,
    labels,
    fontSizes,
  };
}

const render = (section: Section, targetWidth: number): Painted =>
  paint(prepareDossierDiagram(section.id, section.alt, section.scene as never, { targetWidth }).expanded.svg);

const aspectOf = (painted: Painted): number => painted.viewBox.height / painted.viewBox.width;

/** Rows of boxes sharing a top, top to bottom; each row read left to right. */
function rowsOf(boxes: ReadonlyMap<string, Rect>): { readonly top: number; readonly ids: readonly string[] }[] {
  const rows: { top: number; ids: string[] }[] = [];
  for (const [id, box] of [...boxes].sort((left, right) => left[1].y - right[1].y || left[1].x - right[1].x)) {
    const row = rows.find((candidate) => Math.abs(candidate.top - box.y) < 0.5);
    if (row === undefined) rows.push({ top: box.y, ids: [id] });
    else row.ids.push(id);
  }
  return rows;
}

/** The chain the flow draws, its transitions included, from the flow's source. */
function chainOf(section: Section): { readonly order: readonly string[]; readonly edges: readonly { readonly id: string; readonly source: string; readonly target: string }[] } {
  const id = (value: string) => `occurrence:e.${value.slice(value.indexOf(":") + 1)}`;
  const successor = new Map<string, { id: string; target: string }>();
  const targets = new Set<string>();
  for (const [key, value] of Object.entries(section.scene.relations)) {
    const relation = value as {
      readonly type: string;
      readonly endpoints: readonly { readonly role: string; readonly target: string }[];
    };
    if (relation.type !== "transition") continue;
    const from = id(relation.endpoints.find((end) => end.role === "source")!.target);
    const to = id(relation.endpoints.find((end) => end.role === "target")!.target);
    successor.set(from, { id: `occurrence:r.${key.slice(key.indexOf(":") + 1)}`, target: to });
    targets.add(to);
  }
  const start = Object.keys(section.scene.entities).map((entity) => `occurrence:e.${entity.slice(entity.indexOf(":") + 1)}`)
    .find((entity) => !targets.has(entity));
  const order: string[] = [];
  const edges: { id: string; source: string; target: string }[] = [];
  for (let current = start; current !== undefined;) {
    order.push(current);
    const next = successor.get(current);
    if (next === undefined) break;
    edges.push({ id: next.id, source: current, target: next.target });
    current = next.target;
  }
  return { order, edges };
}

const within = (rect: Rect, frame: Rect, slack = 0.5): boolean =>
  rect.x >= frame.x - slack && rect.y >= frame.y - slack
  && rect.x + rect.width <= frame.x + frame.width + slack
  && rect.y + rect.height <= frame.y + frame.height + slack;

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Every painted thing — boxes, connectors, labels — stays inside the viewBox. */
function expectAllInkInside(painted: Painted): void {
  const frame = painted.viewBox;
  for (const [id, box] of painted.boxes) expect({ id, inside: within(box, frame) }).toEqual({ id, inside: true });
  for (const [id, box] of painted.labels) expect({ id, inside: within(box, frame) }).toEqual({ id, inside: true });
  for (const [id, { points, tip }] of painted.edges) {
    for (const [index, point] of [...points, tip].entries()) {
      const ink = { x: point.x, y: point.y, width: 0, height: 0 };
      expect({ id: `edge ${id}#${index}`, inside: within(ink, frame) }).toEqual({ id: `edge ${id}#${index}`, inside: true });
    }
  }
}

/** The smallest text the host paints, in CSS px (emitted size × the printed scale). */
const minPaintedText = (painted: Painted): number =>
  Math.min(...painted.fontSizes) * (painted.displayedWidth / painted.viewBox.width);

describe.each(PHONE_TARGETS)("process@1 serpent at %i px", (targetWidth) => {
  const painted = render(sectionOf(interim, "ordre-des-lots"), targetWidth);
  const chain = chainOf(sectionOf(interim, "ordre-des-lots"));
  const rows = rowsOf(painted.boxes);
  const box = (id: string): Rect => {
    const found = painted.boxes.get(id);
    if (found === undefined) throw new Error(`step ${id} not painted`);
    return found;
  };

  it("draws the 13-step chain as 7 rows of two instead of 13 stacked rows", () => {
    expect(painted.boxes.size).toBe(13);
    expect(chain.order).toHaveLength(13);
    expect(chain.edges).toHaveLength(12);
    expect(rows.map((row) => row.ids.length)).toEqual([2, 2, 2, 2, 2, 2, 1]);
  });

  it("reads even rows left to right and odd rows right to left", () => {
    for (let row = 0; row < rows.length; row += 1) {
      const [left, right] = [rows[row]!.ids[0]!, rows[row]!.ids[1]];
      // Row `row` holds chain steps `2·row` and `2·row + 1`; the odd rows reverse.
      const expected = [chain.order[row * 2]!, chain.order[row * 2 + 1]];
      expect({ row, ids: row % 2 === 0 ? [left, right] : [right, left] }).toEqual({ row, ids: expected });
    }
  });

  it("drops each row-to-row transition straight down the column it just finished", () => {
    // Odd transitions (0-based) join the two rows: one straight vertical, from
    // the bottom of the step that closes a row to the top of the one that opens
    // the next, in the same column. The painter trims the shaft by its arrowhead
    // and prints the real tip, so the assertion holds on the painted ink.
    for (const index of [1, 3, 5, 7, 9, 11]) {
      const edge = chain.edges[index]!;
      const source = box(edge.source);
      const target = box(edge.target);
      const { points, tip } = painted.edges.get(edge.id)!;
      expect({ edge: index, column: target.x }).toEqual({ edge: index, column: source.x });
      expect(points[0]).toEqual({ x: source.x + source.width / 2, y: source.y + source.height });
      expect(tip).toEqual({ x: target.x + target.width / 2, y: target.y });
      for (const point of points) expect(point.x).toBeCloseTo(points[0]!.x, 3);
      // The shaft stops short of the tip: that gap is the arrowhead.
      expect(Math.max(...points.map((point) => point.y))).toBeLessThan(tip.y);
    }
    expect(painted.edges.size).toBe(12);
  });

  it("keeps the in-row transition under its row, between the two rows", () => {
    for (const index of [0, 2, 4, 6, 8, 10]) {
      const edge = chain.edges[index]!;
      const source = box(edge.source);
      const target = box(edge.target);
      const { points, tip } = painted.edges.get(edge.id)!;
      // It leaves the bottom of its source and comes back to the bottom of its
      // target: the two steps share a row, so the gutter is theirs (a sideways
      // run through it would cross the neighbouring column's box).
      expect(points[0]).toEqual({ x: source.x + source.width / 2, y: source.y + source.height });
      expect(tip).toEqual({ x: target.x + target.width / 2, y: target.y + target.height });
      // The long run sits in the band under the row, above the next row's tops.
      const run = Math.max(...points.map((point) => point.y));
      expect(run).toBeGreaterThan(tip.y);
      expect(run).toBeLessThan(rows[index / 2 + 1]!.top);
      const left = Math.min(...points.map((point) => point.x));
      const right = Math.max(...points.map((point) => point.x));
      expect(left).toBeCloseTo(Math.min(points[0]!.x, tip.x), 3);
      expect(right).toBeCloseTo(Math.max(points[0]!.x, tip.x), 3);
    }
  });

  it("keeps the drawing, its ink and its text inside the phone frame", () => {
    // The frame never exceeds the target column and never drags its origin negative.
    expect(painted.displayedWidth).toBeLessThanOrEqual(targetWidth + 1);
    expect(painted.viewBox.x).toBeGreaterThanOrEqual(0);
    expect(painted.viewBox.width).toBeLessThanOrEqual(targetWidth);
    expectAllInkInside(painted);
    // Readable at zoom 1: the smallest painted text (the 11 px step badge).
    expect(minPaintedText(painted)).toBeGreaterThanOrEqual(TEXT_FLOOR);
    expect(painted.scale).toBeGreaterThanOrEqual(TEXT_FLOOR / 11);
  });

  it("reaches the 9:16 qualification band", () => {
    const aspect = aspectOf(painted);
    // The pre-L4 drawing stacked 13 rows: H/L = 5,93 in a 220 px column.
    expect(aspect).toBeLessThanOrEqual(ASPECT_BAND[1]);
    expect(aspect).toBeGreaterThanOrEqual(ASPECT_BAND[0]);
  });
});

/** A linear `count`-step chain with a label on every transition, ready to snake. */
function labelledChain(count: number): Section {
  const base = sectionOf(interim, "ordre-des-lots");
  const text = (value: string) => ({ kind: "text", value });
  const entities: Record<string, unknown> = {};
  const relations: Record<string, unknown> = {};
  for (let index = 1; index <= count; index += 1) {
    entities[`entity:etape-${index}`] = {
      id: `entity:etape-${index}`,
      profile: "process@1",
      type: "step",
      attributes: { name: text(`Étape ${index} du parcours`), kind: { kind: "enum", value: "task" } },
    };
  }
  for (let index = 1; index < count; index += 1) {
    relations[`relation:vers-${index + 1}`] = {
      id: `relation:vers-${index + 1}`,
      profile: "process@1",
      type: "transition",
      endpoints: [
        { role: "source", target: `entity:etape-${index}` },
        { role: "target", target: `entity:etape-${index + 1}` },
      ],
      attributes: { label: text(`Validation ${index}`) },
    };
  }
  return {
    id: `l4-serif-labelled-${count}`,
    alt: `Chaîne étiquetée de ${count} étapes`,
    scene: { ...base.scene, entities, relations },
  };
}

describe.each(PHONE_TARGETS)("process@1 labels on the serpent at %i px", (targetWidth) => {
  const painted = render(labelledChain(5), targetWidth);
  const rows = rowsOf(painted.boxes);

  it("snakes the 5-step chain over 3 rows", () => {
    expect(painted.boxes.size).toBe(5);
    expect(rows.map((row) => row.ids.length)).toEqual([2, 2, 1]);
  });

  it("paints every label, clear of every step and of every other label", () => {
    expect(painted.edges.size).toBe(4);
    expect(painted.labels.size).toBe(4);
    for (const [id, label] of painted.labels) {
      for (const [other, box] of painted.boxes) {
        expect({ id, foreign: other, clear: !overlaps(label, box) }).toMatchObject({ clear: true });
      }
      for (const [other, otherLabel] of painted.labels) {
        if (other !== id) expect({ id, other, clear: !overlaps(label, otherLabel) }).toMatchObject({ clear: true });
      }
    }
    expectAllInkInside(painted);
  });

  it("stays readable and inside the band", () => {
    expect(minPaintedText(painted)).toBeGreaterThanOrEqual(TEXT_FLOOR);
    expect(aspectOf(painted)).toBeLessThanOrEqual(ASPECT_BAND[1]);
    expect(painted.displayedWidth).toBeLessThanOrEqual(targetWidth + 1);
  });
});

describe.each(PHONE_TARGETS)("process@1 even chain at %i px", (targetWidth) => {
  // §6 asks for even chains as well as odd ones: a full last row must still read
  // right to left, keep its labels and stay inside the frame.
  const painted = render(labelledChain(6), targetWidth);
  const rows = rowsOf(painted.boxes);
  const chain = chainOf(labelledChain(6));

  it("snakes a 6-step chain over 3 full rows", () => {
    expect(painted.boxes.size).toBe(6);
    expect(chain.order).toHaveLength(6);
    expect(rows.map((row) => row.ids.length)).toEqual([2, 2, 2]);
    for (let row = 0; row < rows.length; row += 1) {
      const [left, right] = [rows[row]!.ids[0]!, rows[row]!.ids[1]];
      const expected = [chain.order[row * 2]!, chain.order[row * 2 + 1]!];
      expect({ row, ids: row % 2 === 0 ? [left, right] : [right, left] }).toEqual({ row, ids: expected });
    }
  });

  it("paints its 5 labels and keeps the drawing in the frame", () => {
    expect(painted.edges.size).toBe(5);
    expect(painted.labels.size).toBe(5);
    expectAllInkInside(painted);
    expect(minPaintedText(painted)).toBeGreaterThanOrEqual(TEXT_FLOOR);
    expect(painted.displayedWidth).toBeLessThanOrEqual(targetWidth + 1);
    expect(aspectOf(painted)).toBeLessThanOrEqual(ASPECT_BAND[1]);
  });
});

describe("process@1 flow shapes the serpent must not touch", () => {
  // §3: "Pour les branches, cycles et swimlanes, conserver les rangs
  // topologiques et les véritables endpoints ; ne jamais fabriquer une chaîne
  // artificielle." These scenes keep one step per row and their own labels.
  const cases = [
    { name: "branches + cycle (parcours-remise)", section: sectionOf(interim, "parcours-remise"), labels: 11 },
    { name: "branches (parcours)", section: sectionOf(remote, "parcours"), labels: 9 },
  ] as const;

  it.each(cases)("$name keeps its topological rows at 390 px", ({ section, labels }) => {
    const painted = render(section, 390);
    const rows = rowsOf(painted.boxes);
    // One step per row: no two boxes share a top, so no serpent was fabricated.
    for (const row of rows) expect(row.ids).toHaveLength(1);
    expect(painted.boxes.size).toBe(rows.length);
    // Every declared label is still painted, and nothing leaves the frame.
    expect(painted.labels.size).toBe(labels);
    expectAllInkInside(painted);
    // These flows keep the historical 220 px boxes, so the host shrinks the
    // drawing to 0.82-0.84 and paints 9.0-9.2 px instead of 11: the last pixel
    // of the §5 floor belongs to the corridor lot (L1), not to this one. The
    // assertion pins today's value, it does not bless it as qualified.
    expect(minPaintedText(painted)).toBeGreaterThanOrEqual(TEXT_FLOOR - 1);
  });
});
