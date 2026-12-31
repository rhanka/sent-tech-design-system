/**
 * Frozen minimal typed contracts for the embedded multi-pack diagram editor
 * (Stage 0 / C02).
 *
 * Rules encoded here:
 *   - No DOM, no framework, no background work, no imports from the legacy
 *     `../index.js` cooperation demo barrel.
 *   - A pack returns typed data and reasons only. It cannot write storage,
 *     install handlers, supply arbitrary commands, or provide a separate
 *     preview painter (cards are painted by the same viewer painter).
 *   - Relation ends are arrays of `{ role, target, occurrence }`, so n-ary
 *     relations with repeated roles (e.g. `generic@2` `association` with
 *     2..8 `member` ends) are represented natively.
 *   - A foreign profile (mismatch between authorized profile, document
 *     `profileRefs`, and pack `profile`) must never open.
 *   - Moving a grouping block or container moves its entire subtree by the
 *     same `(dx, dy)` delta (explicit owner requirement).
 */

import {
  parentOccurrenceOf,
  type AttributeValue,
  type DiagramPlacement,
  type DiagramPresentation,
  type DocumentRef,
  type EntityRef,
  type Geometry,
  type OccurrenceRef,
  type Point,
  type PortDirection,
  type PortRef,
  type ProfileId,
  type RelationRef,
  type SemanticDocument,
  type ViewDocument,
  type ViewRef,
} from "@sentropic/diagram-core";
import type { SceneModel } from "../../presentation/diagramSceneModel.js";
import type { Rect } from "../../transform.js";

export const EDITOR_PROJECT_SCHEMA = "ds:diagram-editor-project/1" as const;
export const EDITOR_JOURNAL_SCHEMA = "ds:diagram-editor-journal/1" as const;
export const EDITOR_SCENE_SCHEMA = "ds:diagram-editor-scene/1" as const;

export const EDITOR_HISTORY_LIMIT = 40 as const;
export const EDITOR_PROPOSAL_TTL_MS = 300_000 as const;
export const EDITOR_BATCH_LIMITS = { operations: 16, bytes: 16_384 } as const;

export const EDITOR_ACTIONS = [
  "select",
  "add",
  "connect",
  "move",
  "fold",
  "set-layout",
  "set-notation",
  "edit-label",
  "retype",
  "remove",
  "show-existing",
  "undo",
  "redo",
  "review",
] as const;

export type EditorAction = (typeof EDITOR_ACTIONS)[number];

/** Structured reason returned by packs and profile guards. Never an untyped string throw only. */
export interface EditorReason {
  readonly code: string;
  readonly message: string;
  readonly refs?: readonly string[];
}

export type EditorEndpointTarget = EntityRef | PortRef | RelationRef;

/**
 * One relation end bound to both semantic target and drawn occurrence.
 * Relations pass `readonly EditorRelationEnd[]` so repeated roles (e.g.
 * multiple `member` ends on an association) are first-class.
 */
export interface EditorRelationEnd {
  readonly role: string;
  readonly target: EditorEndpointTarget;
  readonly occurrence: OccurrenceRef;
}

/** Selection in edit mode always identifies the view and drawn occurrence. */
export interface EditorSelection {
  readonly viewId: ViewRef;
  readonly occurrence: OccurrenceRef;
  readonly subpartId?: string;
}

export type EditorFieldKind = "text" | "enum" | "boolean" | "quantity";

export interface EditorFieldSchema {
  readonly name: string;
  readonly label: string;
  readonly kind: EditorFieldKind;
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly minLength?: number;
  readonly pattern?: string;
  readonly options?: readonly string[];
  readonly units?: readonly string[];
}

export interface EditorPaletteItem {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  readonly keywords?: readonly string[];
  readonly isContainer?: boolean;
  readonly defaultSize?: Pick<Geometry, "width" | "height">;
  readonly requiredFields?: readonly string[];
}

export interface EditorMeasureResult {
  readonly width: number;
  readonly height: number;
  readonly minWidth?: number;
  readonly minHeight?: number;
}

