import {
  createView,
  entityRef,
  occurrenceRef,
  relationRef,
  validateDocument,
  viewRef,
  SEQUENCE_PROFILE_ID,
  type Entity,
  type EntityRef,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";
import { refusedLayout, type LayoutOptions, type LayoutResult } from "./types.js";
import type { LineMeasurer } from "./measure.js";
import type { TextRole } from "./types.js";
import { EDGE_LABEL_GEOMETRY } from "../presentation/diagramCardModel.js";
import type { Rect, Vec2 } from "../transform.js";
export type { Vec2 };

/** Text measurer the layout and the SVG renderer share (see `measure.ts`). */
export type SequenceTextMeasure = (request: {
  readonly text: string;
  readonly role: TextRole;
  readonly availableWidth: number;
  readonly allocatedLines: number;
  readonly folded: boolean;
}) => { readonly width: number };

/** Geometry of the drawing, in world px. Headless: no stylesheet reads or overrides it. */
export const SEQUENCE_GEOMETRY = {
  headerWidth: 168,
  headerHeight: 48,
  headerGap: 24,
  columnGap: 56,
  rowHeight: 56,
  selfGap: 16,
  activationWidth: 12,
  fragmentPadding: 20,
  fragmentHeaderHeight: 26,
  topGap: 16,
  bottomGap: 28,
  markerLength: 10,
  markerHalfWidth: 5,
  strokeWidth: 2,
  labelWidth: 220,
} as const;

/**
 * Text metrics of the diagram, mirrored by the renderer's font variables so
 * the layout can size a header or a row from the lines it actually paints.
 */
export const SEQUENCE_TEXT = {
  /** Inline padding of a participant header, on both sides. */
  headerPadding: 16,
  /** Advance ratio of the header's 600 weight over the measured 400 weight. */
  headerWeightScale: 1.06,
  headerFontSize: 14,
  labelFontSize: 12,
  lineHeight: 14,
  /** Last baseline to the header's bottom edge. */
  headerBottomPadding: 6,
  /** Distance between a row's line and the top of its row band. */
  labelGap: 6,
} as const;

const HEADER_ROLE: TextRole = "edge-label";

/** One lifeline column: its header box and the x its messages travel along. */
export interface SequenceColumn {
  readonly entity: EntityRef;
  readonly order: number;
  /** Column rank after the horizontal sort: two participants never share one. */
  readonly rank: number;
  readonly header: Rect;
  readonly axisX: number;
  /** Name lines painted in the header; the header is tall enough for all of them. */
  readonly lines: readonly string[];
}

export type SequenceMessageKind = "sync" | "async" | "return" | "self";

/** One message row, in authored `step` order. */
export interface SequenceMessageRow {
  readonly relation: string;
  readonly step: number;
  readonly kind: SequenceMessageKind;
  readonly label: string;
  readonly from: EntityRef;
  readonly to: EntityRef;
  readonly y: number;
  readonly fromX: number;
  readonly toX: number;
  readonly self: boolean;
  /** Label lines painted above the row; the row is tall enough for all of them. */
  readonly lines: readonly string[];
  /** Activation bar painted on the receiving lifeline, when `activate` is set. */
  readonly activation?: { readonly x: number; readonly y: number; readonly height: number };
}

/** One `alt | loop | opt | par` frame, bounding the rows that belong to it. */
export interface SequenceFrame {
  readonly key: string;
  readonly kind: string;
  readonly label: string;
  readonly rect: Rect;
  /** `KIND [label]` tag lines; the header band is tall enough for all of them. */
  readonly lines: readonly string[];
  /** Height of the header band, from the tag's line count. */
  readonly headerHeight: number;
}

export interface SequenceGeometry {
  readonly columns: readonly SequenceColumn[];
  readonly rows: readonly SequenceMessageRow[];
  readonly frames: readonly SequenceFrame[];
  readonly width: number;
  readonly height: number;
  readonly bottomY: number;
}

const localId = (ref: string): string => ref.slice(ref.indexOf(":") + 1);

const textOf = (entity: { readonly attributes: Entity["attributes"] }, key: string): string | undefined => {
  const attribute = entity.attributes[key];
  return attribute?.kind === "text" && attribute.value !== "" ? attribute.value : undefined;
};

const enumOf = (entity: { readonly attributes: Entity["attributes"] }, key: string): string | undefined => {
  const attribute = entity.attributes[key];
  return attribute?.kind === "enum" ? attribute.value : undefined;
};

const indexOf = (entity: { readonly attributes: Entity["attributes"] }, key: string): number | undefined => {
  const attribute = entity.attributes[key];
  if (attribute?.kind !== "quantity") return undefined;
  const value = Number(attribute.value);
  return Number.isInteger(value) && value >= 0 ? value : undefined;
};

/** `fragment` is authored as a reference to a `fragment` entity, not as text. */
const refOf = (entity: { readonly attributes: Entity["attributes"] }, key: string): string | undefined => {
  const attribute = entity.attributes[key];
  return attribute?.kind === "reference" && attribute.value !== "" ? attribute.value : undefined;
};

const byCodeUnit = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

const MESSAGE_KINDS = new Set<string>(["sync", "async", "return", "self"]);

/** Wide enough that the injected measurer never wraps the probed line. */
const UNWRAPPED = 1_000_000;

/**
 * Natural width of one unwrapped line at `fontSize`. The injected measurer
 * answers for the edge-label role, at the edge-label size: the whole string is
 * measured on one unwrapped line (real glyph advances, not a per-character
 * average) and scaled to the painted size — advances are linear in the font
 * size.
 */
export function sequenceTextWidth(value: string, fontSize: number, measure?: SequenceTextMeasure): number {
  if (value === "") return 0;
  if (measure === undefined) return Array.from(value).length * fontSize * 0.58;
  const line = measure({ text: value, role: HEADER_ROLE, availableWidth: UNWRAPPED, allocatedLines: 1, folded: false });
  return (line.width * fontSize) / EDGE_LABEL_GEOMETRY.size;
}

/**
 * Greedy wrap on whole words, then on single characters, never truncating
 * mid-grapheme. Shared by the layout (which sizes the box) and the renderer
 * (which paints the same lines), so a wrapped name never disagrees with the
 * header that holds it.
 */
export function wrapSequenceText(
  text: string,
  width: number,
  fontSize: number,
  measure?: SequenceTextMeasure,
): readonly string[] {
  const naturalWidth = (value: string): number => sequenceTextWidth(value, fontSize, measure);
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter((entry) => entry !== "")) {
    const candidate = line === "" ? word : `${line} ${word}`;
    if (naturalWidth(candidate) <= width) {
      line = candidate;
      continue;
    }
    if (line !== "") lines.push(line);
    line = "";
    for (const character of word) {
      if (line !== "" && naturalWidth(line + character) > width) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line !== "" || lines.length === 0) lines.push(line);
  return lines;
}

/** Header height from the line count: one line keeps the nominal header height. */
const headerHeightFor = (lineCount: number): number =>
  Math.max(
    SEQUENCE_GEOMETRY.headerHeight,
    lineCount * SEQUENCE_TEXT.lineHeight + SEQUENCE_TEXT.headerBottomPadding + SEQUENCE_TEXT.headerFontSize / 2,
  );

/** Row height from the label line count: one line keeps the nominal row height. */
const rowHeightFor = (lineCount: number): number =>
  Math.max(
    SEQUENCE_GEOMETRY.rowHeight,
    (lineCount - 1) * SEQUENCE_TEXT.lineHeight + SEQUENCE_TEXT.labelGap + SEQUENCE_TEXT.lineHeight / 2,
  );

/** How far a row's label reaches above its stroke: every line box plus the gap. */
const rowBand = (row: SequenceMessageRow): number =>
  row.lines.length * SEQUENCE_TEXT.lineHeight + SEQUENCE_TEXT.labelGap;

/** Lowest y a row paints: its stroke, or the bottom of its self loop. */
const rowBottom = (row: SequenceMessageRow): number => row.y + (row.self ? selfLoopDrop(row) : 0);

/** Gap kept between a frame edge and the nearest stroke it does not own. */
const FRAME_CLEARANCE = 4;

/** Inset of a frame tag from the frame's left, right and top edges. */
export const FRAME_TAG_INSET = 8;

/**
 * Pure `sequence@1` geometry: horizontal lifeline columns from participant
 * headers, monotonically increasing message rows from the authored `step`,
 * activation bars and alt/loop frames. Zero crossings by construction — no
 * routing is involved, every message is one segment between two lifelines.
 *
 * Columns come from the rank after the sort, never from the authored `order`
 * alone: two participants may share an `order`, and a shared column would turn
 * their message into a zero-length segment. Header and row heights come from
 * the measured text, so a long name widens nothing and clips nothing.
 */
export function sequenceGeometry(
  document: SemanticDocument,
  measure?: SequenceTextMeasure,
): SequenceGeometry {
  const t = SEQUENCE_GEOMETRY;
  const participants = Object.values(document.entities)
    .filter((entity) => entity.profile === SEQUENCE_PROFILE_ID && entity.type === "participant")
    .sort((a, b) => (indexOf(a, "order") ?? 0) - (indexOf(b, "order") ?? 0) || byCodeUnit(a.id, b.id));
  const columns: SequenceColumn[] = participants.map((entity, rank) => {
    const order = indexOf(entity, "order") ?? rank;
    const x = rank * (t.headerWidth + t.columnGap);
    const lines = wrapSequenceText(
      textOf(entity, "name") ?? "",
      (t.headerWidth - SEQUENCE_TEXT.headerPadding) / SEQUENCE_TEXT.headerWeightScale,
      SEQUENCE_TEXT.headerFontSize,
      measure,
    );
    return {
      entity: entity.id,
      order,
      rank,
      header: { x, y: 0, width: t.headerWidth, height: headerHeightFor(lines.length) },
      axisX: x + t.headerWidth / 2,
      lines,
    };
  });
  const columnOf = new Map(columns.map((column) => [column.entity, column]));
  const readyY = Math.max(t.headerHeight, ...columns.map((column) => column.header.height));

  const authored = Object.values(document.relations)
    .filter((relation) => relation.profile === SEQUENCE_PROFILE_ID && relation.type === "message")
    .map((relation) => {
      const from = relation.endpoints.find((endpoint) => endpoint.role === "from")?.target;
      const to = relation.endpoints.find((endpoint) => endpoint.role === "to")?.target;
      const kind = enumOf(relation, "kind");
      return {
        relation: relation.id,
        step: indexOf(relation, "step") ?? 0,
        kind: (kind !== undefined && MESSAGE_KINDS.has(kind) ? kind : "sync") as SequenceMessageKind,
        label: textOf(relation, "label") ?? "",
        from,
        to,
        fragment: refOf(relation, "fragment"),
        activate: relation.attributes["activate"]?.kind === "boolean" && relation.attributes["activate"].value === true,
      };
    })
    .filter((message) => message.from !== undefined && message.to !== undefined)
    .sort((a, b) => a.step - b.step || byCodeUnit(a.relation, b.relation));

  // Horizontal span and tag of every frame, known before any row is placed:
  // the frame spans the columns of its lifelines, inset from the header edges
  // (which keeps its tag clear of the first lifeline), and its tag wraps
  // inside that span, so the header band a row must leave room for is known.
  const reach = t.headerWidth / 2 - t.fragmentPadding / 2;
  const spans = new Map<string, { left: number; right: number; lines: readonly string[]; headerHeight: number }>();
  for (const entity of Object.values(document.entities)) {
    if (entity.profile !== SEQUENCE_PROFILE_ID || entity.type !== "fragment") continue;
    const axes = authored
      .filter((message) => message.fragment === entity.id)
      .flatMap((message) => [columnOf.get(message.from as EntityRef)?.axisX, columnOf.get(message.to as EntityRef)?.axisX])
      .filter((axis): axis is number => axis !== undefined);
    if (axes.length === 0) continue;
    const left = Math.min(...axes) - reach;
    const right = Math.max(...axes) + reach;
    const label = textOf(entity, "label") ?? "";
    const lines = wrapSequenceText(
      `${(enumOf(entity, "kind") ?? "alt").toUpperCase()}${label === "" ? "" : ` [${label}]`}`,
      (right - left - 2 * FRAME_TAG_INSET) / SEQUENCE_TEXT.headerWeightScale,
      SEQUENCE_TEXT.labelFontSize,
      measure,
    );
    spans.set(entity.id, {
      left,
      right,
      lines,
      headerHeight: Math.max(t.fragmentHeaderHeight, lines.length * SEQUENCE_TEXT.lineHeight + FRAME_TAG_INSET + 4),
    });
  }
  // A self label is written east of its loop: it wraps before the next lifeline.
  const selfLabelWidth = t.headerWidth + t.columnGap / 2 - 2 * SEQUENCE_TEXT.labelGap;

  const rows: SequenceMessageRow[] = [];
  const fragmentOf = new Map<string, string | undefined>();
  let cursor = readyY + t.topGap;
  let previous: SequenceMessageRow | undefined;
  for (const message of authored) {
    const source = columnOf.get(message.from as EntityRef);
    const target = columnOf.get(message.to as EntityRef);
    if (source === undefined || target === undefined) continue;
    // A row that opens a frame leaves room for the frame's header band between
    // its own label and whatever is painted above: the participant headers, the
    // previous stroke, or the frame the previous row closed.
    const previousFragment = previous === undefined ? undefined : fragmentOf.get(previous.relation);
    if (message.fragment !== undefined && message.fragment !== previousFragment) {
      const floor =
        previous === undefined
          ? readyY + t.topGap / 2
          : rowBottom(previous) + (previousFragment === undefined ? 0 : t.fragmentPadding / 2) + FRAME_CLEARANCE;
      cursor = Math.max(cursor, floor + (spans.get(message.fragment)?.headerHeight ?? t.fragmentHeaderHeight));
    }
    const self = source.entity === target.entity;
    const lines = message.label === "" ? [] : wrapSequenceText(message.label, self ? selfLabelWidth : t.labelWidth, SEQUENCE_TEXT.labelFontSize, measure);
    // The row band holds the label (last baseline above the stroke) and the
    // stroke itself; a self call also holds its loop below the stroke.
    const bandHeight = rowHeightFor(lines.length);
    const rowY = cursor + SEQUENCE_TEXT.labelGap + lines.length * SEQUENCE_TEXT.lineHeight + (self ? bandHeight / 3 : 0);
    const row: SequenceMessageRow = {
      relation: message.relation,
      step: message.step,
      kind: message.kind,
      label: message.label,
      from: source.entity,
      to: target.entity,
      y: rowY,
      fromX: source.axisX,
      toX: target.axisX,
      self,
      lines,
      ...(message.activate ? { activation: { x: target.axisX - t.activationWidth / 2, y: rowY, height: bandHeight } } : {}),
    };
    rows.push(row);
    previous = row;
    fragmentOf.set(message.relation, message.fragment);
    // The next band starts below everything this row paints: its stroke (which
    // a tall wrapped label pushes past the nominal band), its self loop, and
    // the bottom edge of a frame it may close.
    cursor = Math.max(cursor + bandHeight + (self ? t.selfGap : 0), rowBottom(row) + SEQUENCE_TEXT.lineHeight);
  }
  const bottomY = Math.max(cursor, readyY + t.rowHeight) + t.bottomGap;

  // A self call writes its label east of its loop, past its own lifeline.
  const selfLabelRight = (row: SequenceMessageRow): number =>
    row.fromX + t.columnGap / 2 + SEQUENCE_TEXT.labelGap
    + Math.max(0, ...row.lines.map((line) => sequenceTextWidth(line, SEQUENCE_TEXT.labelFontSize, measure)));

  const frames: SequenceFrame[] = [];
  for (const entity of Object.values(document.entities)) {
    if (entity.profile !== SEQUENCE_PROFILE_ID || entity.type !== "fragment") continue;
    const owned = rows.filter((row) => fragmentOf.get(row.relation) === entity.id);
    const span = spans.get(entity.id);
    if (owned.length === 0 || span === undefined) continue;
    // The header band sits above the first owned label and the bottom edge
    // just under the last owned stroke, so the frame never swallows a row that
    // does not name it. A self label it owns may push its right edge out.
    const top = Math.min(...owned.map((row) => row.y - rowBand(row))) - span.headerHeight;
    const bottom = Math.max(...owned.map(rowBottom)) + t.fragmentPadding / 2;
    const right = Math.max(
      span.right,
      ...owned.filter((row) => row.self).map((row) => selfLabelRight(row) + t.fragmentPadding / 2),
    );
    frames.push({
      key: entity.id,
      kind: enumOf(entity, "kind") ?? "alt",
      label: textOf(entity, "label") ?? "",
      rect: { x: span.left, y: top, width: right - span.left, height: bottom - top },
      lines: span.lines,
      headerHeight: span.headerHeight,
    });
  }

  // On the last lifeline a self label, or the frame that holds it, would leave
  // the viewBox: the drawing widens to hold both.
  const width =
    columns.length === 0
      ? t.headerWidth
      : Math.max(
          ...columns.map((column) => column.header.x + column.header.width),
          ...rows.filter((row) => row.self).map(selfLabelRight),
          ...frames.map((frame) => frame.rect.x + frame.rect.width),
        );
  return { columns, rows, frames, width, height: bottomY, bottomY };
}

/**
 * Bridge the card measurer to the narrow shape the sequence geometry reads.
 * The figure hosts inject `cardLineMeasurer()`, so the layout and the painted
 * SVG measure the same glyph advances.
 */
const sequenceMeasureOf = (
  measure: ((request: Parameters<LineMeasurer>[0]) => { readonly width: number }) | undefined,
): SequenceTextMeasure | undefined =>
  measure === undefined ? undefined : (request) => ({ width: measure(request).width });

/**
 * `sequence@1` layout: one deterministic pass, no packing and no routing.
 * Columns come from participant headers, rows from the authored `step`, and
 * the fit width is the drawing width, so the host scales the whole
 * time-space matrix into its column instead of panning it.
 *
 * The injected `measureLines` is a layout input, not a renderer detail: it is
 * what makes the header and row heights match the text the host will paint.
 */
export function layoutSequence(
  document: SemanticDocument,
  options: LayoutOptions & { readonly measureLines?: LineMeasurer },
): LayoutResult {
  const diagnostics = validateDocument(document, {
    registry: options.registry,
    ...(options.bindings === undefined ? {} : { bindings: options.bindings }),
  });
  if (diagnostics.some((entry) => entry.severity === "error")) {
    return refusedLayout(
      [{ code: "document-invalid", path: "document", message: "Invalid sequence document" }],
      diagnostics,
    );
  }
  if (!Number.isFinite(options.targetWidth) || options.targetWidth <= 0) {
    return refusedLayout([{ code: "target-width-invalid", path: "targetWidth", message: "Positive finite width required" }]);
  }
  const geometry = sequenceGeometry(document, sequenceMeasureOf(options.measureLines));
  const entityOccurrences: Record<string, ViewDocument["entityOccurrences"][string]> = {};
  for (const box of [
    ...geometry.columns.map((column) => ({ entity: column.entity, rect: column.header })),
    ...geometry.frames.map((frame) => ({ entity: entityRef(localId(frame.key)), rect: frame.rect })),
  ]) {
    const id = occurrenceRef(localId(box.entity));
    entityOccurrences[id] = { id, entity: box.entity, geometry: box.rect };
  }
  const relationOccurrences: Record<string, ViewDocument["relationOccurrences"][string]> = {};
  for (const row of geometry.rows) {
    const id = occurrenceRef(localId(row.relation));
    relationOccurrences[id] = {
      id,
      relation: relationRef(localId(row.relation)),
      endpoints: [
        { role: "from", occurrence: occurrenceRef(localId(row.from)) },
        { role: "to", occurrence: occurrenceRef(localId(row.to)) },
      ],
      ...(row.kind === "return" ? { strokeStyle: "dashed" as const } : {}),
    };
  }
  const view: ViewDocument = {
    ...createView({
      viewId: options.viewId ?? viewRef("sequence"),
      semanticDocumentId: document.documentId,
      revision: document.revision,
    }),
    entityOccurrences,
    relationOccurrences,
  };
  const zoom = geometry.width > options.targetWidth ? Math.max(options.targetWidth / geometry.width, 0.3) : 1;
  return {
    status: "laid-out",
    view,
    fit: {
      direction: "top-to-bottom",
      width: geometry.width,
      height: geometry.height,
      zoom,
      pans: false,
      phone: options.targetWidth <= 390,
    },
    warnings: [],
    orientations: { root: "columns" },
  };
}

/** Deterministic waypoints for one message, shared by the SVG and hit models. */
export const sequenceMessagePoints = (row: SequenceMessageRow): readonly Vec2[] =>
  row.self
    ? [
        { x: row.fromX, y: row.y },
        { x: row.fromX + SEQUENCE_GEOMETRY.columnGap / 2, y: row.y },
        { x: row.fromX + SEQUENCE_GEOMETRY.columnGap / 2, y: row.y + selfLoopDrop(row) },
        { x: row.fromX, y: row.y + selfLoopDrop(row) },
      ]
    : [
        { x: row.fromX, y: row.y },
        { x: row.toX, y: row.y },
      ];

/** Drop of a self-message loop: a third of its own row band, never a fixed row. */
export const selfLoopDrop = (row: SequenceMessageRow): number => rowHeightFor(row.lines.length) / 3;
