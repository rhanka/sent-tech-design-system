/**
 * ArchiMate pack retype candidates (Stage 1 / A03).
 *
 * Maps derived attributes (layer, aspect) onto the target type and rejects
 * invalid incident, nesting and fold candidates. The matrix decides which
 * retypes keep every incident relation legal; a hidden edge still counts.
 */

import {
  ARCHIMATE_CATALOGUE,
  ARCHIMATE_NESTABLE_TYPES,
  expandArchimateTuples,
  type AttributeValue,
  type EntityRef,
  type ViewRef,
} from "@sentropic/diagram-core";
import type {
  EditorPackContext,
  EditorReason,
  EditorRetypeOption,
} from "../../core/contracts.js";

const ROW_BY_ID: ReadonlyMap<string, (typeof ARCHIMATE_CATALOGUE)[number]> = new Map(
  ARCHIMATE_CATALOGUE.map((row) => [row.id, row]),
);

/** Ordered set of relation types permitted from `sourceType` to `targetType`. */
let tupleIndex: ReadonlyMap<string, ReadonlySet<string>> | undefined;

function relationTypesBetween(sourceType: string, targetType: string): ReadonlySet<string> {
  if (tupleIndex === undefined) {
    const map = new Map<string, Set<string>>();
    for (const tuple of expandArchimateTuples()) {
      if (tuple.sourceType === "@relation" || tuple.targetType === "@relation") continue;
      const key = `${tuple.sourceType}\u0000${tuple.targetType}`;
      let set = map.get(key);
      if (set === undefined) {
        set = new Set();
        map.set(key, set);
      }
      set.add(tuple.relationType);
    }
    tupleIndex = map;
  }
  return tupleIndex.get(`${sourceType}\u0000${targetType}`) ?? new Set();
}

/** Every relation type incident on the entity, from the document (hidden edges included). */
function incidentRelations(context: EditorPackContext, entity: EntityRef) {
  const out: { readonly id: string; readonly type: string; readonly other: EntityRef; readonly role: string }[] = [];
  for (const relation of Object.values(context.document.relations)) {
    if (relation.profile !== "archimate@2") continue;
    for (const endpoint of relation.endpoints) {
      if (endpoint.target !== entity) continue;
      const other = relation.endpoints.find((candidate) => candidate !== endpoint)?.target;
      if (other === undefined || typeof other !== "string" || !other.startsWith("entity:")) continue;
      out.push({ id: relation.id, type: relation.type, other: other as EntityRef, role: endpoint.role });
    }
  }
  return out;
}

function spacedName(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
}

/** The text value of an attribute, when present and textual. */
function textAttributeOf(attributes: Readonly<Record<string, AttributeValue>>, name: string): string | undefined {
  const value = attributes[name];
  return value !== undefined && value.kind === "text" ? value.value : undefined;
}

/** Views where the entity has a drawn occurrence. */
function affectedViewsOf(context: EditorPackContext, entity: EntityRef): readonly ViewRef[] {
  const out: ViewRef[] = [];
  for (const [viewId, view] of Object.entries(context.views)) {
    if (Object.values(view.entityOccurrences).some((occurrence) => occurrence.entity === entity)) {
      out.push(viewId as ViewRef);
    }
  }
  return out;
}

/** Fold bindings that would become invalid under the target type. */
function foldConflict(context: EditorPackContext, entity: EntityRef, targetType: string): EditorReason | undefined {
  const nestable = ARCHIMATE_NESTABLE_TYPES.includes(targetType);
  for (const [viewId, view] of Object.entries(context.views)) {
    for (const occurrence of Object.values(view.entityOccurrences)) {
      if (occurrence.entity !== entity) continue;
      // A folded (collapsed) occurrence draws a frame; only nestable types may.
      const collapsed = context.folds ? context.folds[viewId] ?? [] : context.collapsed;
      if (collapsed.includes(occurrence.id) && !nestable) {
        return {
          code: "incompatible-fold",
          message: `Occurrence ${occurrence.id} in view ${viewId} is folded; ${targetType} cannot draw a frame`,
          refs: [occurrence.id, viewId],
        };
      }
      // Children nested inside this occurrence need a nestable parent type.
      const children = Object.values(view.entityOccurrences).filter(
        (candidate) => candidate.group !== undefined && view.groups[candidate.group]?.occurrence === occurrence.id,
      );
      if (children.length > 0 && !nestable) {
        return {
          code: "invalid-nesting",
          message: `Occurrence ${occurrence.id} in view ${viewId} nests ${children.length} child drawing(s); ${targetType} cannot nest children`,
          refs: [occurrence.id, viewId],
        };
      }
    }
  }
  // Semantic groupingContainment children count even when undrawn: retyping
  // the parent to a non-nestable type would orphan them (matches r7/retypes.ts).
  if (!nestable) {
    for (const relation of Object.values(context.document.relations)) {
      if (relation.profile !== "archimate@2" || relation.type !== "groupingContainment") continue;
      const parent = relation.endpoints.find((endpoint) => endpoint.role === "parent")?.target;
      if (parent !== entity) continue;
      const child = relation.endpoints.find((endpoint) => endpoint.role === "child")?.target;
      return {
        code: "invalid-nesting",
        message: `${entity} parents ${String(child)} through ${relation.id}; ${targetType} cannot nest children`,
        refs: [relation.id, entity],
      };
    }
  }
  return undefined;
}

