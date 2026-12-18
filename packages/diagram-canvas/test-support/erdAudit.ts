import { convertEngramErdScene, m3ProfileRegistry, shippedExecutorBindings, type EngramErdScene } from '@sentropic/diagram-core';
import { layoutMeasured } from '../src/index.js';
import { DEFAULT_EDGE_LABEL_SIZE } from '../src/camera.js';
import { ERD_GEOMETRY, erdText, type ErdCard } from '../src/presentation/erd.js';
import { cardLineMeasurer } from '../src/presentation/index.js';
import { resolveScene, type SceneModel, type SceneNodeModel } from '../src/presentation/diagramSceneModel.js';
import { renderSceneSvg } from '../src/presentation/renderSceneSvg.js';
import type { Rect } from '../src/transform.js';

/**
 * ERD geometry audit (ERD DESIGN-r2 §11.3).
 *
 * The audit is an independent read of the two artefacts a host paints: the
 * serialized scene SVG and the resolved scene model. It never re-measures with
 * the renderer's own helpers, so a defect cannot hide behind the code that
 * produced it.
 *
 * Reported per (fixture, viewport width):
 *
 * - the painted card frame against the layout frame;
 * - card-on-card overlap, computed and painted;
 * - every painted card or marker outside the serialized viewBox;
 * - text size in CSS px by category, at the drawing scale of that viewport;
 * - line breaks inside a word (both neighbours are word characters and the
 *   pair is not a lower-to-upper camel boundary, which the wrap function
 *   treats as an explicit soft break opportunity);
 * - cardinality markers: total, per relationship, and how many paint under a
 *   card because the card layer is painted above the connector layer;
 * - the serialized paint order of the card layer against the connector layer;
 * - token references that neither carry a fallback nor resolve in the
 *   standalone style block, i.e. the isolated-SVG surface defect.
 */

const NUMBER = '([-0-9.eE+]+)';
const round = (value: number, places = 3): number => Number(value.toFixed(places));

export const rectOf = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });

export const rectsOverlap = (a: Rect, b: Rect, epsilon = 1e-6): boolean =>
  a.x + a.width - epsilon > b.x && b.x + b.width - epsilon > a.x
  && a.y + a.height - epsilon > b.y && b.y + b.height - epsilon > a.y;

export const rectContains = (outer: Rect, inner: Rect, epsilon = 1e-6): boolean =>
  inner.x >= outer.x - epsilon && inner.y >= outer.y - epsilon
  && inner.x + inner.width <= outer.x + outer.width + epsilon
  && inner.y + inner.height <= outer.y + outer.height + epsilon;

/**
 * Break offsets of `lines` that fall inside a word of `text`. The cut is read
 * in the source text, not in the trimmed lines: a break next to whitespace or
 * punctuation is a word boundary even when the line keeps (or drops) the
 * space, and a lower-to-upper pair is the wrap function's explicit soft break
 * opportunity. Everything else cuts a word in two.
 */
export function midWordBreaks(lines: readonly string[], text: string): number[] {
  const breaks: number[] = [];
  let offset = 0;
  for (let index = 0; index < lines.length - 1; index += 1) {
    offset += lines[index]!.length;
    const left = text[offset - 1] ?? '';
    const right = text[offset] ?? '';
    if (left === '' || right === '') continue;
    if (!/[A-Za-z0-9]/.test(left) || !/[A-Za-z0-9]/.test(right)) continue;
    if (/[a-z0-9]/.test(left) && /[A-Z]/.test(right)) continue;
    breaks.push(offset);
  }
  return breaks;
}

interface MarkerShape {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly circles: readonly { readonly cx: number; readonly cy: number; readonly r: number }[];
}

/** Painted bounding box of one marker group, from its own path and circle geometry. */
function markerBounds(shape: MarkerShape): Rect | undefined {
  const xs: number[] = [], ys: number[] = [];
  for (const point of shape.points) {
    xs.push(point.x);
    ys.push(point.y);
  }
  for (const circle of shape.circles) {
    xs.push(circle.cx - circle.r, circle.cx + circle.r);
    ys.push(circle.cy - circle.r, circle.cy + circle.r);
  }
  if (xs.length === 0) return undefined;
  const x = Math.min(...xs), y = Math.min(...ys);
  return rectOf(x, y, Math.max(...xs) - x, Math.max(...ys) - y);
}

