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

/** Normal architecture readers use r7 even on a full card. Leave pure
 * numbered flows and family-specific notation with their own painters. */
export function architectureLinks(
  document: R7DocumentLike, view?: ViewDocument,
  hints?: LayoutHints, presentation?: R7PresentationLike, legacyConnectors = false,
): boolean {
  // Authored full-size compositions retain their original layout contract.
  // Explicit connector styles or compact anatomy opt them into R7 as before.
  if ((legacyConnectors || hints?.composition) && !isR7ConnectorPresentation(presentation, view, document)) return false;
  if (document.profileRefs.length !== 1 || !["generic@1", "generic@2"].includes(document.profileRefs[0]!)) return false;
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

/**
 * DS-1 compact phone derivation: the Portrait 9:16 mode lays a card scene out
 * on the same path as the owner reference (`tools/r7-contract/scenes.mjs`
 * `render('compact', 390)`) — compact (v2) card anatomy on every entity and no
 * authored composition, so the architecture reader (corridor router, labelled
 * orthogonal arrows, phone reading floor) engages and the row-pack stacks
 * zones vertically with two-up cards inside each zone.
 *
 * The composition is an authored wide-layout contract; the portrait mode is a
 * different layout objective (a 9:16 phone column), so it re-derives the
 * layout without the wide composition while keeping declaration order
 * (`rootOrder`, `ordering`) and the other non-composition hints.
 *
 * Returns the input unchanged when the scene is not a generic card scene
 * (flow, sequence, ERD, ArchiMate size their own layout) or when the
 * presentation already carries compact anatomy everywhere.
 */
export function compactPortraitPresentation<
  P extends R7PresentationLike | undefined,
>(presentation: P, document: R7DocumentLike): P {
  if (presentation == null) return presentation;
  const refs = document.profileRefs;
  if (refs.length !== 1 || !["generic@1", "generic@2"].includes(refs[0]!)) return presentation;
  const entities = presentation.entities ?? {};
  const entries = Object.entries(entities);
  if (entries.length === 0) return presentation;
  // Already compact everywhere: nothing to derive.
  if (entries.every(([, entry]) => (entry as { readonly anatomy?: DiagramAnatomyVersion } | undefined)?.anatomy === "v2")) {
    return presentation;
  }
  const compactEntities: Record<string, unknown> = {};
  for (const [id, entry] of entries) {
    compactEntities[id] = { ...(entry as unknown as Record<string, unknown>), anatomy: "v2" };
  }
  return { ...presentation, entities: compactEntities } as P;
}

/**
 * DS-1 compact phone hints: drop the authored `composition` (a wide-layout
 * contract) so the narrow row-pack stacks zones instead of clamping them to
 * the composition grid, while keeping declaration order and gap hints.
 * Returns the input unchanged when there is no composition to drop.
 */
export function compactPortraitHints<H extends LayoutHints | undefined>(hints: H): H {
  if (hints == null || hints.composition === undefined) return hints;
  const { composition: _composition, ...rest } = hints;
  return rest as H;
}