export interface EditorRoleSpec {
  readonly role: string;
  readonly min: number;
  readonly max: number;
  readonly targets: readonly ("entity" | "port" | "relation")[];
}

export interface EditorLegalEnd {
  readonly role: string;
  readonly target: EditorEndpointTarget;
  readonly occurrence: OccurrenceRef;
  readonly direction?: PortDirection;
  readonly legal: boolean;
  readonly reasons: readonly EditorReason[];
}

export interface EditorRelationKindOption {
  readonly relationType: string;
  readonly label: string;
  readonly direction: "directed" | "undirected";
  readonly roles: readonly EditorRoleSpec[];
  readonly legal: boolean;
  readonly reasons: readonly EditorReason[];
  readonly existingRelationId?: RelationRef;
}

export interface EditorRetypeOption {
  readonly targetType: string;
  readonly label: string;
  readonly legal: boolean;
  readonly reasons: readonly EditorReason[];
  readonly attributeMapping?: Readonly<Record<string, AttributeValue | null>>;
  readonly affectedViews?: readonly ViewRef[];
}

/** Read-only snapshot exposed to packs. Packs cannot mutate or write storage. */
export interface EditorPackContext {
  readonly document: SemanticDocument;
  readonly views: Readonly<Record<string, ViewDocument>>;
  readonly activeViewId: ViewRef;
  readonly placements: Readonly<Record<string, DiagramPlacement>>;
  readonly collapsed: readonly OccurrenceRef[];
  readonly folds?: Readonly<Record<string, readonly OccurrenceRef[]>>;
}

export type EditorSceneSubpartKind =
  | "handle"
  | "toggle"
  | "label"
  | "body"
  | "shaft"
  | "head"
  | "port"
  | "cutout";

export interface EditorSceneSubpart {
  readonly id: string;
  readonly occurrence: OccurrenceRef;
  readonly kind: EditorSceneSubpartKind;
  readonly bounds: Rect;
  readonly accessibleName?: string;
}

/**
 * Projected immutable scene v1 consumed by both the viewer's SVG painter and
 * any replaceable renderer. Cards are never painted by a pack-private preview
 * painter.
 */
export interface EditorSceneProjection {
  readonly schema: typeof EDITOR_SCENE_SCHEMA;
  readonly viewId: ViewRef;
  readonly scene: SceneModel;
  readonly subparts: readonly EditorSceneSubpart[];
}

/**
 * Notation pack contract.
 *
 * A pack is pure and declarative: it supplies metadata, legal choices,
 * measurements, validation reasons, and a viewer-compatible scene projection.
 * It must NOT write storage, register event handlers, emit arbitrary commands,
 * or define a separate preview painter.
 */
export interface EditorPack<P extends ProfileId = ProfileId> {
  readonly profile: P;
  readonly version: string;
  readonly palette: readonly EditorPaletteItem[];
  fields(subject: { readonly kind: "entity" | "relation"; readonly type: string }): readonly EditorFieldSchema[];
  measure(input: {
    readonly context: EditorPackContext;
    readonly entityType: string;
    readonly attributes: Readonly<Record<string, AttributeValue>>;
  }): EditorMeasureResult;
  legalEnds(input: {
    readonly context: EditorPackContext;
    readonly role: string;
    readonly relationType?: string;
    readonly selectedEnds: readonly EditorRelationEnd[];
  }): readonly EditorLegalEnd[];
  relationKinds(input: {
    readonly context: EditorPackContext;
    readonly ends: readonly EditorRelationEnd[];
  }): readonly EditorRelationKindOption[];
  retypes(input: {
    readonly context: EditorPackContext;
    readonly entity: EntityRef;
    readonly targetType?: string;
  }): readonly EditorRetypeOption[];
  validate(context: EditorPackContext): readonly EditorReason[];
  projectScene(input: {
    readonly context: EditorPackContext;
    readonly viewId: ViewRef;
    readonly collapsed?: readonly OccurrenceRef[];
  }): EditorSceneProjection;
}

