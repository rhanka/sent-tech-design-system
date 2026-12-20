/**
 * Local test doubles for the Stage 0 diagram editor contracts (C02).
 * Kept strictly under `tests/` so shipped bundles contain no fake packs or
 * in-memory storage doubles.
 */

import {
  GENERIC2_PROFILE_ID,
  createDocument,
  createPlacement,
  createView,
  documentRef,
  entityRef,
  occurrenceRef,
  relationRef,
  viewRef,
  type Entity,
  type EntityOccurrence,
  type OccurrenceRef,
  type ProfileId,
  type ViewDocument,
} from "@sentropic/diagram-core";
import {
  EDITOR_ACTIONS,
  EDITOR_PROJECT_SCHEMA,
  EDITOR_SCENE_SCHEMA,
  type EditorCameraTransform,
  type EditorDraftOverlay,
  type EditorHostBinding,
  type EditorPack,
  type EditorProjectV1,
  type EditorRelationEnd,
  type EditorRelationKindOption,
  type EditorRenderer,
  type EditorSceneProjection,
  type EditorStorage,
} from "../../src/editor/core/index.js";
import type { SceneModel } from "../../src/presentation/diagramSceneModel.js";

export interface MemoryEditorStorage extends EditorStorage {
  failNextLoad: boolean;
  failNextSave: boolean;
  readonly reads: number;
  readonly writes: number;
  peek(): string | null;
}

export function createMemoryEditorStorage(initial: string | null = null): MemoryEditorStorage {
  let record: string | null = initial;
  let reads = 0;
  let writes = 0;
  const storage: MemoryEditorStorage = {
    failNextLoad: false,
    failNextSave: false,
    get reads() {
      return reads;
    },
    get writes() {
      return writes;
    },
    peek() {
      return record;
    },
    async load() {
      reads += 1;
      if (this.failNextLoad) {
        this.failNextLoad = false;
        throw new Error("simulated load failure");
      }
      return record;
    },
    async compareAndSwap(expected, next) {
      writes += 1;
      if (this.failNextSave) {
        this.failNextSave = false;
        throw new Error("simulated save failure");
      }
      if (record !== expected) return false;
      record = next;
      return true;
    },
  };
  return storage;
}

function emptySceneModel(): SceneModel {
  return {
    badges: [],
    flows: {
      scenarios: [],
      byRelation: {},
    } as unknown as SceneModel["flows"],
    flowTargets: {},
    nodeTargets: [],
    flowRepresentatives: {},
    flowEnds: {},
    flowAncestors: {},
    flowSummaryLabels: {},
    contentSize: { width: 0, height: 0 },
    nodes: [],
    edges: [],
    labels: [],
    r7Connectors: false,
    connectorCutouts: [],
    orientations: {},
  };
}

export interface FakePackOptions<P extends ProfileId = ProfileId> {
  readonly profile?: P;
  readonly version?: string;
}

/**
 * Fake notation pack supporting n-ary relations with repeated `member` roles
 * (2..8 ends) and zero preview-painter hooks.
 */
