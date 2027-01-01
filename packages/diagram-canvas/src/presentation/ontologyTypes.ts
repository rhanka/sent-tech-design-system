/**
 * Shared framework-free types of the Ontology Explorer (design §1.0, §1.A,
 * §1.C, §1.E).
 *
 * They live in `diagram-canvas` — not in an adapter — because every framework
 * adapter renders the same models: the tree, the inspector projection and the
 * hover payload are computed once here and painted by Svelte, Preact, Vue and
 * Angular without re-deriving them.
 *
 * `ExplorerSourceDocument` is the Lot-1 input shape. It is deliberately a
 * plain, already-resolved display model: Lot 2's `convertOntologyExplorer()`
 * turns the versioned `ontology-explorer@1` contract into exactly this, so no
 * component ever reads a client registry or a raw identifier (DS-1).
 */

/** The two explorer views. Lineage and ERD share cards, camera and selection. */
export type ExplorerViewKind = 'lineage' | 'erd';

/** A `view/occurrence` pair as the hover contract addresses it. */
export interface OccurrenceRefLike {
  readonly view: string;
  readonly occurrence: string;
}

/** occurrenceId → collapsed. The fold state of a whole figure. */
export type FoldState = Readonly<Record<string, boolean>>;

/** One selected entity, optionally pinned to one occurrence of it. */
export interface Selection {
  readonly entityId: string;
  readonly occurrence?: string;
}

/** Severity of a diagnostic the explorer surfaces instead of throwing away. */
export type ExplorerDiagnosticSeverity = 'error' | 'warning' | 'info';

/**
 * A diagnostic is data: the shell paints it in a status strip and the host may
 * also log it. Nothing is dropped silently — a smuggled `javascript:` href or a
 * dangling neighbour reference always leaves a trace with a stable code.
 */
export interface ExplorerDiagnostic {
  readonly code: string;
  readonly severity: ExplorerDiagnosticSeverity;
  readonly message: string;
  /** Contract-side reference the diagnostic is about (entity, ref label…). */
  readonly ref?: string;
}

/** Link allowed by the projector: `http(s):`, or a same-page `#anchor`. */
export interface ExplorerLinkRef {
  readonly label: string;
  readonly href?: string;
  /** Secondary anchor rendered after the ref (e.g. `§4.2`). */
  readonly anchor?: ExplorerLinkRef;
}

export interface ExplorerProperty {
  readonly label: string;
  readonly value: string;
  readonly source?: ExplorerLinkRef;
}

export interface ExplorerNeighbour {
  readonly entityId: string;
  readonly label: string;
  readonly direction: 'in' | 'out';
  readonly linkLabel?: string;
}

/**
 * One entity of the explorer, as display text only.
 *
 * `searchTerms` are the ONLY extra strings search may match on besides
 * `label` (design §1.A.1): a user never sees an internal id, so search never
 * matches one.
 */
export interface ExplorerSourceEntity {
  readonly id: string;
  readonly label: string;
  readonly kindLabel?: string;
  readonly detail?: string;
  readonly searchTerms?: readonly string[];
  readonly properties?: readonly ExplorerProperty[];
  readonly provenance?: readonly ExplorerLinkRef[];
  readonly slideRefs?: readonly ExplorerLinkRef[];
  readonly workbookRefs?: readonly ExplorerLinkRef[];
  readonly neighbours?: readonly ExplorerNeighbour[];
}

/** A grouping level of the tree: a lineage lane, a lineage band or an ERD frame. */
export interface ExplorerSourceGroup {
  readonly id: string;
  readonly label: string;
  readonly kind: 'lane' | 'band' | 'frame';
  /** Entity ids directly under this group, in contract order. */
  readonly entities?: readonly string[];
  /** Nested groups, in contract order. */
  readonly children?: readonly ExplorerSourceGroup[];
}

/**
 * The explorer source: entities by id plus the two view groupings.
 *
 * A view group list may omit entities; `buildExplorerTree` collects every
 * ungrouped entity under one labelled bucket so a count is never lost.
 */
export interface ExplorerSourceDocument {
  readonly entities: Readonly<Record<string, ExplorerSourceEntity>>;
  readonly lineage?: readonly ExplorerSourceGroup[];
  readonly erd?: readonly ExplorerSourceGroup[];
}

/** Tree node kinds of design §1.A.1. */
export type ExplorerTreeNodeKind = 'lane' | 'band' | 'entity' | 'frame';

/**
 * One row of the explorer tree.
 *
 * It extends `TreeView`'s `TreeNode` additively (`count` and `entityId` are the
 * additions), so the Svelte tree can consume it without a second model.
 */
export interface ExplorerTreeNode {
  readonly id: string;
  readonly label: string;
  readonly kind: ExplorerTreeNodeKind;
  /** Descendant entity count, painted as a DS `Badge`. */
  readonly count?: number;
  /** Present on leaves only: the entity the row reveals. */
  readonly entityId?: string;
  readonly children?: readonly ExplorerTreeNode[];
  readonly disabled?: boolean;
}

/** The inspector projection of design §1.A.2 — every string is display text. */
export interface InspectorEntity {
  readonly title: string;
  readonly kindLabel?: string;
  readonly kindEntityId?: string;
  readonly views?: readonly ExplorerLinkRef[];
  readonly detail?: string;
  readonly properties: readonly ExplorerProperty[];
  readonly provenance: readonly ExplorerLinkRef[];
  readonly slideRefs: readonly ExplorerLinkRef[];
  readonly workbookRefs: readonly ExplorerLinkRef[];
  readonly neighbours: readonly ExplorerNeighbour[];
}

/** Result of a projection: the model plus the diagnostics it had to raise. */
export interface InspectorProjection {
  /** `undefined` when the entity id is not in the source. */
  readonly entity?: InspectorEntity;
  readonly diagnostics: readonly ExplorerDiagnostic[];
}
