import type { OccurrenceRef, SemanticDocument } from "@sentropic/diagram-core";
import type { SceneLayoutInput, ScenePresentation, SceneView } from "../../src/presentation/diagramSceneModel.js";

interface SceneRelation {
  readonly id: string;
  readonly type: string;
  readonly endpoints: readonly { readonly role: string; readonly target: string }[];
}

export interface SyntheticSceneFile {
  readonly document: SemanticDocument;
  readonly presentation: ScenePresentation;
  readonly hints: NonNullable<SceneLayoutInput["hints"]>;
  readonly presets: Readonly<Record<string, readonly OccurrenceRef[]>>;
  readonly parents: Readonly<Record<string, string>>;
  readonly occurrenceOf: Readonly<Record<string, OccurrenceRef>>;
  readonly containers: readonly { readonly id: string; readonly occurrence: OccurrenceRef }[];
  readonly depthParityStart: 0 | 1;
  readonly counts: { readonly containers: number; readonly cards: number; readonly links: number };
}

/**
 * The retained view: one group per container, parents as `grp.<id>`, fold
 * state neutral (`collapsed: false`) because the fold state travels in
 * `layoutScene({ collapsed })`, exactly as the live hosts pass it.
 */
export function buildSyntheticView(file: SyntheticSceneFile): SceneView {
  const groups = Object.fromEntries(file.containers.map((container) => {
    const parent = file.parents[container.id];
    return [`grp.${container.id}`, {
      id: `grp.${container.id}`,
      label: container.id,
      occurrence: container.occurrence,
      collapsed: false,
      ...(parent === undefined ? {} : { parent: `grp.${parent}` }),
    }];
  }));
  const entityOccurrences = Object.fromEntries(Object.keys(file.document.entities).map((entityId) => {
    const local = entityId.replace(/^entity:/, "");
    const occurrence = file.occurrenceOf[local]!;
    const parent = file.parents[local];
    return [occurrence, {
      id: occurrence,
      entity: entityId,
      geometry: { x: 0, y: 0, width: 460, height: 200 },
      z: 0,
      ...(parent === undefined ? {} : { group: `grp.${parent}` }),
    }];
  }));
  const relationOccurrences = Object.fromEntries(
    Object.entries(file.document.relations as unknown as Readonly<Record<string, SceneRelation>>)
      .filter(([, relation]) => relation.type !== "contains")
      .map(([relationId, relation]) => {
        const occurrence = relationId.replace("relation:", "occurrence:relation.");
        return [occurrence, {
          id: occurrence,
          relation: relationId,
          endpoints: relation.endpoints.map((endpoint) => ({
            role: endpoint.role,
            occurrence: file.occurrenceOf[endpoint.target.replace(/^entity:/, "")]!,
          })),
        }];
      }),
  );
  return {
    viewId: "view:fold-perf",
    semanticDocumentId: file.document.documentId,
    revision: 1,
    entityOccurrences,
    relationOccurrences,
    portOccurrences: {},
    groups,
    filters: [],
    presentation: { camera: { x: 0, y: 0, zoom: 1 }, diagram: file.presentation },
  } as unknown as SceneView;
}