export function createFakePack<P extends ProfileId = typeof GENERIC2_PROFILE_ID>(
  options: FakePackOptions<P> = {},
): EditorPack<P> {
  const profile = (options.profile ?? GENERIC2_PROFILE_ID) as P;
  const version = options.version ?? "fake-pack/1";
  return {
    profile,
    version,
    palette: [
      { id: "node", label: "Card", group: "elements", defaultSize: { width: 160, height: 72 } },
      { id: "container", label: "Zone", group: "elements", isContainer: true, defaultSize: { width: 320, height: 220 } },
    ],
    fields({ kind, type }) {
      if (kind === "entity") {
        return [
          { name: "name", label: "Name", kind: "text", required: true, maxLength: 200 },
          ...(type === "node" ? [{ name: "category", label: "Category", kind: "text" as const, maxLength: 40 }] : []),
        ];
      }
      return [{ name: "label", label: "Label", kind: "text", maxLength: 200 }];
    },
    measure({ entityType }) {
      return entityType === "container"
        ? { width: 320, height: 220, minWidth: 160, minHeight: 120 }
        : { width: 160, height: 72, minWidth: 96, minHeight: 48 };
    },
    legalEnds({ context, role, selectedEnds }) {
      const view = context.views[context.activeViewId];
      if (view === undefined) return [];
      const chosen = new Set(selectedEnds.map((end) => end.occurrence));
      return Object.values(view.entityOccurrences).map((occ) => ({
        role,
        target: occ.entity,
        occurrence: occ.id,
        legal: !chosen.has(occ.id),
        reasons: chosen.has(occ.id)
          ? [{ code: "already-selected", message: `Occurrence ${occ.id} is already bound in this relation` }]
          : [],
      }));
    },
    relationKinds({ ends }): readonly EditorRelationKindOption[] {
      const memberCount = ends.filter((end) => end.role === "member").length;
      const allMembers = ends.length > 0 && memberCount === ends.length;
      const distinctOccurrences = new Set(ends.map((end) => end.occurrence)).size === ends.length;
      const associationLegal = allMembers && distinctOccurrences && memberCount >= 2 && memberCount <= 8;
      const associationReasons = [];
      if (!allMembers) {
        associationReasons.push({ code: "role-mismatch", message: "Association accepts only repeated member roles" });
      }
      if (!distinctOccurrences) {
        associationReasons.push({ code: "duplicate-member", message: "Each member occurrence may appear only once" });
      }
      if (memberCount < 2 || memberCount > 8) {
        associationReasons.push({ code: "arity-out-of-range", message: "Association requires 2 to 8 member ends" });
      }
      const isBinary =
        ends.length === 2 &&
        ends.some((end) => end.role === "source") &&
        ends.some((end) => end.role === "target");
      return [
        {
          relationType: "link",
          label: "Link",
          direction: "directed",
          roles: [
            { role: "source", min: 1, max: 1, targets: ["entity", "port"] },
            { role: "target", min: 1, max: 1, targets: ["entity", "port"] },
          ],
          legal: isBinary,
          reasons: isBinary ? [] : [{ code: "role-mismatch", message: "Link requires one source and one target end" }],
        },
        {
          relationType: "association",
          label: "Association",
          direction: "undirected",
          roles: [{ role: "member", min: 2, max: 8, targets: ["entity"] }],
          legal: associationLegal,
          reasons: associationReasons,
        },
      ];
    },
    retypes({ context, entity, targetType }) {
      const current = context.document.entities[entity];
      if (current === undefined) return [];
      const candidates = current.type === "node" ? ["container"] : ["node"];
      return candidates
        .filter((id) => targetType === undefined || id === targetType)
        .map((id) => ({
          targetType: id,
          label: id === "container" ? "Zone" : "Card",
          legal: true,
          reasons: [],
          affectedViews: Object.keys(context.views) as (typeof context.activeViewId)[],
        }));
    },
    validate() {
      return [];
    },
    projectScene({ viewId }): EditorSceneProjection {
      return {
        schema: EDITOR_SCENE_SCHEMA,
        viewId,
        scene: emptySceneModel(),
        subparts: [],
      };
    },
  };
}

export type RecordedRendererCall =
  | { readonly method: "mount"; readonly surface: unknown }
  | { readonly method: "update"; readonly viewId: string; readonly dirtyIds?: readonly OccurrenceRef[] }
  | { readonly method: "setCamera"; readonly transform: EditorCameraTransform; readonly devicePixelRatio: number }
  | { readonly method: "drawOverlay"; readonly draft: EditorDraftOverlay | null }
  | { readonly method: "dispose" };

export interface RecordingRenderer<TSurface = unknown> extends EditorRenderer<TSurface> {
  readonly calls: RecordedRendererCall[];
}

export function createRecordingRenderer<TSurface = unknown>(): RecordingRenderer<TSurface> {
  const calls: RecordedRendererCall[] = [];
  return {
    calls,
    mount(surface) {
      calls.push({ method: "mount", surface });
    },
    update(scene, dirtyIds) {
      calls.push(
        dirtyIds === undefined
          ? { method: "update", viewId: scene.viewId }
          : { method: "update", viewId: scene.viewId, dirtyIds },
      );
    },
    setCamera(transform, devicePixelRatio) {
      calls.push({ method: "setCamera", transform, devicePixelRatio });
    },
    drawOverlay(draft) {
      calls.push({ method: "drawOverlay", draft });
    },
    dispose() {
      calls.push({ method: "dispose" });
    },
  };
}

