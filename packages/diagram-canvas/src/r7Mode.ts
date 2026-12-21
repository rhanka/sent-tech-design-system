import {
  isPresentationContractV2Pin,
  type DiagramAnatomyVersion,
  type DiagramPresentation,
  type RelationPresentation,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";
import type { LayoutHints } from "./layout/hints.js";
import { entityVerdict, relationVerdict } from "./visibility.js";

export type R7PresentationLike = Pick<DiagramPresentation, "contractPin" | "entities"> & {
  readonly relations?: Readonly<Record<string, RelationPresentation>>;
};

export type R7DocumentLike = Pick<SemanticDocument, "profileRefs" | "relations">
  & Partial<Pick<SemanticDocument, "typeDefinitions" | "entities">>;

export function diagramAnatomyOf(
  presentation: R7PresentationLike,
  view: ViewDocument | undefined,
  occurrence: string,
): DiagramAnatomyVersion {
  const entry = presentation.entities?.[occurrence] as { readonly anatomy?: DiagramAnatomyVersion } | undefined;
  return entry?.anatomy
    ?? view?.presentation?.entityAnatomy?.[occurrence]
    ?? view?.presentation?.anatomy
    ?? "v1";
}

function visibleRelations(view?: ViewDocument, document?: R7DocumentLike) {
  const hasFilters = (view?.filters?.length ?? 0) > 0;
  return view == null ? [] : Object.values(view.relationOccurrences ?? {}).filter((occ) => {
    if (occ == null) return false;
    if (!hasFilters) return true;
    const relation = document?.relations?.[occ.relation];
    if (relation !== undefined && !relationVerdict(view, relation, document).visible) return false;
    if (document?.entities != null && view.entityOccurrences != null) {
      for (const endpoint of occ.endpoints ?? []) {
        const ownerOccId = view.portOccurrences?.[endpoint.occurrence]?.ownerOccurrence ?? endpoint.occurrence;
        const entityId = view.entityOccurrences[ownerOccId]?.entity;
        const entity = entityId === undefined ? undefined : document.entities[entityId];
        if (entity !== undefined && !entityVerdict(view, entity).visible) return false;
      }
    }
    return true;
  });
}

export interface R7TextLike {
  readonly kicker?: string;
  readonly title?: string;
  readonly body?: string;
  readonly subtitle?: string;
}

/** Return the trimmed R7 text fields missing on a card or container. */
export function missingR7EntityFields(
  form: string | undefined,
  text: R7TextLike | undefined,
  titleOnly = false,
  archimate = false,
): readonly string[] {
  if (form !== "card" && form !== "container") return [];
  const required = titleOnly ? (["title"] as const)
    : archimate ? (["kicker", "title"] as const)
    : (["kicker", "title", form === "container" ? "subtitle" : "body"] as const);
  return required.filter((field) => !text?.[field]?.trim());
}

/** True when a presentation has at least one container and complete trimmed R7 text. */
export function hasCompleteR7Entities(
  entities: Readonly<Record<string, { readonly form?: string; readonly text?: R7TextLike }>> | undefined,
): boolean {
  const entries = Object.values(entities ?? {}).filter(e => e.form === "card" || e.form === "container");
  return entries.some(e => e.form === "container")
    && entries.every(e => !missingR7EntityFields(e.form, e.text).length);
}

/** Normal architecture readers use r7 even on a full card. Leave pure
 * numbered flows and family-specific notation with their own painters. */
export function architectureLinks(
  document: R7DocumentLike, view?: ViewDocument,
  hints?: LayoutHints, presentation?: R7PresentationLike, legacyConnectors = false,
): boolean {
  if (document.profileRefs.length !== 1 || !["generic@1", "generic@2"].includes(document.profileRefs[0]!)) return false;
  // Legacy callers retain their original contract. Authored compositions opt into
  // R7 only on generic@2 with at least one container and complete trimmed R7 text
  // (the same check prepareDossierDiagram enforces), unless an explicit R7
  // connector presentation already opted them in.
  if (!isR7ConnectorPresentation(presentation, view, document)) {
    if (legacyConnectors) return false;
    if (hints?.composition && (document.profileRefs[0] !== "generic@2"
      || !hasCompleteR7Entities((presentation ?? view?.presentation?.diagram)?.entities))) return false;
  }
  const relations = view === undefined ? Object.values(document.relations)
    : visibleRelations(view, document).map(entry => document.relations[entry.relation]);
  return relations.some(relation => relation?.type === "link");
}

/**
 * Compact anatomy or an authored connector style opts into DE-2. The
 * presentation pin alone leaves full-size scenes unchanged (REQ-R7-28).
 * ERD and views containing only numbered flows keep their own routing.
 */
export function isR7ConnectorPresentation(
  presentation: R7PresentationLike | undefined,
  view?: ViewDocument,
  document?: R7DocumentLike,
): boolean {
  if (document?.profileRefs?.length === 1 && document.profileRefs[0] === "erd@1") return false;
  if (document?.profileRefs?.length === 1 && (document.profileRefs[0] === "process@1" || document.profileRefs[0] === "dataflow@1")) {
    return true;
  }
  const occurrences = visibleRelations(view, document);
  if (document != null) {
    const relations = view == null
      ? Object.values(document.relations ?? {})
      : occurrences.map((occ) => document.relations?.[occ.relation]);
    const types = relations.flatMap((relation) => relation == null ? [] : [relation.type]);
    if (types.includes("flow-step") && types.every((type) => type === "flow-step" || type === "contains")) return false;
  }

  const effectivePresentation = presentation ?? view?.presentation?.diagram;
  if (effectivePresentation != null) {
    const entities = view?.entityOccurrences ?? effectivePresentation.entities;
    if (Object.keys(entities ?? {}).some((id) => diagramAnatomyOf(effectivePresentation, view, id) === "v2")) return true;
  }
  if (view?.presentation?.anatomy === "v2" && effectivePresentation == null) return true;

  const styles = presentation?.relations;
  if (view == null && Object.keys(styles ?? {}).length > 0) return true;
  const authoredPin = view?.presentation?.diagram?.contractPin;
  const suppliedPin = presentation?.contractPin;
  const unpinnedDashes = authoredPin === undefined && (suppliedPin === undefined || isPresentationContractV2Pin(suppliedPin));
  return occurrences.some((occ) =>
    styles?.[occ.id] != null ||
    styles?.[occ.relation] != null ||
    occ.strokeStyle === "dotted" ||
    (occ.strokeStyle === "dashed" && unpinnedDashes) ||
    occ.arrowhead !== undefined ||
    occ.emphasis !== undefined
  );
}
