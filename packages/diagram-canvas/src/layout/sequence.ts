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
import type { Rect, Vec2 } from "../transform.js";
export type { Vec2 };

/** Numeric mirrors of `component.diagramSequence`; verified against the token source. */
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

/** One lifeline column: its header box and the x its messages travel along. */
export interface SequenceColumn {
  readonly entity: EntityRef;
  readonly order: number;
  readonly header: Rect;
  readonly axisX: number;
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
  /** Activation bar painted on the receiving lifeline, when `activate` is set. */
  readonly activation?: { readonly x: number; readonly y: number; readonly height: number };
}

/** One `alt | loop | opt | par` frame, bounding the rows that belong to it. */
export interface SequenceFrame {
  readonly key: string;
  readonly kind: string;
  readonly label: string;
  readonly rect: Rect;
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

/**
 * Pure `sequence@1` geometry: horizontal lifeline columns from participant
 * headers, monotonically increasing message rows from the authored `step`,
 * activation bars and alt/loop frames. Zero crossings by construction — no
 * routing is involved, every message is one segment between two lifelines.
 */
export function sequenceGeometry(document: SemanticDocument): SequenceGeometry {
  const t = SEQUENCE_GEOMETRY;
  const participants = Object.values(document.entities)
    .filter((entity) => entity.profile === SEQUENCE_PROFILE_ID && entity.type === "participant")
    .sort((a, b) => (indexOf(a, "order") ?? 0) - (indexOf(b, "order") ?? 0) || byCodeUnit(a.id, b.id));
  const columns: SequenceColumn[] = participants.map((entity, fallback) => {
    const order = indexOf(entity, "order") ?? fallback;
    const x = order * (t.headerWidth + t.columnGap);
    return {
      entity: entity.id,
      order,
      header: { x, y: 0, width: t.headerWidth, height: t.headerHeight },
      axisX: x + t.headerWidth / 2,
    };
  });
  const columnOf = new Map(columns.map((column) => [column.entity, column]));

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

  const rows: SequenceMessageRow[] = [];
  const fragmentOf = new Map<string, string | undefined>();
  let cursor = t.headerHeight + t.topGap;
  for (const message of authored) {
    const source = columnOf.get(message.from as EntityRef);
    const target = columnOf.get(message.to as EntityRef);
    if (source === undefined || target === undefined) continue;
    const rowY = cursor + t.rowHeight / 2;
    const self = source.entity === target.entity;
    rows.push({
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
      ...(message.activate ? { activation: { x: target.axisX - t.activationWidth / 2, y: rowY, height: t.rowHeight } } : {}),
    });
    fragmentOf.set(message.relation, message.fragment);
    cursor += t.rowHeight + (self ? t.selfGap : 0);
  }
  const bottomY = Math.max(cursor, t.headerHeight + t.rowHeight) + t.bottomGap;

  const frames: SequenceFrame[] = [];
  for (const entity of Object.values(document.entities)) {
    if (entity.profile !== SEQUENCE_PROFILE_ID || entity.type !== "fragment") continue;
    const owned = rows.filter((row) => fragmentOf.get(row.relation) === entity.id);
    if (owned.length === 0) continue;
    const top = Math.min(...owned.map((row) => row.y)) - t.rowHeight / 2;
    const bottom = Math.max(...owned.map((row) => row.y)) + t.rowHeight / 2;
    const left = Math.max(0, Math.min(...owned.flatMap((row) => [row.fromX, row.toX])) - t.fragmentPadding);
    const right = Math.max(...owned.flatMap((row) => [row.fromX, row.toX])) + t.fragmentPadding;
    frames.push({
      key: entity.id,
      kind: enumOf(entity, "kind") ?? "alt",
      label: textOf(entity, "label") ?? "",
      rect: {
        x: left,
        y: Math.max(t.headerHeight + t.topGap / 2, top - t.fragmentHeaderHeight),
        width: right - left,
        height: bottom + t.fragmentHeaderHeight + t.fragmentPadding / 2 - Math.max(t.headerHeight + t.topGap / 2, top - t.fragmentHeaderHeight),
      },
    });
  }

  const width =
    columns.length === 0
      ? t.headerWidth
      : Math.max(...columns.map((column) => column.header.x + column.header.width));
  return { columns, rows, frames, width, height: bottomY, bottomY };
}

/**
 * `sequence@1` layout: one deterministic pass, no packing and no routing.
 * Columns come from participant headers, rows from the authored `step`, and
 * the fit width is the drawing width, so the host scales the whole
 * time-space matrix into its column instead of panning it.
 */
export function layoutSequence(document: SemanticDocument, options: LayoutOptions): LayoutResult {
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
  const geometry = sequenceGeometry(document);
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
        { x: row.fromX + SEQUENCE_GEOMETRY.columnGap / 2, y: row.y + SEQUENCE_GEOMETRY.rowHeight / 3 },
        { x: row.fromX, y: row.y + SEQUENCE_GEOMETRY.rowHeight / 3 },
      ]
    : [
        { x: row.fromX, y: row.y },
        { x: row.toX, y: row.y },
      ];