function parseMarkers(svg: string): MarkerShape[] {
  return [...svg.matchAll(/<g data-erd-marker="[^"]*"[^>]*>(.*?)<\/g>/g)].map(match => {
    const body = match[1] ?? '';
    const points = [...body.matchAll(new RegExp(`d="M${NUMBER} ${NUMBER}L${NUMBER} ${NUMBER}"`, 'g'))]
      .flatMap(path => [{ x: Number(path[1]), y: Number(path[2]) }, { x: Number(path[3]), y: Number(path[4]) }]);
    const circles = [...body.matchAll(new RegExp(`<circle cx="${NUMBER}" cy="${NUMBER}" r="${NUMBER}"`, 'g'))]
      .map(circle => ({ cx: Number(circle[1]), cy: Number(circle[2]), r: Number(circle[3]) }));
    return { points, circles };
  });
}

/** Minimum world font size across painted `<text ... data-erd-name="">` runs in the serialized SVG. */
function minFieldNameSize(svg: string): number {
  let min: number = ERD_GEOMETRY.fontSize;
  let found = false;
  for (const match of svg.matchAll(/<text\b([^>]*)>/g)) {
    const attrs = match[1] ?? '';
    if (!/\bdata-erd-name=/.test(attrs)) continue;
    const sizeAttr = /\bfont-size="([^"]+)"/.exec(attrs)?.[1];
    if (sizeAttr === undefined) continue;
    const direct = new RegExp(`^${NUMBER}px$`).exec(sizeAttr);
    const fallback = new RegExp(`var\\([^,]+,\\s*${NUMBER}px\\)`).exec(sizeAttr);
    const px = direct ? Number(direct[1]) : fallback ? Number(fallback[1]) : Number.NaN;
    if (Number.isFinite(px)) {
      min = found ? Math.min(min, px) : px;
      found = true;
    }
  }
  return min;
}

