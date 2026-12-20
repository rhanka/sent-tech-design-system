/**
 * R7 (`generic@2`) pack relation legality (Stage 1 / R02).
 *
 * Role and direction checks, independent of containment: a directed `link`
 * joins cards, zones or existing ports, requiring out/inout at the source
 * and in/inout at the target as pack policy. `contains` is a parent/child
 * tree and stays out of the chooser; `association` takes 2..8 `member`
 * ends. Business cycles through `link` and `association` are legal.
 */

import {
  GENERIC2_PROFILE_ID,
  type EntityRef,
  type PortRef,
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

const LINK_ROLES: readonly EditorRoleSpec[] = [
  { role: "source", min: 1, max: 1, targets: ["entity", "port"] },
  { role: "target", min: 1, max: 1, targets: ["entity", "port"] },
];

const ASSOCIATION_ROLES: readonly EditorRoleSpec[] = [
  { role: "member", min: 2, max: 8, targets: ["entity"] },
];

function isEntityTarget(target: EditorEndpointTarget): target is EntityRef {
  return typeof target === "string" && target.startsWith("entity:");
}

function isPortTarget(target: EditorEndpointTarget): target is PortRef {
  return typeof target === "string" && target.startsWith("port:");
}

function portDirectionOf(context: EditorPackContext, target: EditorEndpointTarget): string | undefined {
  if (!isPortTarget(target)) return undefined;
  return context.document.ports[target]?.direction;
}

function endsByRole(ends: readonly EditorRelationEnd[], role: string): readonly EditorRelationEnd[] {
  return ends.filter((end) => end.role === role);
}

/** Pack policy: a link source must be out/inout, its target in/inout. */
function directionReason(
  context: EditorPackContext,
  end: EditorRelationEnd,
  role: "source" | "target",
): EditorReason | undefined {
  const direction = portDirectionOf(context, end.target);
  if (direction === undefined) return undefined; // entity end: no direction rule
  const legal = role === "source" ? direction === "out" || direction === "inout" : direction === "in" || direction === "inout";
  if (legal) return undefined;
  return {
    code: "port-direction",
    message:
      role === "source"
        ? `Port ${end.target} has direction "${direction}"; a link source requires out or inout`
        : `Port ${end.target} has direction "${direction}"; a link target requires in or inout`,
    refs: [end.target],
  };
}

/**
 * Legal ends for one role: every drawn entity and port occurrence of the
 * active view, with direction-aware and already-selected reasons.
 */
export function r7LegalEnds(input: {
  readonly context: EditorPackContext;
  readonly role: string;
  readonly relationType?: string;
  readonly selectedEnds: readonly EditorRelationEnd[];
}): readonly EditorLegalEnd[] {
  const { context, role, relationType, selectedEnds } = input;
  const view = context.views[context.activeViewId];
  if (view === undefined) return [];
  const chosen = new Set(selectedEnds.map((end) => end.occurrence));
  const out: EditorLegalEnd[] = [];
  const linkRole = role === "source" || role === "target" ? role : undefined;
  for (const occurrence of Object.values(view.entityOccurrences)) {
    const reasons: EditorReason[] = [];
    if (chosen.has(occurrence.id)) {
      reasons.push({
        code: "already-selected",
        message: `Occurrence ${occurrence.id} is already bound in this relation`,
        refs: [occurrence.id],
      });
    }
    out.push({
      role,
      target: occurrence.entity,
      occurrence: occurrence.id,
      legal: reasons.length === 0,
      reasons,
    });
  }
  // Port ends only make sense for a link; association members are entities.
  if (relationType === "link" || relationType === undefined) {
    for (const occurrence of Object.values(view.portOccurrences)) {
      const reasons: EditorReason[] = [];
      if (chosen.has(occurrence.id)) {
        reasons.push({
          code: "already-selected",
          message: `Occurrence ${occurrence.id} is already bound in this relation`,
          refs: [occurrence.id],
        });
      }
      const port = context.document.ports[occurrence.port];
      const direction = port?.direction;
      if (linkRole !== undefined && direction !== undefined) {
        const legal =
          linkRole === "source"
            ? direction === "out" || direction === "inout"
            : direction === "in" || direction === "inout";
        if (!legal) {
          reasons.push({
            code: "port-direction",
            message:
              linkRole === "source"
                ? `Port ${occurrence.port} has direction "${direction}"; a link source requires out or inout`
                : `Port ${occurrence.port} has direction "${direction}"; a link target requires in or inout`,
            refs: [occurrence.port],
          });
        }
      }
      out.push({
        role,
        target: occurrence.port,
        occurrence: occurrence.id,
        ...(direction === undefined ? {} : { direction }),
        legal: reasons.length === 0,
        reasons,
      });
    }
  }
  return out;
}

/**
 * Relation kind options for the selected ends: a directed `link` (one
 * source, one target, direction-checked) and an undirected `association`
 * (2..8 member ends). `contains` never appears: it is a parent/child tree
 * managed by the hierarchy, not by the line tool.
 */
export function r7RelationKinds(input: {
  readonly context: EditorPackContext;
  readonly ends: readonly EditorRelationEnd[];
}): readonly EditorRelationKindOption[] {
  const { context, ends } = input;
  const out: EditorRelationKindOption[] = [];

  // --- link ---
  {
    const reasons: EditorReason[] = [];
    const sources = endsByRole(ends, "source");
    const targets = endsByRole(ends, "target");
    const members = endsByRole(ends, "member");
    const sourceEnd = sources[0];
    const targetEnd = targets[0];
    const binary = ends.length === 2 && sourceEnd !== undefined && targetEnd !== undefined;
    if (!binary) {
      reasons.push({
        code: "role-mismatch",
        message: "Link requires exactly one source and one target end",
      });
    }
    if (members.length > 0) {
      reasons.push({
        code: "role-mismatch",
        message: "A member end cannot take part in a link",
      });
    }
    // Distinct occurrences: the same drawing cannot be both ends.
    const distinct = new Set(ends.map((end) => end.occurrence)).size === ends.length;
    if (!distinct) {
      reasons.push({
        code: "duplicate-end",
        message: "Each occurrence may appear only once in a link",
      });
    }
    if (binary) {
      // Targets must be entities or ports (never relations).
      for (const end of [sourceEnd, targetEnd]) {
        if (end !== undefined && !isEntityTarget(end.target) && !isPortTarget(end.target)) {
          reasons.push({
            code: "unsupported-target",
            message: `Link ends must be entities or ports, not ${end.target}`,
            refs: [end.target],
          });
        }
      }
      const sourceDirection = sourceEnd === undefined ? undefined : directionReason(context, sourceEnd, "source");
      if (sourceDirection !== undefined) reasons.push(sourceDirection);
      const targetDirection = targetEnd === undefined ? undefined : directionReason(context, targetEnd, "target");
      if (targetDirection !== undefined) reasons.push(targetDirection);
    }
    // Exact duplicate: same kind, same ordered role targets.
    let existingRelationId: RelationRef | undefined;
    if (binary && sourceEnd !== undefined && targetEnd !== undefined && reasons.length === 0) {
      for (const relation of Object.values(context.document.relations)) {
        if (relation.profile !== GENERIC2_PROFILE_ID || relation.type !== "link") continue;
        const relSource = relation.endpoints.find((endpoint) => endpoint.role === "source")?.target;
        const relTarget = relation.endpoints.find((endpoint) => endpoint.role === "target")?.target;
        if (relSource === sourceEnd.target && relTarget === targetEnd.target) {
          reasons.push({
            code: "duplicate-relation",
            message: "An identical link already exists between these targets",
            refs: [relation.id],
          });
          existingRelationId = relation.id;
          break;
        }
      }
    }
    // Business cycles through link are legal: no acyclicity check here.
    out.push({
      relationType: "link",
      label: "Link",
      direction: "directed",
      roles: LINK_ROLES,
      legal: reasons.length === 0,
      reasons,
      ...(existingRelationId === undefined ? {} : { existingRelationId }),
    });
  }

  // --- association ---
  {
    const reasons: EditorReason[] = [];
    const members = endsByRole(ends, "member");
    const nonMembers = ends.filter((end) => end.role !== "member");
    const allMembers = ends.length > 0 && nonMembers.length === 0;
    if (!allMembers) {
      reasons.push({
        code: "role-mismatch",
        message: "Association accepts only repeated member roles",
      });
    }
    const distinct = new Set(ends.map((end) => end.occurrence)).size === ends.length;
    if (!distinct) {
      reasons.push({
        code: "duplicate-member",
        message: "Each member occurrence may appear only once",
      });
    }
    if (members.length < 2 || members.length > 8) {
      reasons.push({
        code: "arity-out-of-range",
        message: "Association requires 2 to 8 member ends",
      });
    }
    // Members must be entities.
    for (const end of members) {
      if (!isEntityTarget(end.target)) {
        reasons.push({
          code: "unsupported-target",
          message: `Association members must be entities, not ${end.target}`,
          refs: [end.target],
        });
      }
    }
    out.push({
      relationType: "association",
      label: "Association",
      direction: "undirected",
      roles: ASSOCIATION_ROLES,
      legal: reasons.length === 0,
      reasons,
    });
  }

  return out;
}
