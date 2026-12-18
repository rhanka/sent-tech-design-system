import { canonicalBytes, verifyPlacementLocks, type DocumentRef, type ViewRef, type ProfileId } from "../index.js";
import type { Drawing } from "./constraints.js";
import type { Scope, Json, ProjectSnapshot, Base } from "./index.js";
import { counter, digest, ensure, sorted, sha } from "./batch.js";

export type RetainedHead = Scope & {
  schema: "ds:retained-head/1";
  sequence: number;
  family: ProfileId;
  viewSchema: number;
  sourceDigest: string;
  presentationDigest: string;
  retainedViewDigest: string;
  placementDigest: string;
  constraintDigest: string;
};
export type SceneHead = Scope & {
  schema: "ds:studio-scene-head/1";
  sequence: number;
  sourceRevision: string;
  seedDigest: string;
  projectionDigest: string;
  recipeDigest: string;
};
export type ProjectManifest = {
  schema: "ds:edit-project/1";
  workspace: string;
  project: string;
  documentId: DocumentRef;
  sourceRevision: string;
  sourceDigest: string;
  generation: number;
  modelDigest: string;
  revision: number;
  pins: Readonly<Record<string, string>>;
  companions: Record<string, { digest: string; sequence: number }>;
  recipeDigest: string;
  viewHeads: Base["viewHeads"];
};
export type Project = ProjectSnapshot & {
  heads: Record<ViewRef, RetainedHead | SceneHead>;
  companions: Record<string, Json>;
  scene?: { seed: Json; projection: Json };
};
export type BindingInfo = Pick<
  ProjectManifest,
  "workspace" | "project" | "sourceRevision" | "sourceDigest" | "generation" | "pins" | "recipeDigest"
>;
export type Content = Pick<
  Project,
  "documentId" | "viewId" | "placement" | "constraints" | "retained" | "model" | "companions" | "scene"
>;

export function drawingOf(p: Content, id = p.viewId): Drawing {
  const view = p.retained[id],
    placement = p.placement[id],
    constraints = p.constraints[id];
  ensure(
    view &&
      placement &&
      constraints &&
      placement.layoutMode === "rank" &&
      constraints.schema === "ds:cooperation-constraints/1" &&
      view.semanticDocumentId === p.documentId &&
      view.viewId === id &&
      placement.schema === "ds:diagram-placement/1" &&
      !verifyPlacementLocks(placement, view).length,
    "incomplete-snapshot",
  );
  for (const [key, lock] of Object.entries(placement.locks)) {
    const rect = view.entityOccurrences[key]?.geometry;
    ensure(
      rect &&
        lock.occurrence === key &&
        Number.isFinite(lock.x) &&
        Number.isFinite(lock.y) &&
        rect.x === lock.x &&
        rect.y === lock.y,
      "pin-conflict",
    );
  }
  return { view, placement, constraints, document: p.model.document };
}

function advance(old: { sequence: number } | undefined, next: object) {
  if (!old) return 0;
  return counter(old.sequence + Number(digest(old) !== digest({ ...next, sequence: old.sequence })));
}
export function projectHead(input: Content, binding: BindingInfo, previous?: Project): Project {
  const { documentId, viewId, model, retained, placement, constraints, companions, scene } = input;
  const { workspace, project, generation, sourceDigest, sourceRevision, recipeDigest, pins } = binding;
  ensure(
    documentId === model.document.documentId &&
      workspace &&
      project &&
      sourceRevision &&
      sha(sourceDigest) &&
      sha(recipeDigest) &&
      Object.keys(pins).length,
    "missing-binding",
  );
  const heads: Project["heads"] = {},
    viewHeads: Record<ViewRef, string> = {};
  const keys = sorted(Object.keys(retained));
  for (const map of [model.views, placement, constraints])
    ensure(digest(keys) === digest(sorted(Object.keys(map))), "incomplete-snapshot");
  const family = model.document.profileRefs[0]!;
  ensure(family && model.document.profileRefs.length === 1, "profile-mismatch");
  for (const id of keys as ViewRef[]) {
    const drawing = drawingOf(input, id);
    const head = {
      schema: "ds:retained-head/1" as const,
      documentId,
      viewId: id,
      family,
      viewSchema: 5,
      sourceDigest: digest(drawing.view),
      presentationDigest: digest(drawing.view.presentation),
      retainedViewDigest: digest(model.views[id]),
      placementDigest: digest(drawing.placement),
      constraintDigest: digest(drawing.constraints),
    };
    heads[id] = { ...head, sequence: advance(previous?.heads[id], head) };
    viewHeads[id] = digest(heads[id]);
  }
  if (scene) {
    ensure(!keys.length && family === "generic@2", "profile-mismatch");
    const head = {
      schema: "ds:studio-scene-head/1" as const,
      documentId,
      viewId,
      sourceRevision,
      recipeDigest,
      seedDigest: digest(scene.seed),
      projectionDigest: digest(scene.projection),
    };
    heads[viewId] = { ...head, sequence: advance(previous?.heads[viewId], head) };
    viewHeads[viewId] = digest(heads[viewId]);
  }
  ensure(heads[viewId], "missing-binding");
  const companionRefs = sorted(Object.keys(companions));
  const manifest: ProjectManifest = {
    schema: "ds:edit-project/1",
    workspace,
    project,
    documentId,
    sourceRevision,
    sourceDigest,
    generation: counter(generation),
    modelDigest: digest(model.document),
    revision: counter(model.document.revision),
    pins,
    companions: Object.fromEntries(
      companionRefs.map((id) => {
        const next = { digest: digest(companions[id]) };
        return [id, { ...next, sequence: advance(previous?.manifest.companions[id], next) }];
      }),
    ),
    recipeDigest,
    viewHeads,
  };
  return {
    documentId,
    viewId,
    generation,
    model,
    retained,
    placement,
    constraints,
    heads,
    companions,
    companionRefs,
    ...(scene ? { scene, sceneRef: digest(scene) } : {}),
    manifest,
    base: { revision: manifest.revision, projectDigest: digest(manifest), viewHeads },
  };
}
export function verifyProject(p: Project) {
  ensure(canonicalBytes(projectHead(p, p.manifest, p)) === canonicalBytes(p), "incomplete-snapshot");
}