/** Tokens a standalone SVG cannot resolve: referenced without a fallback and absent from the style block. */
export function unresolvedTokens(svg: string): string[] {
  const style = /<style>([\s\S]*?)<\/style>/.exec(svg)?.[1] ?? '';
  const defined = new Set([...style.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map(match => match[1]!));
  const missing = new Set<string>();
  for (const match of svg.matchAll(/var\((--[a-z0-9-]+)(\s*,)?/gi)) {
    if (match[2] !== undefined) continue;
    if (!defined.has(match[1]!)) missing.add(match[1]!);
  }
  return [...missing].sort();
}

export interface ErdCardAudit {
  readonly occurrence: string;
  readonly title: string;
  /** Frame the layout computed, in world units. */
  readonly layout: Rect;
  /** Frame the serialized SVG paints, in world units. */
  readonly painted: Rect;
  /** True when the card paints through a nested `width="100%"` SVG: its paint size is not its frame. */
  readonly percentageSized: boolean;
}

export interface ErdAuditReport {
  readonly fixture: string;
  readonly viewportWidth: number;
  /** Drawing scale of the standalone SVG: CSS px per world unit. */
  readonly displayScale: number;
  readonly viewBox: Rect;
  readonly svgCss: { readonly width: number; readonly height: number };
  /** Size the root viewport covers in user units: what a nested percentage SVG resolves against. */
  readonly rootViewport: { readonly width: number; readonly height: number };
  readonly cards: readonly ErdCardAudit[];
  readonly cardOverlaps: { readonly computed: number; readonly painted: number };
  readonly cardsOutsideViewBox: number;
  readonly markers: {
    readonly total: number;
    readonly perRelationship: Readonly<Record<string, number>>;
    /** Markers whose painted box shares interior with a card while the card layer paints above the connectors. */
    readonly paintedUnderCard: number;
    readonly overlappingCard: number;
    readonly outsideViewBox: number;
  };
  readonly text: {
    readonly bodyWorld: number;
    readonly titleWorld: number;
    readonly labelWorld: number;
    readonly minFieldNameWorld: number;
    readonly bodyCss: number;
    readonly titleCss: number;
    readonly labelCss: number;
    readonly minFieldNameCss: number;
  };
  readonly midWordBreaks: { readonly owner: string; readonly lines: readonly string[]; readonly offsets: readonly number[] }[];
  readonly paintOrder: { readonly cardsBeforeConnectors: boolean };
  readonly labelsPill: number;
  readonly labels: number;
  readonly unresolvedTokens: readonly string[];
  readonly layoutWarnings: readonly string[];
}

/** Fixture → converted document → measured layout → resolved scene → serialized SVG, measured. */
export function auditErdScene(scene: EngramErdScene, viewportWidth: number): ErdAuditReport {
  const data = convertEngramErdScene(scene);
  const options = {
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureText: () => ({ width: 1, height: 1 }),
    measureLines: cardLineMeasurer(),
    targetWidth: viewportWidth,
    rowPack: {},
  };
  const result = layoutMeasured(data.document, { ...options, presentation: data.presentation }, data.view);
  if (result.status !== 'laid-out') throw new Error('ERD fixture refused: ' + JSON.stringify(result.refusals));
  const rendered = renderSceneSvg({ ...data, collapsed: [], registry: options.registry, bindings: options.bindings, measureLines: options.measureLines, targetWidth: viewportWidth });
  const model: SceneModel = resolveScene(result, { document: data.document, presentation: data.presentation, measureLines: options.measureLines });
  const svg = rendered.svg;

  const head = new RegExp(`viewBox="${NUMBER} ${NUMBER} ${NUMBER} ${NUMBER}" width="${NUMBER}" height="${NUMBER}" data-viewport-width="${NUMBER}" data-display-scale="${NUMBER}"`).exec(svg);
  if (head === null) throw new Error('serialized SVG has no viewBox');
  const viewBox = rectOf(Number(head[1]), Number(head[2]), Number(head[3]), Number(head[4]));
  const svgCss = { width: Number(head[5]), height: Number(head[6]) };
  const displayScale = Number(head[8]);
  const rootViewport = { width: viewBox.width, height: viewBox.height };

  const erdNodes = model.nodes.filter((node): node is SceneNodeModel & { erd: ErdCard } => node.kind === 'erd' && node.erd !== undefined);
  const cards: ErdCardAudit[] = erdNodes.map(node => {
    const slice = cardSlice(svg, String(node.occurrence));
    const percentageSized = /<svg[^>]*width="100%"[^>]*height="100%"/.test(slice);
    const surface = new RegExp(`data-erd-card-surface="" width="${NUMBER}" height="${NUMBER}"`).exec(slice);
    const frame = surface === null ? node.rect : rectOf(node.rect.x, node.rect.y, Number(surface[1]), Number(surface[2]));
    if (percentageSized) {
      // `xMidYMid meet`: the nested viewport is filled uniformly and centred.
      const scale = Math.min(rootViewport.width / frame.width, rootViewport.height / frame.height);
      return {
        occurrence: String(node.occurrence),
        title: node.erd.title,
        layout: node.rect,
        painted: rectOf(
          node.rect.x + (rootViewport.width - frame.width * scale) / 2,
          node.rect.y + (rootViewport.height - frame.height * scale) / 2,
          frame.width * scale,
          frame.height * scale,
        ),
        percentageSized,
      };
    }
    return { occurrence: String(node.occurrence), title: node.erd.title, layout: node.rect, painted: frame, percentageSized };
  });

  const overlaps = (boxes: readonly Rect[]): number => {
    let count = 0;
    for (let i = 0; i < boxes.length; i += 1)
      for (let j = i + 1; j < boxes.length; j += 1)
        if (rectsOverlap(boxes[i]!, boxes[j]!)) count += 1;
    return count;
  };

  const firstCard = String(erdNodes[0]?.occurrence ?? '');
  const cardLayerIndex = firstCard === '' ? -1 : svg.indexOf('<g data-scene-occurrence="' + firstCard + '"');
  const connectorLayerIndex = svg.indexOf('<g data-scene-connectors=""');
  const cardsBeforeConnectors = cardLayerIndex >= 0 && connectorLayerIndex >= 0 && cardLayerIndex < connectorLayerIndex;

  const shapes = parseMarkers(svg);
  const paintedCards = cards.map(card => card.painted);
  const markerBoxes = shapes.map(markerBounds).filter((box): box is Rect => box !== undefined);
  const overlappingCard = markerBoxes.filter(box => paintedCards.some(card => rectsOverlap(card, box))).length;

  const perRelationship: Record<string, number> = {};
  for (const chunk of svg.split('data-scene-edge="').slice(1)) {
    const id = /^([^"]+)"/.exec(chunk)?.[1] ?? '';
    perRelationship[id] = (chunk.split('data-scene-edge=')[0]!.match(/data-erd-marker=/g) ?? []).length;
  }

  const midWord = [
    ...erdNodes.flatMap(node => node.erd.rows.flatMap(row => row.overflow ? [] : [
      { owner: `${String(node.occurrence)}/${row.field.id}/name`, lines: row.name, text: row.field.name },
      { owner: `${String(node.occurrence)}/${row.field.id}/type`, lines: row.type, text: erdText(row.field.attributes, 'dataType') },
    ])),
    ...erdNodes.map(node => ({ owner: `${String(node.occurrence)}/title`, lines: node.erd.titleLines, text: node.erd.title })),
    ...model.labels.map(label => ({ owner: `${String(label.occurrence)}/label`, lines: label.lines, text: label.lines.join('') })),
  ].flatMap(entry => {
    const offsets = midWordBreaks(entry.lines, entry.text);
    return offsets.length === 0 ? [] : [{ owner: entry.owner, lines: entry.lines, offsets }];
  });

  const labelsPill = [...svg.matchAll(/<g data-scene-label="[^"]*"[^>]*>([\s\S]*?)<\/g>/g)]
    .filter(match => /<rect width="[^"]*" height="[^"]*" rx="[^"]*"/.test(match[1] ?? '')).length;

  const minFieldNameWorld = minFieldNameSize(svg);

  return {
    fixture: String(scene.id),
    viewportWidth,
    displayScale,
    viewBox,
    svgCss,
    rootViewport,
    cards,
    cardOverlaps: { computed: overlaps(cards.map(card => card.layout)), painted: overlaps(paintedCards) },
    cardsOutsideViewBox: paintedCards.filter(box => !rectContains(viewBox, box)).length,
    markers: {
      total: shapes.length,
      perRelationship,
      paintedUnderCard: cardsBeforeConnectors ? 0 : overlappingCard,
      overlappingCard,
      outsideViewBox: markerBoxes.filter(box => !rectContains(viewBox, box)).length,
    },
    text: {
      bodyWorld: minFieldNameWorld,
      titleWorld: ERD_GEOMETRY.titleFontSize,
      labelWorld: DEFAULT_EDGE_LABEL_SIZE,
      minFieldNameWorld,
      bodyCss: round(minFieldNameWorld * displayScale),
      titleCss: round(ERD_GEOMETRY.titleFontSize * displayScale),
      labelCss: round(DEFAULT_EDGE_LABEL_SIZE * displayScale),
      minFieldNameCss: round(minFieldNameWorld * displayScale),
    },
    midWordBreaks: midWord,
    paintOrder: { cardsBeforeConnectors },
    labelsPill,
    labels: model.labels.length,
    unresolvedTokens: unresolvedTokens(svg),
    layoutWarnings: result.warnings.map(warning => warning.code),
  };
}

/** The serialized markup of one node group, up to the next scene occurrence group. */
function cardSlice(svg: string, occurrence: string): string {
  const start = svg.indexOf('<g data-scene-occurrence="' + occurrence + '"');
  if (start < 0) return '';
  const next = svg.indexOf('<g data-scene-occurrence="', start + 1);
  return svg.slice(start, next < 0 ? undefined : next);
}

/** Every defect class the audit reports, as one flat record, for pinning a baseline. */
export function defectCounts(report: ErdAuditReport) {
  return {
    percentageSizedCards: report.cards.filter(card => card.percentageSized).length,
    paintedOverlaps: report.cardOverlaps.painted,
    computedOverlaps: report.cardOverlaps.computed,
    cardsOutsideViewBox: report.cardsOutsideViewBox,
    markersOutsideViewBox: report.markers.outsideViewBox,
    markersPaintedUnderCard: report.markers.paintedUnderCard,
    midWordBreaks: report.midWordBreaks.length,
    midWordBreakOffsets: report.midWordBreaks.reduce((total, entry) => total + entry.offsets.length, 0),
    unresolvedTokens: report.unresolvedTokens.length,
    erdLabelsPaintedAsPills: report.labelsPill,
    bodyCss: report.text.bodyCss,
    titleCss: report.text.titleCss,
    labelCss: report.text.labelCss,
    minFieldNameCss: report.text.minFieldNameCss,
  };
}