/**
 * Verify that the host's authorized profile, the document's `profileRefs`, and
 * the loaded pack's `profile` strictly agree on a single profile.
 */
export function checkPackProfile(input: {
  readonly authorizedProfile: ProfileId;
  readonly document: Pick<SemanticDocument, "profileRefs">;
  readonly pack: Pick<EditorPack, "profile">;
}): EditorReason | undefined {
  const { authorizedProfile, document, pack } = input;
  if (pack.profile !== authorizedProfile) {
    return {
      code: "foreign-profile",
      message: `Pack profile "${pack.profile}" does not match authorized profile "${authorizedProfile}"`,
    };
  }
  if (document.profileRefs.length !== 1 || document.profileRefs[0] !== authorizedProfile) {
    return {
      code: "foreign-profile",
      message: `Document profiles [${document.profileRefs.join(", ")}] do not match single authorized profile "${authorizedProfile}"`,
    };
  }
  return undefined;
}

/** Throwing guard matching {@link checkPackProfile}. */
export function assertAuthorizedProfile(input: {
  readonly authorizedProfile: ProfileId;
  readonly document: Pick<SemanticDocument, "profileRefs">;
  readonly pack: Pick<EditorPack, "profile">;
}): void {
  const reason = checkPackProfile(input);
  if (reason !== undefined) {
    throw new Error(`${reason.code}: ${reason.message}`);
  }
}

export interface SubtreeMoveEntry {
  readonly occurrence: OccurrenceRef;
  readonly from: Geometry;
  readonly to: Geometry;
}

/**
 * Collect a grouping block / container occurrence and all of its descendants
 * in `view` using `diagram-core`'s `parentOccurrenceOf`. Cycle-safe and
 * deterministic (`root` first, descendants sorted by occurrence id).
 */
export function collectSubtreeOccurrences(
  view: ViewDocument,
  root: OccurrenceRef,
): readonly OccurrenceRef[] {
  if (view.entityOccurrences[root] === undefined) return [];
  const childrenByParent = new Map<OccurrenceRef, OccurrenceRef[]>();
  const allIds = Object.keys(view.entityOccurrences).sort() as OccurrenceRef[];
  for (const id of allIds) {
    const parent = parentOccurrenceOf(view, id);
    if (parent === undefined) continue;
    let list = childrenByParent.get(parent);
    if (list === undefined) {
      list = [];
      childrenByParent.set(parent, list);
    }
    list.push(id);
  }
  const ordered: OccurrenceRef[] = [];
  const visited = new Set<OccurrenceRef>();
  const stack: OccurrenceRef[] = [root];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    ordered.push(current);
    const children = childrenByParent.get(current);
    if (children === undefined) continue;
    for (let i = children.length - 1; i >= 0; i -= 1) {
      stack.push(children[i]!);
    }
  }
  return ordered;
}

/**
 * Compute the world-geometry translation plan when moving `root` by `delta`.
 * Every descendant in the grouping block's subtree moves by the exact same
 * `(dx, dy)` delta so children are never left behind.
 */
export function planSubtreeMove(
  view: ViewDocument,
  root: OccurrenceRef,
  delta: Point,
): readonly SubtreeMoveEntry[] {
  if (!Number.isFinite(delta.x) || !Number.isFinite(delta.y)) {
    throw new Error("subtree-move: delta coordinates must be finite");
  }
  return collectSubtreeOccurrences(view, root).map((occurrence) => {
    const from = view.entityOccurrences[occurrence]!.geometry;
    return {
      occurrence,
      from,
      to: {
        ...from,
        x: from.x + delta.x,
        y: from.y + delta.y,
      },
    };
  });
}

export interface EditorMoveIntent {
  readonly kind: "move";
  readonly viewId: ViewRef;
  readonly target: OccurrenceRef;
  readonly point: Point;
  /**
   * Explicit owner requirement: moving a grouping block or container moves
   * its whole subtree by the same delta.
   */
  readonly subtreePolicy: "move-subtree";
}

