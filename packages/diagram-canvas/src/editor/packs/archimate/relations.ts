/**
 * ArchiMate pack relation legality (Stage 1 / A02).
 *
 * Indexes the ordered (relation, source, target) tuples of the pinned
 * ArchiMate 3.2 matrix once, then filters the eleven line kinds by that
 * matrix, the junction incident-type uniformity rule and the grouping
 * hierarchy. Entity ends only: containment stays out of the chooser.
 */

import {
  ARCHIMATE_NESTABLE_TYPES,
  ARCHIMATE_RELATIONSHIP_IDS,
  expandArchimateTuples,
  type EntityRef,
  type RelationRef,
} from "@sentropic/diagram-core";
import type {
  EditorEndpointTarget,
  EditorLegalEnd,
  EditorPackContext,
  EditorReason,
  EditorRelationEnd,
  EditorRelationKindOption,
  EditorRoleSpec,
} from "../../core/contracts.js";

interface MatrixIndex {
  readonly byPair: ReadonlyMap<string, readonly string[]>;
}

/** key = `${relationType}\u0000${sourceType}\u0000${targetType}`. */
function pairKey(relationType: string, sourceType: string, targetType: string): string {
  return `${relationType}\u0000${sourceType}\u0000${targetType}`;
}

let cached: MatrixIndex | undefined;

function matrixIndex(): MatrixIndex {
  if (cached !== undefined) return cached;
  const byPair = new Map<string, string[]>();
  for (const tuple of expandArchimateTuples()) {
    // Relation-target endpoints (`@relation`) are legal per the profile
    // carrier but are not offered by the first-line entity chooser.
    if (tuple.sourceType === "@relation" || tuple.targetType === "@relation") continue;
    const key = pairKey(tuple.relationType, tuple.sourceType, tuple.targetType);
    const list = byPair.get(key);
    if (list === undefined) byPair.set(key, [tuple.relationType]);
    else if (!list.includes(tuple.relationType)) list.push(tuple.relationType);
  }
  cached = { byPair };
  return cached;
}

/** Relation kinds permitted between two concrete entity types, matrix-ordered. */
export function legalRelationTypes(sourceType: string, targetType: string): readonly string[] {
  const index = matrixIndex();
  const out: string[] = [];
  for (const relationType of ARCHIMATE_RELATIONSHIP_IDS) {
    if (index.byPair.has(pairKey(relationType, sourceType, targetType))) out.push(relationType);
  }
  return out;
}

const RELATION_LABELS: Readonly<Record<string, string>> = {
  composition: "Composition",
  aggregation: "Aggregation",
  assignment: "Assignment",
  realization: "Realization",
  serving: "Serving",
  access: "Access",
  influence: "Influence",
  triggering: "Triggering",
  flow: "Flow",
  association: "Association",
  specialization: "Specialization",
};

const DIRECTED: Readonly<Record<string, boolean>> = {
  composition: true,
  aggregation: true,
  assignment: true,
  realization: true,
  serving: true,
  access: true,
  influence: true,
  triggering: true,
  flow: true,
  association: false,
  specialization: true,
};

function entityTypeOf(context: EditorPackContext, target: EditorEndpointTarget): string | undefined {
  if (typeof target !== "string" || !target.startsWith("entity:")) {
    // PortRef / RelationRef: not entity ends.
    return undefined;
  }
  const entity = context.document.entities[target as EntityRef];
  return entity?.type;
}

/** The roles every ArchiMate relationship declares: one source, one target. */
const BINARY_ROLES: readonly EditorRoleSpec[] = [
  { role: "source", min: 1, max: 1, targets: ["entity"] },
  { role: "target", min: 1, max: 1, targets: ["entity"] },
];

function endsByRole(ends: readonly EditorRelationEnd[], role: string): readonly EditorRelationEnd[] {
  return ends.filter((end) => end.role === role);
}

/**
 * Incident-type uniformity: a Junction may only carry one distinct relation
 * type across all its incident relations (ArchiMate 3.2). Returns the set of
 * relation types already incident on the entity, from the document.
 */
function incidentRelationTypes(context: EditorPackContext, entity: EntityRef): ReadonlySet<string> {
  const out = new Set<string>();
  for (const relation of Object.values(context.document.relations)) {
    if (relation.profile !== "archimate@2") continue;
    if (relation.endpoints.some((endpoint) => endpoint.target === entity)) {
      out.add(relation.type);
    }
  }
  return out;
}

function junctionUniformityReason(
  context: EditorPackContext,
  entity: EntityRef,
  entityType: string,
  relationType: string,
): EditorReason | undefined {
  if (entityType !== "junction") return undefined;
  const incident = incidentRelationTypes(context, entity);
  if (incident.size === 0) return undefined;
  if (incident.size === 1 && incident.has(relationType)) return undefined;
  return {
    code: "junction-incident-uniformity",
    message: `Junction ${entity} already carries relation type(s) ${[...incident].sort().join(", ")}; a junction may only connect one relation type`,
    refs: [entity],
  };
}

/**
 * Legal ends for one role of one relation type: every drawn entity occurrence
 * of the active view whose concrete type the ordered matrix permits, minus
 * already-selected occurrences, with typed reasons for each refusal.
 */
