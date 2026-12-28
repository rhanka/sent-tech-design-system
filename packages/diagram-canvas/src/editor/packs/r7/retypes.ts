/**
 * R7 (`generic@2`) pack retype candidates (Stage 1 / R03).
 *
 * A real node <-> empty container conversion that preserves identity,
 * pins, geometry and references. The field mapping is reversible across
 * every view: shared fields (name, category) survive, type-specific
 * fields map to null, and any present-but-unmappable attribute refuses
 * the retype rather than silently dropping data. Children, active fold
 * bindings and unmappable attributes all block the conversion.
 */

import {
  GENERIC2_PROFILE_ID,
  type AttributeValue,
  type EntityRef,
  type ViewRef,
} from "@sentropic/diagram-core";
import type {
  EditorPackContext,
  EditorReason,
  EditorRetypeOption,
} from "../../core/contracts.js";

/** Fields both node and container declare: they survive the retype. */
const SHARED_FIELDS = ["name", "category"] as const;
/** Fields only a node declares: unmappable onto a container. */
const NODE_ONLY_FIELDS = ["state", "weight", "duration", "createdAt", "pinned", "tags", "owner"] as const;
/** Fields only a container declares: unmappable onto a node. */
const CONTAINER_ONLY_FIELDS = ["kicker", "description"] as const;

function textOf(attributes: Readonly<Record<string, AttributeValue>>, name: string): string | undefined {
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

/** Child occurrences nested inside any drawing of this entity, per view. */
function childOccurrences(context: EditorPackContext, entity: EntityRef): readonly string[] {
  const out: string[] = [];
  for (const view of Object.values(context.views)) {
    for (const occurrence of Object.values(view.entityOccurrences)) {
      if (occurrence.entity !== entity) continue;
      for (const candidate of Object.values(view.entityOccurrences)) {
        if (candidate.group === undefined) continue;
        if (view.groups[candidate.group]?.occurrence === occurrence.id) {
          out.push(candidate.id);
        }
      }
    }
  }
  return out;
}

/** Semantic `contains` children of this entity (even undrawn ones). */
function semanticChildren(context: EditorPackContext, entity: EntityRef): readonly string[] {
  const out: string[] = [];
  for (const relation of Object.values(context.document.relations)) {
    if (relation.profile !== GENERIC2_PROFILE_ID || relation.type !== "contains") continue;
    const parent = relation.endpoints.find((endpoint) => endpoint.role === "parent")?.target;
    if (parent !== entity) continue;
    const child = relation.endpoints.find((endpoint) => endpoint.role === "child")?.target;
    if (typeof child === "string") out.push(child);
  }
  return out;
}

/** Fold-bound occurrences of this entity in any view. */
function foldedOccurrences(context: EditorPackContext, entity: EntityRef): readonly string[] {
  const out: string[] = [];
  for (const view of Object.values(context.views)) {
    const collapsed = new Set(context.folds ? context.folds[view.viewId] : context.collapsed);
    for (const occurrence of Object.values(view.entityOccurrences)) {
      if (occurrence.entity === entity && collapsed.has(occurrence.id)) out.push(occurrence.id);
    }
  }
  return out;
}

/**
 * Retype candidates for one entity: a node converts to an empty container
 * and back. The mapping preserves identity (the caller keeps the entity
 * id), shared fields and references; present type-specific attributes
 * refuse the conversion as unmappable.
 */
export function r7Retypes(input: {
  readonly context: EditorPackContext;
  readonly entity: EntityRef;
  readonly targetType?: string;
}): readonly EditorRetypeOption[] {
  const { context, entity, targetType } = input;
  const current = context.document.entities[entity];
  if (current === undefined || current.profile !== GENERIC2_PROFILE_ID) return [];
  if (current.type !== "node" && current.type !== "container") return [];
  const target = current.type === "node" ? "container" : "node";
  if (targetType !== undefined && targetType !== target) return [];
  const reasons: EditorReason[] = [];
  const attributes = current.attributes;

  // Unmappable attributes: present type-specific fields have no equivalent
  // on the target type and would be silently dropped.
  const typeSpecific = current.type === "node" ? NODE_ONLY_FIELDS : CONTAINER_ONLY_FIELDS;
  for (const field of typeSpecific) {
    if (attributes[field] !== undefined) {
      reasons.push({
        code: "unmappable-attribute",
        message: `Attribute "${field}" has no equivalent on ${target} and would be dropped`,
        refs: [entity],
      });
    }
  }

  if (current.type === "container") {
    // A populated zone refuses to become a card: children would be dropped.
    const drawn = childOccurrences(context, entity);
    const semantic = semanticChildren(context, entity);
    if (drawn.length > 0 || semantic.length > 0) {
      reasons.push({
        code: "has-children",
        message: `Container ${entity} has ${semantic.length} semantic child(ren) and ${drawn.length} nested drawing(s); a node cannot hold children`,
        refs: [entity, ...semantic, ...drawn],
      });
    }
    // An active fold binding draws a frame; a node card cannot keep it.
    const folded = foldedOccurrences(context, entity);
    if (folded.length > 0) {
      reasons.push({
        code: "active-fold",
        message: `Occurrence(s) ${folded.join(", ")} of ${entity} are folded; a node cannot keep the fold binding`,
        refs: [entity, ...folded],
      });
    }
  }

  // Reversible field mapping: shared fields survive, type-specific fields
  // map to null (absent on the target), the target's own fields start null.
  const attributeMapping: Record<string, AttributeValue | null> = {};
  for (const field of SHARED_FIELDS) {
    attributeMapping[field] = attributes[field] ?? null;
  }
  for (const field of typeSpecific) {
    attributeMapping[field] = null;
  }
  const targetSpecific = current.type === "node" ? CONTAINER_ONLY_FIELDS : NODE_ONLY_FIELDS;
  for (const field of targetSpecific) {
    attributeMapping[field] = null;
  }

  return [
    {
      targetType: target,
      label: target === "container" ? "Zone" : "Card",
      legal: reasons.length === 0,
      reasons,
      attributeMapping,
      affectedViews: affectedViewsOf(context, entity),
    },
  ];
}
