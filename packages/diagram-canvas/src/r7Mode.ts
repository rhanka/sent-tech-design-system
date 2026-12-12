import {
  isPresentationContractV2Pin,
  type DiagramAnatomyVersion,
  type DiagramPresentation,
  type RelationOccurrence,
  type RelationPresentation,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";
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

/** A `generic@1`/`generic@2` document takes the r7 route even with full cards
 * (lot R2 of the 02/12 dossier): the blanket rule, see
 * `isR7ConnectorPresentation`. */
function isBlanketArchitectureRoute(document?: R7DocumentLike): boolean {
  return document?.profileRefs?.length === 1
    && (document.profileRefs[0] === "generic@1" || document.profileRefs[0] === "generic@2");
}

/** The relation occurrences the view shows. A filtered occurrence no longer
 * speaks for its scene: its authored style is moot. */
function visibleRelationOccurrences(view?: ViewDocument, document?: R7DocumentLike): readonly RelationOccurrence[] {
  const hasFilters = (view?.filters?.length ?? 0) > 0;
  if (view == null) return [];
  return Object.values(view.relationOccurrences ?? {}).filter((occ) => {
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

/**
 * The r7 route is the route of every architecture scene (`generic@1`,
 * `generic@2`), of process and dataflow scenes, and of any scene with compact
 * anatomy or an authored connector style. ERD and views containing only
 * numbered flows keep their own routing.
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
  const occurrences = visibleRelationOccurrences(view, document);
  if (document != null) {
    const relations = view == null
      ? Object.values(document.relations ?? {})
      : occurrences.map((occ) => document.relations?.[occ.relation]);
    const types = relations.flatMap((relation) => relation == null ? [] : [relation.type]);
    if (types.includes("flow-step") && types.every((type) => type === "flow-step" || type === "contains")) return false;
  }
  // Lot R2 of the 02/12 dossier: the r7 route is the route of every architecture scene, full cards included.
  if (isBlanketArchitectureRoute(document)) return true;
  return asksForR7(presentation, view, occurrences);
}

/**
 * The r7 label box contract — the link pill and the 7 px readability floor —
 * is the contract of the scenes that asked for r7: compact anatomy or an
 * authored connector style (lot R2, lot of 09/12). The blanket architecture
 * route above is a *route* rule: a full-card scene takes the r7 route and keeps
 * its own label boxes (measured text at the DC-2a reference, no pill), exactly
 * as it did before lot R2 (b63108a14 states the same split for the card texts).
 *
 * Widening the label boxes of every `generic@1`/`generic@2` scene cost the
 * previous fit behaviour: on `three cards` at 340 px the pill floor and padding
 * pushed the painted bounds past the frame (zoom 0.30 + `overflow-x: auto`
 * where the scene used to fit at 0.332), and the h-cond probe scenes lost their
 * recorded label boxes.
 */
export function isR7LabelContract(
  presentation: R7PresentationLike | undefined,
  view: ViewDocument | undefined,
  document: R7DocumentLike | undefined,
): boolean {
  if (!isR7ConnectorPresentation(presentation, view, document)) return false;
  if (!isBlanketArchitectureRoute(document)) return true;
  return asksForR7(presentation, view, visibleRelationOccurrences(view, document));
}

/** The part of the r7 route a scene asks for itself: compact anatomy or an
 * authored connector style. */
function asksForR7(
  presentation: R7PresentationLike | undefined,
  view: ViewDocument | undefined,
  occurrences: readonly RelationOccurrence[],
): boolean {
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