export interface EditorAddEntityIntent {
  readonly kind: "add-entity";
  readonly viewId: ViewRef;
  readonly entityId: EntityRef;
  readonly occurrence: OccurrenceRef;
  readonly entityType: string;
  readonly attributes: Readonly<Record<string, AttributeValue>>;
  readonly geometry: Geometry;
  readonly group?: string;
}

export interface EditorConnectIntent {
  readonly kind: "connect";
  readonly viewId: ViewRef;
  readonly relationId: RelationRef;
  readonly occurrence: OccurrenceRef;
  readonly relationType: string;
  /** Ordered array so repeated roles (e.g. multiple `member` ends) are supported. */
  readonly ends: readonly EditorRelationEnd[];
  readonly attributes: Readonly<Record<string, AttributeValue>>;
}

export interface EditorEditLabelIntent {
  readonly kind: "edit-label";
  readonly viewId: ViewRef;
  readonly targetKind: "entity" | "relation";
  readonly targetId: EntityRef | RelationRef;
  readonly field: string;
  readonly value: string;
}

export interface EditorRetypeEntityIntent {
  readonly kind: "retype-entity";
  readonly entity: EntityRef;
  readonly targetType: string;
  readonly attributes: Readonly<Record<string, AttributeValue>>;
}

export interface EditorRemoveFromViewIntent {
  readonly kind: "remove-from-view";
  readonly viewId: ViewRef;
  readonly occurrence: OccurrenceRef;
}

export interface EditorShowExistingIntent {
  readonly kind: "show-existing";
  readonly viewId: ViewRef;
  readonly targetKind: "entity" | "relation";
  readonly targetId: EntityRef | RelationRef;
  readonly occurrence: OccurrenceRef;
  readonly geometry?: Geometry;
  readonly ends?: readonly EditorRelationEnd[];
}

export interface EditorUnpinIntent {
  readonly kind: "unpin";
  readonly viewId: ViewRef;
  readonly target: OccurrenceRef;
}

export type EditorIntent =
  | EditorAddEntityIntent
  | EditorConnectIntent
  | EditorMoveIntent
  | EditorEditLabelIntent
  | EditorRetypeEntityIntent
  | EditorRemoveFromViewIntent
  | EditorShowExistingIntent
  | EditorUnpinIntent;

/** Compare-and-swap byte storage owned by the host. */
export interface EditorStorage {
  load(): Promise<string | null>;
  compareAndSwap(expected: string | null, next: string): Promise<boolean>;
}

export interface EditorProjectV1 {
  readonly schema: typeof EDITOR_PROJECT_SCHEMA;
  readonly projectId: string;
  readonly profile: ProfileId;
  readonly document: SemanticDocument;
  readonly views: Readonly<Record<string, ViewDocument>>;
  readonly placements: Readonly<Record<string, DiagramPlacement>>;
  readonly presentations: Readonly<Record<string, DiagramPresentation>>;
  readonly folds: Readonly<Record<string, readonly OccurrenceRef[]>>;
  readonly constraints?: Readonly<Record<string, unknown>>;
}

export interface EditorHead {
  readonly revision: number;
  readonly sequence: number;
  readonly profile: ProfileId;
  readonly packVersion: string;
  readonly projectDigest: string;
  readonly viewHeads: Readonly<Record<string, string>>;
}

export type EditorCommitKind = "gesture" | "proposal" | "undo" | "redo";

export interface EditorReceipt {
  readonly opId: string;
  readonly requestDigest: string;
  readonly candidateDigest: string;
  readonly reviewedBase: string;
  readonly sequence: number;
  readonly kind: EditorCommitKind;
}

export interface EditorReview {
  readonly proposalId: string;
  readonly candidateDigest: string;
  readonly reviewedBase: string;
}

export interface EditorDiffEntry {
  readonly id: string;
  readonly label: string;
  readonly viewIds: readonly ViewRef[];
}

