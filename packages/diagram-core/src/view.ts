/**
 * View documents and occurrences (SPEC 3.4).
 *
 * An OCCURRENCE is a drawing of a semantic element in one view. The same entity
 * has N occurrences in one view and occurrences in several views; drawing it
 * twice does not duplicate the entity (study invariant 2). Removing an
 * occurrence removes a drawing, nothing else. Removing the ENTITY demands an
 * explicit policy for its occurrences and relations - `commands.ts` has no
 * default for it.
 *
 * WHAT IS IN a view: occurrences, visual groups, view filters and the
 * PERSISTABLE presentation state. WHAT IS OUT: transient state (hover, the
 * in-flight drag, the current marquee) and any duplicate of business data. A
 * view stores no attribute of an entity: it points at the entity.
 *
 * All three occurrence maps share ONE `occurrence:` identity namespace, so an
 * occurrence id is unique across the three (checked as `duplicate-id`).
 */

import type { DocumentRef, EntityRef, OccurrenceRef, PortRef, RelationRef, ViewRef } from "./refs.js";
import type {
  ArrowheadKind,
  LinkEmphasis,
  RelationArrowheadKind,
  RelationStrokeStyle,
  StrokeStyle,
  StrokeWeight,
} from "./connector-registry.js";
import type { DiagramPresentation } from "./presentation.js";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Geometry is persisted presentation, and every number must be finite (study invariant 8). */
export interface Geometry {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface EntityOccurrence {
  readonly id: OccurrenceRef;
  readonly entity: EntityRef;
  readonly geometry: Geometry;
  /** Authored label box in view coordinates. Absent uses the current placement. */
  readonly labelBounds?: Geometry;
  /** Orientation of the drawing, when specified by the notation. */
  readonly orientation?: "horizontal" | "vertical";
  /** Explicitly open (true) or closed (false). Absent uses the notation default. */
  readonly expanded?: boolean;
  /** A visual group id, when this drawing sits in one. Visual grouping is NOT containment. */
  readonly group?: string;
  /** Explicit paint order. A field, never an array position. */
  readonly z?: number;
}

export interface ChainProvenance {
  readonly predicateId: string;
  /** Semantic relation refs in walk order from semanticTarget to the drawn entity. */
  readonly hops: readonly RelationRef[];
  /** Aggregate only: complete carrier set in fixed source/target/relation order. */
  readonly members?: readonly RelationRef[];
}

export interface RelationOccurrenceEndpoint {
  /** The role of the relation this end draws. Matched against the relation's own endpoints. */
  readonly role: string;
  /**
   * The occurrence this end attaches to: an entity, port or relation
   * occurrence (M3 §3.9.1/§4.4.2). A relation occurrence draws a RelationRef
   * target through its `relation` field.
   */
  readonly occurrence: OccurrenceRef;
  /**
   * The semantic endpoint target for this role, copied verbatim. Present iff
   * the drawn `occurrence` does not itself draw that target (fold or chain
   * provenance). A RelationRef is permitted only where the semantic
   * role admits relation targets.
   */
  readonly semanticTarget?: EntityRef | PortRef | RelationRef;
  /**
   * The original endpoint occurrence in the retained source view. Present iff
   * fold provenance is used; mutually exclusive with `chainProvenance`.
   */
  readonly sourceOccurrence?: OccurrenceRef;
  /** Document-proven chain: requires semanticTarget and excludes sourceOccurrence. */
  readonly chainProvenance?: ChainProvenance;
}

export interface RelationOccurrence {
  readonly id: OccurrenceRef;
  readonly relation: RelationRef;
  readonly endpoints: readonly RelationOccurrenceEndpoint[];
  /** A display label for this drawing of the relation. */
  readonly label?: string;
  /** Authored label box in view coordinates. */
  readonly labelBounds?: Geometry;
  /** Persisted route hints. An empty/absent list means "the renderer routes it". */
  readonly waypoints?: readonly Point[];
  /** Explicit stroke weight override. */
  readonly strokeWeight?: StrokeWeight;
  /**
   * Dash-pattern word (`dashed` means "proposed").
   * Absent is distinct from explicit solid and is preserved byte-for-byte.
   */
  readonly strokeStyle?: RelationStrokeStyle;
  /**
   * Target arrowhead word.
   * Absent means default arrow and is preserved byte-for-byte.
   */
  readonly arrowhead?: RelationArrowheadKind;
  /** Source arrowhead registry word. Absent uses the default of no source marker. */
  readonly startArrowhead?: ArrowheadKind;
  /**
   * Link emphasis word (`default | emphasis`, DE-2): distinct colour + width,
   * never a dash style. Absent is preserved byte-for-byte.
   */
  readonly emphasis?: LinkEmphasis;
}

export type PortSide = "north" | "east" | "south" | "west";

/**
 * The geometric half of a port: it binds a SEMANTIC port to the occurrence of
 * its owning entity, with side, order and anchor explicit (study invariant 4).
 */
export interface PortOccurrence {
  readonly id: OccurrenceRef;
  readonly port: PortRef;
  readonly ownerOccurrence: OccurrenceRef;
  readonly side: PortSide;
  readonly order: number;
  /** Position along the side, 0..1 from the side's start. */
  readonly anchor: number;
}

/**
 * A visual group declares itself; MEMBERSHIP IS NOT DUPLICATED HERE. An
 * occurrence names its group through `EntityOccurrence.group`, and
 * {@link occurrencesInGroup} derives the list.
 *
 * Why it is not a member list: two sources of truth for one fact drift, and they
 * drift in a way that breaks the inverse. With a member list, removing a drawing
 * had to prune the list too, and re-creating the drawing could not restore it
 * (no command of this lot edits a group), so `delete -> undo` came back with a
 * group that had quietly lost a member - a byte difference the round-trip test
 * caught. Derived membership has no such gap.
 */
export interface VisualGroup {
  readonly id: string;
  readonly label?: string;
  readonly collapsed?: boolean;
  /**
   * The entity occurrence this group folds (M3 §4.1.1). Present on every fold
   * group in a completed-profile view. Membership is still derived through
   * `EntityOccurrence.group`, never stored here.
   */
  readonly occurrence?: OccurrenceRef;
}

/**
 * An authored aggregate-label definition (M3 §4.5.1). View data: it labels a
 * folded drawing, never a semantic fact. Activation is derived after
 * occurrence projection (§4.5.2) and is never persisted.
 */
export interface SummaryDefinition {
  readonly id: string;
  readonly sourceOccurrence: OccurrenceRef;
  readonly targetOccurrence: OccurrenceRef;
  readonly label: string;
  /** Sorted, distinct, non-empty semantic relation ids of the selected set. */
  readonly relationIds: readonly RelationRef[];
  /** Absent selects solid only. Distinct dash styles never aggregate together. */
  readonly strokeStyle?: StrokeStyle;
  /**
   * Complete selected candidate occurrence set for the scope/style. Absent
   * means the scope/style must select at most one occurrence per relation
   * id; present must list every selected occurrence (sorted, distinct).
   */
  readonly relationOccurrences?: readonly OccurrenceRef[];
}

/**
 * Declarative view filters. This lot VALIDATES and PERSISTS them; it does not
 * evaluate them. Deciding what a filter hides, and what happens to a relation
 * whose endpoint is hidden, is a presentation decision and belongs to
 * GD-M2-CANVAS - see README, "What is not covered yet".
 */
export type ViewFilter =
  | { readonly id: string; readonly kind: "entity-type"; readonly types: readonly string[]; readonly mode: "include" | "exclude" }
  | { readonly id: string; readonly kind: "relation-type"; readonly types: readonly string[]; readonly mode: "include" | "exclude" }
  | {
      readonly id: string;
      readonly kind: "attribute-equals";
      readonly attribute: string;
      /** Compared against the attribute value's own `value` field, as text. */
      readonly value: string;
      readonly mode: "include" | "exclude";
    };

/**
 * Persistable presentation state. `camera` is stored HERE and not imported from
 * a renderer package on purpose: a persisted, migration-versioned schema must
 * not be hostage to another package's type evolution (SPEC 3.6). A renderer
 * adapter maps these three numbers to its own camera contract; that adapter is
 * GD-M2-CANVAS work, not this lot's.
 */
/** Versioned card/zone anatomy pinned by a view (DE-1). Absent means legacy `"v1"`. */
export type DiagramAnatomyVersion = "v1" | "v2";

export interface PresentationState {
  readonly camera: { readonly x: number; readonly y: number; readonly zoom: number };
  readonly grid?: { readonly size: number; readonly snap: boolean };
  /** A theme id the host resolves. No colour, no token value is stored here. */
  readonly theme?: string;
  /** Pinned card/zone anatomy (`diagram-anatomy/v1 | v2`). Absent means legacy `"v1"`; `"v2"` is opt-in. */
  readonly anatomy?: DiagramAnatomyVersion;
  /** Per-occurrence anatomy overrides for mixed full-size and compact scenes. */
  readonly entityAnatomy?: Readonly<Record<string, DiagramAnatomyVersion>>;
  /** Typed presentation fragment (M3 §3.2.2). Absent means no presentation contract. */
  readonly diagram?: DiagramPresentation;
}

export interface ViewDocument {
  readonly viewId: ViewRef;
  readonly semanticDocumentId: DocumentRef;
  /** The document revision this view was last changed at. Never ahead of the document. */
  readonly revision: number;
  readonly entityOccurrences: Readonly<Record<string, EntityOccurrence>>;
  readonly relationOccurrences: Readonly<Record<string, RelationOccurrence>>;
  readonly portOccurrences: Readonly<Record<string, PortOccurrence>>;
  readonly groups: Readonly<Record<string, VisualGroup>>;
  readonly filters: readonly ViewFilter[];
  readonly presentation: PresentationState;
  /**
   * Authored aggregate-label definitions (M3 §4.5.1), keyed by definition id.
   * Absent means no authored labels; derived count labels are computed at
   * render time and never stored. Definitions survive projection byte for
   * byte; activation is derived, never persisted.
   */
  readonly summaryLabels?: Readonly<Record<string, SummaryDefinition>>;
}

/** The view field set, asserted by a test: an added `hover` key fails it. */
export const VIEW_DOCUMENT_FIELDS = [
  "entityOccurrences",
  "filters",
  "groups",
  "portOccurrences",
  "presentation",
  "relationOccurrences",
  "revision",
  "semanticDocumentId",
  "summaryLabels",
  "viewId",
] as const;

export const DEFAULT_PRESENTATION: PresentationState = { camera: { x: 0, y: 0, zoom: 1 } };

export interface CreateViewInput {
  readonly viewId: ViewRef;
  readonly semanticDocumentId: DocumentRef;
  readonly revision?: number;
  readonly presentation?: PresentationState;
}

export function createView(input: CreateViewInput): ViewDocument {
  return {
    viewId: input.viewId,
    semanticDocumentId: input.semanticDocumentId,
    revision: input.revision ?? 0,
    entityOccurrences: {},
    relationOccurrences: {},
    portOccurrences: {},
    groups: {},
    filters: [],
    presentation: input.presentation ?? DEFAULT_PRESENTATION,
  };
}

export type OccurrenceKind = "entity" | "relation" | "port";

export type AnyOccurrence = EntityOccurrence | RelationOccurrence | PortOccurrence;

/** Which of the three maps holds an occurrence id, if any. One namespace, three maps. */
export function occurrenceKindOf(view: ViewDocument, id: OccurrenceRef): OccurrenceKind | undefined {
  if (view.entityOccurrences[id] !== undefined) return "entity";
  if (view.relationOccurrences[id] !== undefined) return "relation";
  if (view.portOccurrences[id] !== undefined) return "port";
  return undefined;
}

export function findOccurrence(view: ViewDocument, id: OccurrenceRef): AnyOccurrence | undefined {
  return view.entityOccurrences[id] ?? view.relationOccurrences[id] ?? view.portOccurrences[id];
}

/** Every occurrence of ONE entity in ONE view. N of them is the normal case. */
export function occurrencesOfEntity(view: ViewDocument, entity: EntityRef): readonly EntityOccurrence[] {
  return Object.values(view.entityOccurrences)
    .filter((occurrence) => occurrence.entity === entity)
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
}

export function occurrencesOfRelation(view: ViewDocument, relation: RelationRef): readonly RelationOccurrence[] {
  return Object.values(view.relationOccurrences)
    .filter((occurrence) => occurrence.relation === relation)
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
}

/** Derived membership: the entity drawings that name this group. */
export function occurrencesInGroup(view: ViewDocument, group: string): readonly EntityOccurrence[] {
  return Object.values(view.entityOccurrences)
    .filter((occurrence) => occurrence.group === group)
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
}

export function occurrencesOfPort(view: ViewDocument, port: PortRef): readonly PortOccurrence[] {
  return Object.values(view.portOccurrences)
    .filter((occurrence) => occurrence.port === port)
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
}