export interface NestedFixture {
  readonly project: EditorProjectV1;
  readonly binding: EditorHostBinding;
  readonly storage: MemoryEditorStorage;
  readonly groupOcc: OccurrenceRef;
  readonly childOcc: OccurrenceRef;
  readonly grandchildOcc: OccurrenceRef;
  readonly siblingOcc: OccurrenceRef;
  readonly memberEnds: readonly EditorRelationEnd[];
}

export function createNestedFixture(profile: ProfileId = GENERIC2_PROFILE_ID): NestedFixture {
  const docId = documentRef("stage0-doc");
  const activeViewId = viewRef("stage0-view");
  const groupEntity = entityRef("zone-a");
  const childEntity = entityRef("zone-b");
  const grandchildEntity = entityRef("card-c");
  const siblingEntity = entityRef("card-d");
  const groupOcc = occurrenceRef("occ-zone-a");
  const childOcc = occurrenceRef("occ-zone-b");
  const grandchildOcc = occurrenceRef("occ-card-c");
  const siblingOcc = occurrenceRef("occ-card-d");

  const entities: Record<string, Entity> = {
    [groupEntity]: { id: groupEntity, profile, type: "container", attributes: { name: { kind: "text", value: "Zone A" } } },
    [childEntity]: { id: childEntity, profile, type: "container", attributes: { name: { kind: "text", value: "Zone B" } } },
    [grandchildEntity]: { id: grandchildEntity, profile, type: "node", attributes: { name: { kind: "text", value: "Card C" } } },
    [siblingEntity]: { id: siblingEntity, profile, type: "node", attributes: { name: { kind: "text", value: "Card D" } } },
  };
  const entityOccurrences: Record<string, EntityOccurrence> = {
    [groupOcc]: { id: groupOcc, entity: groupEntity, geometry: { x: 40, y: 40, width: 400, height: 300 } },
    [childOcc]: { id: childOcc, entity: childEntity, geometry: { x: 80, y: 100, width: 240, height: 180 }, group: "g-a" },
    [grandchildOcc]: { id: grandchildOcc, entity: grandchildEntity, geometry: { x: 110, y: 150, width: 160, height: 72 }, group: "g-b" },
    [siblingOcc]: { id: siblingOcc, entity: siblingEntity, geometry: { x: 520, y: 40, width: 160, height: 72 } },
  };
  const doc = {
    ...createDocument({ documentId: docId, profileRefs: [profile] }),
    entities,
    relations: {
      [relationRef("contains-a-b")]: {
        id: relationRef("contains-a-b"),
        profile,
        type: "contains",
        endpoints: [
          { role: "parent", target: groupEntity },
          { role: "child", target: childEntity },
        ],
        attributes: {},
      },
      [relationRef("contains-b-c")]: {
        id: relationRef("contains-b-c"),
        profile,
        type: "contains",
        endpoints: [
          { role: "parent", target: childEntity },
          { role: "child", target: grandchildEntity },
        ],
        attributes: {},
      },
    },
  };
  const view: ViewDocument = {
    ...createView({ viewId: activeViewId, semanticDocumentId: docId }),
    entityOccurrences,
    groups: {
      "g-a": { id: "g-a", occurrence: groupOcc },
      "g-b": { id: "g-b", occurrence: childOcc },
    },
  };
  const placement = createPlacement({ documentId: docId, viewId: activeViewId, layoutMode: "manual" });
  const project: EditorProjectV1 = {
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: "proj-stage0",
    profile,
    document: doc,
    views: { [activeViewId]: view },
    placements: { [activeViewId]: placement },
    presentations: {},
    folds: { [activeViewId]: [] },
  };
  const storage = createMemoryEditorStorage();
  const binding: EditorHostBinding = {
    projectId: project.projectId,
    documentId: docId,
    activeViewId,
    profile,
    allowedActions: [...EDITOR_ACTIONS],
    coverage: "complete",
    project,
    storage,
  };
  const memberEnds: readonly EditorRelationEnd[] = [
    { role: "member", target: groupEntity, occurrence: groupOcc },
    { role: "member", target: grandchildEntity, occurrence: grandchildOcc },
    { role: "member", target: siblingEntity, occurrence: siblingOcc },
  ];
  return { project, binding, storage, groupOcc, childOcc, grandchildOcc, siblingOcc, memberEnds };
}