export interface EditorDiff {
  readonly added: readonly EditorDiffEntry[];
  readonly changed: readonly EditorDiffEntry[];
  readonly removed: readonly EditorDiffEntry[];
  readonly rerouted: readonly EditorDiffEntry[];
  readonly moved: readonly SubtreeMoveEntry[];
}

export interface EditorPreview {
  readonly status: "preview";
  readonly review: EditorReview;
  readonly expiresAt: number;
  readonly candidate: EditorProjectV1;
  readonly diff: EditorDiff;
}

export type EditorDecision =
  | { readonly status: "accepted"; readonly receipt: EditorReceipt }
  | { readonly status: "conflict" | "refused"; readonly reason: EditorReason };

export interface EditorSnapshot {
  readonly sequence: number;
  readonly project: EditorProjectV1;
  readonly head: EditorHead;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export interface EditorAuditEntry {
  readonly receipt: EditorReceipt;
  readonly committedAt: number;
  readonly after: EditorHead;
  readonly intents: readonly (EditorIntent | "undo" | "redo")[];
  readonly pinChanges: readonly OccurrenceRef[];
  readonly moved: readonly SubtreeMoveEntry[];
}

export interface EditorCameraTransform {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export type EditorDraftOverlay =
  | { readonly kind: "selection"; readonly selections: readonly EditorSelection[] }
  | { readonly kind: "ghost"; readonly bounds: Rect; readonly label: string; readonly valid: boolean }
  | { readonly kind: "rubberband"; readonly from: Point; readonly to: Point; readonly valid: boolean }
  | { readonly kind: "guides"; readonly x?: number; readonly y?: number }
  | { readonly kind: "preview-diff"; readonly diff: EditorDiff };

/** Replaceable renderer contract. No layout, validation or writes inside a renderer. */
export interface EditorRenderer<TSurface = unknown> {
  mount(surface: TSurface): void;
  update(scene: EditorSceneProjection, dirtyIds?: readonly OccurrenceRef[]): void;
  setCamera(transform: EditorCameraTransform, devicePixelRatio: number): void;
  drawOverlay(draft: EditorDraftOverlay | null): void;
  dispose(): void;
}

export type EditorViewCoverage = "complete" | "local-only";

export interface EditorHostBinding {
  readonly projectId: string;
  readonly documentId: DocumentRef;
  readonly activeViewId: ViewRef;
  readonly profile: ProfileId;
  readonly allowedActions: readonly EditorAction[];
  readonly coverage: EditorViewCoverage;
  readonly project: EditorProjectV1;
  readonly storage: EditorStorage;
  readonly baseDigest?: string;
}

export interface EditorViewportState {
  readonly transform: EditorCameraTransform;
  readonly scrollLeft: number;
  readonly scrollTop: number;
  readonly width: number;
  readonly height: number;
  readonly devicePixelRatio: number;
}

export type EditorExitReason = "user" | "revoked" | "replaced" | "disposed";

export interface EditorAttachInput {
  readonly slot: unknown;
  readonly binding: EditorHostBinding;
  readonly pack: EditorPack;
  readonly viewport: EditorViewportState;
  readonly onSnapshot: (snapshot: EditorSnapshot) => void;
  readonly onDone: (reason: EditorExitReason) => void;
  readonly onError: (error: Error) => void;
}

export interface EditorAttachment {
  updateViewport(viewport: EditorViewportState): void;
  updateBinding(binding: EditorHostBinding): void;
  dispose(): void;
}

export interface EditorLoadedBundle {
  readonly pack: EditorPack;
  readonly attach: (input: EditorAttachInput) => EditorAttachment;
}

/** Optional capability passed to `DiagramSceneFigure` by a trusted host. */
export interface EditorEditingCapability {
  readonly enabled: boolean;
  readonly binding: EditorHostBinding;
  readonly load: (profile: ProfileId) => Promise<EditorLoadedBundle>;
}