export function archimateLegalEnds(input: {
  readonly context: EditorPackContext;
  readonly role: string;
  readonly relationType?: string;
  readonly selectedEnds: readonly EditorRelationEnd[];
}): readonly EditorLegalEnd[] {
  const { context, role, relationType, selectedEnds } = input;
  const view = context.views[context.activeViewId];
  if (view === undefined) return [];
  const chosen = new Set(selectedEnds.map((end) => end.occurrence));
  // The opposite end, when already chosen, constrains this end through the
  // ordered matrix: source→target direction matters.
  const oppositeRole = role === "source" ? "target" : role === "target" ? "source" : undefined;
  const opposite = oppositeRole === undefined ? undefined : endsByRole(selectedEnds, oppositeRole)[0];
  const oppositeType =
    opposite === undefined ? undefined : entityTypeOf(context, opposite.target);
  const out: EditorLegalEnd[] = [];
  for (const occurrence of Object.values(view.entityOccurrences)) {
    const entity = context.document.entities[occurrence.entity];
    if (entity === undefined || entity.profile !== "archimate@2") continue;
    const reasons: EditorReason[] = [];
    if (chosen.has(occurrence.id)) {
      reasons.push({
        code: "already-selected",
        message: `Occurrence ${occurrence.id} is already bound in this relation`,
        refs: [occurrence.id],
      });
    }
    // Entity occurrences only: port and relation occurrences are never listed.
    // (The loop already iterates view.entityOccurrences, so every candidate
    // is an entity end by construction.)
    if (relationType !== undefined && oppositeType !== undefined) {
      const [sourceType, targetType] =
        role === "source" ? [entity.type, oppositeType] : [oppositeType, entity.type];
      if (!matrixIndex().byPair.has(pairKey(relationType, sourceType, targetType))) {
        reasons.push({
          code: "matrix-violation",
          message: `${RELATION_LABELS[relationType] ?? relationType} is unavailable in this direction for the selected elements.`,
          refs: [occurrence.entity],
        });
      }
    }
    if (relationType !== undefined) {
      const uniformity = junctionUniformityReason(context, occurrence.entity, entity.type, relationType);
      if (uniformity !== undefined) reasons.push(uniformity);
    }
    out.push({
      role,
      target: occurrence.entity,
      occurrence: occurrence.id,
      legal: reasons.length === 0,
      reasons,
    });
  }
  return out;
}

/**
 * Relation kind options for the currently selected ends: the eleven line
 * kinds filtered by the ordered matrix, junction uniformity and hierarchy.
 * `groupingContainment` (the hierarchy) is never offered here.
 */
export function archimateRelationKinds(input: {
  readonly context: EditorPackContext;
  readonly ends: readonly EditorRelationEnd[];
}): readonly EditorRelationKindOption[] {
  const { context, ends } = input;
  const sources = endsByRole(ends, "source");
  const targets = endsByRole(ends, "target");
  const sourceEnd = sources[0];
  const targetEnd = targets[0];
  const binary = ends.length === 2 && sourceEnd !== undefined && targetEnd !== undefined;
  const sourceType = sourceEnd === undefined ? undefined : entityTypeOf(context, sourceEnd.target);
  const targetType = targetEnd === undefined ? undefined : entityTypeOf(context, targetEnd.target);
  const out: EditorRelationKindOption[] = [];
  for (const relationType of ARCHIMATE_RELATIONSHIP_IDS) {
    const reasons: EditorReason[] = [];
    if (!binary) {
      reasons.push({
        code: "role-mismatch",
        message: `${RELATION_LABELS[relationType] ?? relationType} requires exactly one source and one target end`,
      });
    } else if (sourceType === undefined || targetType === undefined) {
      reasons.push({ code: "entity-ends-only", message: "ArchiMate relations join entity ends only" });
    } else {
      if (!matrixIndex().byPair.has(pairKey(relationType, sourceType, targetType))) {
        reasons.push({
          code: "matrix-violation",
          message: `${RELATION_LABELS[relationType] ?? relationType} is unavailable in this direction for the selected elements.`,
          refs: [sourceEnd!.target as string, targetEnd!.target as string],
        });
      }
      const sourceUniformity =
        sourceEnd === undefined
          ? undefined
          : junctionUniformityReason(context, sourceEnd.target as EntityRef, sourceType, relationType);
      if (sourceUniformity !== undefined) reasons.push(sourceUniformity);
      const targetUniformity =
        targetEnd === undefined
          ? undefined
          : junctionUniformityReason(context, targetEnd.target as EntityRef, targetType, relationType);
      if (targetUniformity !== undefined) reasons.push(targetUniformity);
      // Never reverse silently: the matrix lookup above is ordered, so a
      // reverse-only tuple is already refused with `matrix-violation`.
    }
    // An exact duplicate (same kind, same ordered role targets) already
    // exists in the document: refuse and offer to show the existing fact.
    let existingRelationId: RelationRef | undefined;
    if (binary && sourceEnd !== undefined && targetEnd !== undefined && reasons.length === 0) {
      for (const relation of Object.values(context.document.relations)) {
        if (relation.profile !== "archimate@2" || relation.type !== relationType) continue;
        const relSource = relation.endpoints.find((endpoint) => endpoint.role === "source")?.target;
        const relTarget = relation.endpoints.find((endpoint) => endpoint.role === "target")?.target;
        if (relSource === sourceEnd.target && relTarget === targetEnd.target) {
          reasons.push({
            code: "duplicate-relation",
            message: `An identical ${RELATION_LABELS[relationType] ?? relationType} already exists between these targets`,
            refs: [relation.id],
          });
          existingRelationId = relation.id;
          break;
        }
      }
    }
    out.push({
      relationType,
      label: RELATION_LABELS[relationType] ?? relationType,
      direction: DIRECTED[relationType] ? "directed" : "undirected",
      roles: BINARY_ROLES,
      legal: reasons.length === 0,
      reasons,
      ...(existingRelationId === undefined ? {} : { existingRelationId }),
    });
  }
  return out;
}

/** Nestable (frame-drawing) types, re-exported for the A03 retype rules. */
export { ARCHIMATE_NESTABLE_TYPES };