/**
 * Retype candidates for one entity: every concrete catalogue type that keeps
 * all incident relations legal under the ordered matrix, with the derived
 * attribute mapping the target type requires. Lossy field conversion (a
 * Junction operator, a Grouping name) is refused.
 */
export function archimateRetypes(input: {
  readonly context: EditorPackContext;
  readonly entity: EntityRef;
  readonly targetType?: string;
}): readonly EditorRetypeOption[] {
  const { context, entity, targetType } = input;
  const current = context.document.entities[entity];
  if (current === undefined || current.profile !== "archimate@2") return [];
  const currentRow = ROW_BY_ID.get(current.type);
  if (currentRow === undefined) return [];
  const incident = incidentRelations(context, entity);
  const affectedViews = affectedViewsOf(context, entity);
  const out: EditorRetypeOption[] = [];
  for (const row of ARCHIMATE_CATALOGUE) {
    if (row.id === current.type) continue;
    if (targetType !== undefined && row.id !== targetType) continue;
    const reasons: EditorReason[] = [];
    // Lossy field conversion: a Junction's operator has no meaning elsewhere,
    // and only a Junction carries one.
    if (current.type === "junction" && row.id !== "junction") {
      reasons.push({
        code: "lossy-field-conversion",
        message: `Junction ${entity} carries an operator that ${row.name} cannot hold`,
        refs: [entity],
      });
    }
    if (row.id === "junction" && current.type !== "junction") {
      reasons.push({
        code: "lossy-field-conversion",
        message: `${currentRow.name} ${entity} has no operator to convert into a Junction`,
        refs: [entity],
      });
    }
    // Lossy field conversion: only a Grouping may start without a name;
    // every other concrete type requires one, so an unnamed Grouping cannot
    // be retyped to a name-requiring target without a caller-supplied name.
    if (
      current.type === "grouping"
      && row.id !== "grouping"
      && row.id !== "junction"
      && textAttributeOf(current.attributes, "name") === undefined
    ) {
      reasons.push({
        code: "lossy-field-conversion",
        message: `Grouping ${entity} carries no name; ${row.name} requires one`,
        refs: [entity],
      });
    }
    // Incident edges: every relation touching the entity must stay legal
    // under the ordered matrix with the new type, even when the edge is hidden.
    for (const edge of incident) {
      const other = context.document.entities[edge.other];
      if (other === undefined) continue;
      // groupingContainment is a hierarchy relation (parent/child roles), not
      // a matrix tuple: its legality follows the nestable-parent rule and the
      // any-element child rule, never relationTypesBetween.
      if (edge.type === "groupingContainment") {
        if (edge.role === "parent" && !ARCHIMATE_NESTABLE_TYPES.includes(row.id)) {
          reasons.push({
            code: "invalid-incident-edge",
            message: `groupingContainment requires a nestable parent; ${row.name} cannot keep edge ${edge.id}`,
            refs: [edge.id, entity],
          });
        }
        // A child end accepts any concrete element type: nothing to check.
        continue;
      }
      // A self-loop (both ends on the entity) must be checked with the
      // candidate type on BOTH ends, not the entity's previous type.
      const otherType = edge.other === entity ? row.id : other.type;
      const [sourceType, targetType] =
        edge.role === "source" ? [row.id, otherType] : [otherType, row.id];
      if (!relationTypesBetween(sourceType, targetType).has(edge.type)) {
        reasons.push({
          code: "invalid-incident-edge",
          message: `${edge.type} between ${sourceType} and ${targetType} is not permitted; edge ${edge.id} would become illegal`,
          refs: [edge.id, entity],
        });
      }
    }
    // Junction incident-type uniformity under the new type.
    if (row.id === "junction") {
      const distinct = new Set(incident.map((edge) => edge.type));
      if (distinct.size > 1) {
        reasons.push({
          code: "junction-incident-uniformity",
          message: `Junction ${entity} would connect incompatible relation types ${[...distinct].sort().join(", ")}`,
          refs: [entity],
        });
      }
    }
    // Nesting and fold candidates.
    const fold = foldConflict(context, entity, row.id);
    if (fold !== undefined) reasons.push(fold);
    // Derived attribute mapping: layer and aspect follow the target row.
    const attributeMapping: Record<string, AttributeValue | null> = {};
    if (row.id === "junction") {
      attributeMapping["operator"] = current.type === "junction" ? (current.attributes["operator"] ?? null) : null;
      attributeMapping["name"] = null;
    } else {
      attributeMapping["name"] = current.type === "junction" ? null : (current.attributes["name"] ?? null);
      attributeMapping["operator"] = null;
    }
    if (row.layer === "none") attributeMapping["layer"] = null;
    else attributeMapping["layer"] = { kind: "enum", value: row.layer };
    attributeMapping["aspect"] = { kind: "enum", value: row.aspect };
    out.push({
      targetType: row.id,
      label: spacedName(row.name),
      legal: reasons.length === 0,
      reasons,
      attributeMapping,
      affectedViews,
    });
  }
  return out;
}
