import { relationSchema } from "./relation-types.js";
/**
 * Fold binding, folded-edge projection and authored summary labels (M3 §4).
 *
 * `projectView` is the only folded projection: a pure function from a
 * retained source view to a projected `ViewDocument`, recomputed from the
 * retained source on every transition and never patched from a previous
 * projection (§4.4.3). Views without the §4.1/§4.4.2/§4.5.1 fields behave
 * exactly as before; `validateView` owns every refusal.
 */

import type { Diagnostic } from "./diagnostics.js";
import type { StrokeStyle } from "./connector-registry.js";
import type { Relation, SemanticDocument } from "./document.js";
import { relationTypeOf } from "./profile.js";
import type { ProfileRegistry } from "./profile.js";
import { canonicalise } from "./canonical.js";
import type {
  RelationOccurrence,
  RelationOccurrenceEndpoint,
  SummaryDefinition,
  ViewDocument,
  VisualGroup,
} from "./view.js";
import type { EntityRef, OccurrenceRef, PortRef, RelationRef } from "./refs.js";

/** The parent entity occurrence containing an occurrence in this view, if any. */
export function parentOccurrenceOf(view: ViewDocument, id: OccurrenceRef): OccurrenceRef | undefined {
  const entity = view.entityOccurrences[id];
  if (entity === undefined || entity.group === undefined) return undefined;
  const group = view.groups[entity.group];
  const parent = group?.occurrence;
  if (parent === undefined || view.entityOccurrences[parent] === undefined) return undefined;
  return parent;
}

/** The ancestor-occurrence chain from an entity occurrence up to its root. */
function ancestorChain(view: ViewDocument, id: OccurrenceRef): OccurrenceRef[] {
  const chain: OccurrenceRef[] = [];
  const seen = new Set<string>();
  let current: OccurrenceRef | undefined = id;
  while (current !== undefined && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = parentOccurrenceOf(view, current);
  }
  return chain;
}

/** Entity/port occurrences hidden by fold under a collapsed set. */
export function hiddenByFold(view: ViewDocument, collapsed: ReadonlySet<string>, id: OccurrenceRef): boolean {
  const port = view.portOccurrences[id];
  if (port !== undefined) {
    return hiddenByFold(view, collapsed, port.ownerOccurrence);
  }
  if (view.entityOccurrences[id] === undefined) return false;
  const chain = ancestorChain(view, id);
  return chain.slice(1).some((ancestor) => collapsed.has(ancestor));
}

/** The visible representative of an entity occurrence under a collapsed set. */
export function representativeOf(view: ViewDocument, collapsed: ReadonlySet<string>, id: OccurrenceRef): OccurrenceRef {
  const chain = ancestorChain(view, id);
  const folded = chain.filter((ancestor) => collapsed.has(ancestor));
  return folded.length === 0 ? id : (folded[folded.length - 1] as OccurrenceRef);
}

/**
 * The representative of a port occurrence: the representative of its owner,
 * drawn through the representative's counterpart port occurrence when exactly
 * one exists, otherwise through the representative entity occurrence (§4.4.6).
 */
export function portRepresentativeOf(
  view: ViewDocument,
  document: SemanticDocument,
  collapsed: ReadonlySet<string>,
  id: OccurrenceRef,
): OccurrenceRef {
  const port = view.portOccurrences[id];
  if (port === undefined) return id;
  const ownerRep = representativeOf(view, collapsed, port.ownerOccurrence);
  if (port.ownerOccurrence === ownerRep && collapsed.has(ownerRep) && document.ports[port.port]?.profile === "erd@1") return ownerRep;
  const ownerEntity = view.entityOccurrences[ownerRep]?.entity;
  const original = document.ports[port.port];
  const candidates = Object.values(view.portOccurrences).filter((candidate) => {
    if (candidate.ownerOccurrence !== ownerRep) return false;
    const semantic = document.ports[candidate.port];
    if (semantic === undefined || original === undefined) return false;
    if (semantic.owner !== ownerEntity) return false;
    return semantic.direction === original.direction;
  });
  return candidates.length === 1 ? (candidates[0] as { id: OccurrenceRef }).id : ownerRep;
}

/** The target an occurrence draws in the semantic document, if any. */
export function drawnTargetOf(
  view: ViewDocument,
  occurrenceId: OccurrenceRef,
): EntityRef | PortRef | RelationRef | undefined {
  const entity = view.entityOccurrences[occurrenceId];
  if (entity !== undefined) return entity.entity;
  const port = view.portOccurrences[occurrenceId];
  if (port !== undefined) return port.port;
  const relation = view.relationOccurrences[occurrenceId];
  if (relation !== undefined) return relation.relation;
  return undefined;
}

/** The semantic relation's endpoint target for a role matching a drawn target. */
function semanticTargetFor(
  document: SemanticDocument,
  relationId: RelationRef,
  role: string,
  drawn: EntityRef | PortRef | RelationRef,
): EntityRef | PortRef | RelationRef | undefined {
  const relation = document.relations[relationId] as Relation | undefined;
  if (relation === undefined) return undefined;
  return relation.endpoints.find((endpoint) => endpoint.role === role && endpoint.target === drawn)?.target;
}

/**
 * Internal relation occurrences mapped to their collapsed container (§4.4.1).
 * Finite worklist over the retained occurrence records; classification is
 * independent of record order and ends after at most as many rounds as there
 * are retained relation occurrences.
 */
export function classifyInternalRelations(
  view: ViewDocument,
  document: SemanticDocument,
  collapsed: ReadonlySet<string>,
): ReadonlyMap<OccurrenceRef, OccurrenceRef> {
  const internal = new Map<OccurrenceRef, OccurrenceRef>();
  let progressed = true;
  while (progressed) {
    progressed = false;
    const snapshot = new Map(internal);
    const repOf = (id: OccurrenceRef): OccurrenceRef => {
      if (view.relationOccurrences[id] !== undefined) return snapshot.get(id) ?? id;
      if (view.portOccurrences[id] !== undefined) return portRepresentativeOf(view, document, collapsed, id);
      return representativeOf(view, collapsed, id);
    };
    const dependent = (id: OccurrenceRef): boolean => {
      if (view.relationOccurrences[id] !== undefined) return snapshot.has(id);
      return hiddenByFold(view, collapsed, id);
    };
    for (const key of Object.keys(view.relationOccurrences).sort()) {
      const id = key as OccurrenceRef;
      if (snapshot.has(id)) continue;
      const occurrence = view.relationOccurrences[key] as RelationOccurrence;
      const representatives = new Set(occurrence.endpoints.map((endpoint) => repOf(endpoint.occurrence)));
      if (representatives.size !== 1) continue;
      const sole = [...representatives][0] as OccurrenceRef;
      if (!collapsed.has(sole) || view.entityOccurrences[sole] === undefined) continue;
      if (!occurrence.endpoints.some((endpoint) => dependent(endpoint.occurrence))) continue;
      internal.set(id, sole);
      progressed = true;
    }
  }
  return internal;
}

/** The collapsed set a view stores: occurrences its fold groups collapse. */
export function collapsedOf(view: ViewDocument): ReadonlySet<string> {
  return new Set(
    Object.values(view.groups)
      .filter((group) => group.collapsed === true && group.occurrence !== undefined)
      .map((group) => group.occurrence as string),
  );
}

/**
 * The §4.1.1 group id for an occurrence: `grp.<len>.<localId>` where
 * `<localId>` is the local id of the occurrence and `<len>` its length.
 */
export function foldGroupId(occurrence: OccurrenceRef): string {
  const raw = occurrence as string;
  const local = raw.includes(":") ? raw.slice(raw.indexOf(":") + 1) : raw;
  return `grp.${local.length}.${local}`;
}

/** Stamp fold groups for exactly a collapsed set; revision is never changed. */
function stampGroups(
  view: ViewDocument,
  collapsed: ReadonlySet<string>,
): Readonly<Record<string, VisualGroup>> {
  const groups: Record<string, VisualGroup> = {};
  for (const [key, group] of Object.entries(view.groups)) {
    if (group.occurrence === undefined) {
      groups[key] = group;
      continue;
    }
    if (collapsed.has(group.occurrence)) {
      groups[key] = { ...group, collapsed: true };
      continue;
    }
    if (group.collapsed === undefined) {
      const { collapsed: _absent, ...rest } = group;
      void _absent;
      groups[key] = rest;
      continue;
    }
    groups[key] = { ...group, collapsed: false };
  }
  for (const id of collapsed) {
    const bound = Object.keys(groups).find((key) => groups[key]?.occurrence === id);
    if (bound !== undefined) continue;
    const generated = foldGroupId(id as OccurrenceRef);
    if (groups[generated] !== undefined) continue;
    groups[generated] = { id: generated, occurrence: id as OccurrenceRef, collapsed: true };
  }
  return groups;
}

/**
 * The only folded projection (§4.4.3). Pure: recomputed from the retained
 * source on every transition, never patched from a previous projection.
 * Relation records of hidden/internal occurrences stay retained with source
 * geometry; connector overrides are preserved byte-for-byte;
 * `summaryLabels` definitions carry through unchanged; `revision` is retained.
 */
/**
 * The per-relation step of the folded projection (§4.4.3, step 2): every
 * retained relation occurrence is either internal (kept unchanged) or has
 * each hidden endpoint retargeted to its visible representative with
 * provenance. Shared by `projectView` and by the post-removal repair of §5.7.
 */
export function projectRelationOccurrences(
  sourceView: ViewDocument,
  document: SemanticDocument,
  collapsed: ReadonlySet<string>,
): Record<string, RelationOccurrence> {
  const internal = classifyInternalRelations(sourceView, document, collapsed);
  const relationOccurrences: Record<string, RelationOccurrence> = {};
  for (const key of Object.keys(sourceView.relationOccurrences).sort()) {
    const occurrence = sourceView.relationOccurrences[key] as RelationOccurrence;
    if (internal.has(occurrence.id)) {
      relationOccurrences[key] = {
        id: occurrence.id,
        relation: occurrence.relation,
        endpoints: occurrence.endpoints.map((endpoint) =>
          endpoint.chainProvenance !== undefined
            ? endpoint
            : { role: endpoint.role, occurrence: endpoint.occurrence },
        ),
        ...(occurrence.waypoints === undefined
          ? {}
          : { waypoints: occurrence.waypoints.map((point) => ({ ...point })) }),
        ...(occurrence.strokeWeight === undefined ? {} : { strokeWeight: occurrence.strokeWeight }),
        ...(occurrence.strokeStyle === undefined ? {} : { strokeStyle: occurrence.strokeStyle }),
        ...(occurrence.arrowhead === undefined ? {} : { arrowhead: occurrence.arrowhead }),
        ...(occurrence.startArrowhead === undefined ? {} : { startArrowhead: occurrence.startArrowhead }),
        ...(occurrence.emphasis === undefined ? {} : { emphasis: occurrence.emphasis }),
      };
      continue;
    }
    const endpoints: RelationOccurrenceEndpoint[] = occurrence.endpoints.map((endpoint) => {
      if (endpoint.chainProvenance !== undefined) return endpoint;
      const original = endpoint.occurrence;
      const isRelation = sourceView.relationOccurrences[original] !== undefined;
      const hidden = isRelation ? internal.has(original) : hiddenByFold(sourceView, collapsed, original);
      if (!hidden) return { role: endpoint.role, occurrence: original };
      const representative: OccurrenceRef = isRelation
        ? (internal.get(original) as OccurrenceRef)
        : sourceView.portOccurrences[original] !== undefined
          ? portRepresentativeOf(sourceView, document, collapsed, original)
          : representativeOf(sourceView, collapsed, original);
      const drawn = drawnTargetOf(sourceView, original);
      const semantic =
        drawn === undefined ? undefined : semanticTargetFor(document, occurrence.relation, endpoint.role, drawn);
      if (semantic === undefined) return { role: endpoint.role, occurrence: original };
      return {
        role: endpoint.role,
        occurrence: representative,
        semanticTarget: semantic,
        sourceOccurrence: original,
      };
    });
    relationOccurrences[key] = {
      id: occurrence.id,
      relation: occurrence.relation,
      endpoints,
      ...(occurrence.waypoints === undefined
        ? {}
        : { waypoints: occurrence.waypoints.map((point) => ({ ...point })) }),
      ...(occurrence.strokeWeight === undefined ? {} : { strokeWeight: occurrence.strokeWeight }),
      ...(occurrence.strokeStyle === undefined ? {} : { strokeStyle: occurrence.strokeStyle }),
      ...(occurrence.arrowhead === undefined ? {} : { arrowhead: occurrence.arrowhead }),
      ...(occurrence.startArrowhead === undefined ? {} : { startArrowhead: occurrence.startArrowhead }),
      ...(occurrence.emphasis === undefined ? {} : { emphasis: occurrence.emphasis }),
    };
  }
  return relationOccurrences;
}

export function projectView(
  document: SemanticDocument,
  sourceView: ViewDocument,
  collapsedOccurrenceIds: readonly OccurrenceRef[],
): ViewDocument {
  for (const key of Object.keys(sourceView.relationOccurrences).sort()) {
    const occurrence = sourceView.relationOccurrences[key] as RelationOccurrence;
    const index = occurrence.endpoints.findIndex(
      (endpoint) => endpoint.semanticTarget !== undefined && endpoint.chainProvenance === undefined,
    );
    if (index !== -1) {
      const endpoint = occurrence.endpoints[index] as RelationOccurrenceEndpoint;
      const refusal: Diagnostic = {
        code: "occurrence-endpoint-mismatch",
        severity: "error",
        path: `relationOccurrences.${occurrence.id}.endpoints[${index}].occurrence`,
        message: `projected endpoint for role ${endpoint.role} fails check projection-source-projected`,
        refs: [occurrence.id, endpoint.occurrence],
        details: { role: endpoint.role, check: "projection-source-projected" },
      };
      throw refusal;
    }
  }
  const collapsed = new Set<string>(collapsedOccurrenceIds);
  return {
    ...sourceView,
    relationOccurrences: projectRelationOccurrences(sourceView, document, collapsed),
    groups: stampGroups(sourceView, collapsed),
    filters: [...sourceView.filters],
    ...(sourceView.summaryLabels === undefined ? {} : { summaryLabels: { ...sourceView.summaryLabels } }),
    revision: sourceView.revision,
  };
}

/**
 * Apply default folds when a view is first built: the retained source
 * projected with exactly the given collapsed set (§4.4.3).
 */
export function applyDefaultFolds(
  document: SemanticDocument,
  sourceView: ViewDocument,
  defaults: readonly OccurrenceRef[],
): ViewDocument {
  return projectView(document, sourceView, defaults);
}

/**
 * Expand every fold group: the retained source projected with an empty
 * collapsed set. The source must carry no folded projection of its own.
 */
export function expandAll(document: SemanticDocument, sourceView: ViewDocument): ViewDocument {
  return projectView(document, sourceView, []);
}

/**
 * Collapse every fold-group occurrence with at least one child occurrence:
 * the retained source projected with exactly that set.
 */
export function collapseAll(document: SemanticDocument, sourceView: ViewDocument): ViewDocument {
  const withChild = new Set<string>();
  for (const id of Object.keys(sourceView.entityOccurrences)) {
    const parent = parentOccurrenceOf(sourceView, id as OccurrenceRef);
    if (parent !== undefined) withChild.add(parent);
  }
  return projectView(
    document,
    sourceView,
    [...withChild].sort().map((id) => id as OccurrenceRef),
  );
}

/**
 * Post-removal repair (§5.7): recompute every surviving relation occurrence
 * from its retained `sourceOccurrence` origin under the current fold groups,
 * including relations that carried no provenance before (previously internal).
 * Shared by both removal paths; the caller replaces the stale records.
 */
export function reprojectRetained(view: ViewDocument, document: SemanticDocument): ViewDocument {
  const stripped: Record<string, RelationOccurrence> = {};
  for (const key of Object.keys(view.relationOccurrences).sort()) {
    const occurrence = view.relationOccurrences[key] as RelationOccurrence;
    stripped[key] = {
      ...occurrence,
      endpoints: occurrence.endpoints.map((endpoint) =>
        endpoint.chainProvenance !== undefined
          ? endpoint
          : endpoint.sourceOccurrence === undefined
            ? { role: endpoint.role, occurrence: endpoint.occurrence }
            : { role: endpoint.role, occurrence: endpoint.sourceOccurrence },
      ),
    };
  }
  const fresh = projectRelationOccurrences({ ...view, relationOccurrences: stripped }, document, collapsedOf(view));
  let relationOccurrences = view.relationOccurrences;
  let changed = false;
  for (const key of Object.keys(view.relationOccurrences).sort()) {
    if (canonicalise(fresh[key]) !== canonicalise(view.relationOccurrences[key])) {
      relationOccurrences = { ...relationOccurrences, [key]: fresh[key] as RelationOccurrence };
      changed = true;
    }
  }
  return changed ? { ...view, relationOccurrences } : view;
}

export interface FoldedSceneExclusion {
  readonly occurrence: OccurrenceRef;
  readonly kind: "group-collapsed" | "endpoint-hidden";
  readonly reason: "fold" | "filter";
  readonly cause?: "fold" | "filter";
}

export interface FoldedScene {
  readonly groupCollapsed: readonly OccurrenceRef[];
  readonly endpointHidden: readonly OccurrenceRef[];
  readonly drawnRelations: readonly OccurrenceRef[];
  readonly exclusions: readonly FoldedSceneExclusion[];
}

export interface FoldFilterState {
  readonly hiddenByFilter?: readonly OccurrenceRef[];
}

/**
 * Scene exclusions of a folded view (§4.4.6/§4.4.7). Hidden occurrences are
 * reported, never silently dropped. A relation already excluded by a filter
 * is still projected by the same rules, so clearing the filter restores the
 * drawing without touching the fold; a filtered member leaves the drawn
 * relations. Fold precedence applies only where both exclusions overlap, with
 * the filter cause retained.
 */
export function foldedScene(
  view: ViewDocument,
  document: SemanticDocument,
  collapsedOccurrenceIds?: readonly OccurrenceRef[],
  filters?: FoldFilterState,
): FoldedScene {
  const collapsed =
    collapsedOccurrenceIds === undefined
      ? new Set<string>(
          Object.values(view.groups)
            .filter((group) => group.collapsed === true && group.occurrence !== undefined)
            .map((group) => group.occurrence as string),
        )
      : new Set<string>(collapsedOccurrenceIds);
  const internal = classifyInternalRelations(view, document, collapsed);
  const filterHidden = new Set<string>(filters?.hiddenByFilter ?? []);
  const originalOf = (endpoint: RelationOccurrenceEndpoint): OccurrenceRef =>
    endpoint.sourceOccurrence ?? endpoint.occurrence;
  const groupCollapsed = Object.keys(view.entityOccurrences)
    .filter((key) => hiddenByFold(view, collapsed, key as OccurrenceRef))
    .sort()
    .map((key) => key as OccurrenceRef);
  const portHidden = Object.keys(view.portOccurrences)
    .filter((key) => hiddenByFold(view, collapsed, key as OccurrenceRef))
    .sort()
    .map((key) => key as OccurrenceRef);
  const endpointHidden = Object.keys(view.relationOccurrences)
    .filter((key) => internal.has(key as OccurrenceRef))
    .sort()
    .map((key) => key as OccurrenceRef);
  const exclusions: FoldedSceneExclusion[] = [];
  for (const id of [...groupCollapsed, ...portHidden]) {
    exclusions.push({
      occurrence: id,
      kind: "group-collapsed",
      reason: "fold",
      ...(filterHidden.has(id) ? { cause: "filter" as const } : {}),
    });
  }
  const drawn: OccurrenceRef[] = [];
  for (const key of Object.keys(view.relationOccurrences).sort()) {
    const occurrence = view.relationOccurrences[key] as RelationOccurrence;
    const id = key as OccurrenceRef;
    const foldExcluded = internal.has(id);
    // Evaluated filter exclusions apply consistently to relation occurrence
    // ids, original endpoints and drawn (representative) endpoints before
    // scene relations and aggregates are built; overlapping causes retained.
    const filterExcluded =
      filterHidden.has(id) ||
      occurrence.endpoints.some(
        (endpoint) => filterHidden.has(originalOf(endpoint)) || filterHidden.has(endpoint.occurrence),
      );
    if (!foldExcluded && !filterExcluded) drawn.push(id);
    if (foldExcluded && filterExcluded) {
      exclusions.push({ occurrence: id, kind: "endpoint-hidden", reason: "fold", cause: "filter" });
    } else if (foldExcluded) {
      exclusions.push({ occurrence: id, kind: "endpoint-hidden", reason: "fold" });
    } else if (filterExcluded) {
      exclusions.push({ occurrence: id, kind: "endpoint-hidden", reason: "filter" });
    }
  }
  const drawnRelations = drawn;
  return { groupCollapsed, endpointHidden, drawnRelations, exclusions };
}

export interface ActiveSummary {
  readonly key: string;
  readonly definitionId: string;
  readonly label: string;
  readonly members: readonly OccurrenceRef[];
  readonly relationIds: readonly RelationRef[];
}

/** Occurrence subtree rooted at an occurrence through the view fold groups. */
function occurrenceScope(view: ViewDocument, root: OccurrenceRef): ReadonlySet<string> {
  const scope = new Set<string>([root]);
  const ownerScope = new Map<string, string>();
  for (const [key, port] of Object.entries(view.portOccurrences)) {
    ownerScope.set(key, port.ownerOccurrence);
  }
  let grown = true;
  while (grown) {
    grown = false;
    for (const key of Object.keys(view.entityOccurrences)) {
      if (scope.has(key)) continue;
      const parent = parentOccurrenceOf(view, key as OccurrenceRef);
      if (parent !== undefined && scope.has(parent)) {
        scope.add(key);
        grown = true;
      }
    }
  }
  for (const [portId, owner] of ownerScope) {
    if (scope.has(owner)) scope.add(portId);
  }
  return scope;
}

interface SummaryCandidate {
  readonly occurrence: OccurrenceRef;
  readonly relation: RelationRef;
  readonly style: StrokeStyle;
}

export interface SummaryResolutionOptions {
  /** Evaluated filter exclusions feeding aggregate resolution (§4.4.6). */
  readonly filters?: FoldFilterState;
  /** Declared profile context for relation directions (§4.5.1). Always supplied. */
  readonly registry: ProfileRegistry;
}

/**
 * The declared direction of a semantic relation from declared roles only:
 * undirected relations normalize their representative pair, directed ones
 * never do. Unknown declarations are directed (strict, no role-name guessing).
 */
function isUndirectedRelation(
  document: SemanticDocument,
  registry: ProfileRegistry,
  relationId: RelationRef,
): boolean {
  const relation = document.relations[relationId];
  if (relation === undefined) return false;
  const profile = registry.get(relation.profile);
  const declared = profile === undefined ? undefined : relationSchema(document, profile, relation);
  if (declared === undefined) return false;
  return declared.direction === "undirected";
}

/** Declared role order for a semantic relation, if its type declares roles. */
function declaredRoleOrder(
  document: SemanticDocument,
  registry: ProfileRegistry,
  relationId: RelationRef,
): readonly string[] | undefined {
  const relation = document.relations[relationId];
  if (relation === undefined) return undefined;
  const profile = registry.get(relation.profile);
  const declared = profile === undefined ? undefined : relationSchema(document, profile, relation);
  if (declared === undefined) return undefined;
  return declared.roles.map((role) => role.role);
}

/** Binary candidate occurrences whose oriented endpoints lie in the two scopes. */
export function summaryCandidates(
  view: ViewDocument,
  document: SemanticDocument,
  registry: ProfileRegistry,
  source: OccurrenceRef,
  target: OccurrenceRef,
  style: StrokeStyle,
): SummaryCandidate[] {
  const sourceScope = occurrenceScope(view, source);
  const targetScope = occurrenceScope(view, target);
  const found: SummaryCandidate[] = [];
  for (const key of Object.keys(view.relationOccurrences).sort()) {
    const occurrence = view.relationOccurrences[key] as RelationOccurrence;
    if (occurrence.endpoints.length !== 2) continue;
    if ((occurrence.strokeStyle ?? "solid") !== style) continue;
    const undirected = isUndirectedRelation(document, registry, occurrence.relation);
    if (undirected) {
      const [first, second] = occurrence.endpoints as [RelationOccurrenceEndpoint, RelationOccurrenceEndpoint];
      const firstOriginal = first.sourceOccurrence ?? first.occurrence;
      const secondOriginal = second.sourceOccurrence ?? second.occurrence;
      const ordered = sourceScope.has(firstOriginal) && targetScope.has(secondOriginal);
      const swapped = sourceScope.has(secondOriginal) && targetScope.has(firstOriginal);
      if (!ordered && !swapped) continue;
      found.push({ occurrence: key as OccurrenceRef, relation: occurrence.relation, style });
      continue;
    }
    const order = declaredRoleOrder(document, registry, occurrence.relation);
    const byRole = new Map(occurrence.endpoints.map((endpoint) => [endpoint.role, endpoint] as const));
    if (order !== undefined && order.length >= 2 && byRole.has(order[0] as string) && byRole.has(order[1] as string)) {
      const firstEndpoint = byRole.get(order[0] as string) as RelationOccurrenceEndpoint;
      const secondEndpoint = byRole.get(order[1] as string) as RelationOccurrenceEndpoint;
      const firstOriginal = firstEndpoint.sourceOccurrence ?? firstEndpoint.occurrence;
      const secondOriginal = secondEndpoint.sourceOccurrence ?? secondEndpoint.occurrence;
      if (!(sourceScope.has(firstOriginal) && targetScope.has(secondOriginal))) continue;
      found.push({ occurrence: key as OccurrenceRef, relation: occurrence.relation, style });
      continue;
    }
    const [first, second] = occurrence.endpoints as [RelationOccurrenceEndpoint, RelationOccurrenceEndpoint];
    const firstOriginal = first.sourceOccurrence ?? first.occurrence;
    const secondOriginal = second.sourceOccurrence ?? second.occurrence;
    if (!(sourceScope.has(firstOriginal) && targetScope.has(secondOriginal))) continue;
    found.push({ occurrence: key as OccurrenceRef, relation: occurrence.relation, style });
  }
  return found;
}

export type SummaryCheck =
  | "summary-constituents-mismatch"
  | "summary-duplicate-key"
  | "summary-occurrence-ambiguous"
  | "summary-active-key-conflict";

export interface SummaryIssue {
  readonly id: string;
  readonly check: SummaryCheck;
  readonly firstId?: string;
  readonly relationId?: RelationRef;
  readonly sourceRepresentative?: OccurrenceRef;
  readonly targetRepresentative?: OccurrenceRef;
  readonly strokeStyle?: string;
}

export interface SummaryAnalysis {
  /** At most one source-validity issue per definition, in UTF-16 id order. */
  readonly sourceIssues: readonly SummaryIssue[];
  /** Active-key conflicts, in UTF-16 id order (one per loser). */
  readonly conflicts: readonly SummaryIssue[];
  /** Winning active summaries by aggregate key. */
  readonly actives: ReadonlyMap<string, ActiveSummary>;
}

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}

function arraysEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Full summary analysis (§4.5.1/§4.5.2): source validity of every definition,
 * then activation after occurrence projection with at most one candidate per
 * active key. A source-valid inactive definition reports nothing. Evaluated
 * filter exclusions remove members from drawn aggregates; a colliding active
 * key selects no label and reports one conflict per loser (B.5).
 */
export function analyzeSummaries(
  view: ViewDocument,
  document: SemanticDocument,
  options: SummaryResolutionOptions,
): SummaryAnalysis {
  const definitions = view.summaryLabels ?? {};
  const registry = options.registry;
  const filterHidden = new Set<string>(options.filters?.hiddenByFilter ?? []);
  const isFilterExcluded = (occurrence: RelationOccurrence): boolean => {
    if (filterHidden.has(occurrence.id)) return true;
    return occurrence.endpoints.some(
      (endpoint) =>
        filterHidden.has(endpoint.sourceOccurrence ?? endpoint.occurrence) || filterHidden.has(endpoint.occurrence),
    );
  };
  const sourceIssues: SummaryIssue[] = [];
  const invalid = new Set<string>();
  const seenTriples = new Map<string, string>();
  const validSelections = new Map<string, OccurrenceRef[]>();
  for (const id of Object.keys(definitions).sort()) {
    const definition = definitions[id] as SummaryDefinition;
    const style = definition.strokeStyle ?? "solid";
    const triple = `${definition.sourceOccurrence}\u0000${definition.targetOccurrence}\u0000${style}`;
    const firstTriple = seenTriples.get(triple);
    if (firstTriple !== undefined) {
      sourceIssues.push({ id, check: "summary-duplicate-key", firstId: firstTriple });
      invalid.add(id);
      continue;
    }
    seenTriples.set(triple, id);
    if (
      view.entityOccurrences[definition.sourceOccurrence] === undefined ||
      view.entityOccurrences[definition.targetOccurrence] === undefined
    ) {
      sourceIssues.push({ id, check: "summary-constituents-mismatch" });
      invalid.add(id);
      continue;
    }
    if (definition.relationIds.length === 0) {
      sourceIssues.push({ id, check: "summary-constituents-mismatch" });
      invalid.add(id);
      continue;
    }
    if (definition.relationOccurrences !== undefined) {
      const listed = [...definition.relationOccurrences];
      if (!arraysEqual([...listed].sort(), listed) || new Set(listed).size !== listed.length) {
        sourceIssues.push({ id, check: "summary-constituents-mismatch" });
        invalid.add(id);
        continue;
      }
      const candidates = summaryCandidates(view, document, registry, definition.sourceOccurrence, definition.targetOccurrence, style);
      const candidateSet = new Set(candidates.map((candidate) => candidate.occurrence));
      if (!listed.every((member) => candidateSet.has(member))) {
        sourceIssues.push({ id, check: "summary-constituents-mismatch" });
        invalid.add(id);
        continue;
      }
      const listedRelations = sortedUnique(
        listed.map((member) => (view.relationOccurrences[member] as RelationOccurrence).relation),
      );
      const complete = listedRelations.every((relation) =>
        candidates
          .filter((candidate) => candidate.relation === relation)
          .every((candidate) => listed.includes(candidate.occurrence)),
      );
      if (!complete || !arraysEqual(definition.relationIds as readonly string[], listedRelations)) {
        sourceIssues.push({ id, check: "summary-constituents-mismatch" });
        invalid.add(id);
        continue;
      }
      validSelections.set(id, [...listed].sort() as OccurrenceRef[]);
      continue;
    }
    const candidates = summaryCandidates(view, document, registry, definition.sourceOccurrence, definition.targetOccurrence, style);
    const byRelation = new Map<string, OccurrenceRef[]>();
    for (const candidate of candidates) {
      const list = byRelation.get(candidate.relation) ?? [];
      list.push(candidate.occurrence);
      byRelation.set(candidate.relation, list);
    }
    const ambiguous = [...byRelation.entries()].filter(([, list]) => list.length > 1).map(([relation]) => relation).sort()[0];
    if (ambiguous !== undefined) {
      sourceIssues.push({ id, check: "summary-occurrence-ambiguous", relationId: ambiguous as RelationRef });
      invalid.add(id);
      continue;
    }
    const selectedRelations = sortedUnique(candidates.map((candidate) => candidate.relation));
    if (!arraysEqual(definition.relationIds as readonly string[], selectedRelations)) {
      sourceIssues.push({ id, check: "summary-constituents-mismatch" });
      invalid.add(id);
      continue;
    }
    validSelections.set(
      id,
      candidates.map((candidate) => candidate.occurrence).sort() as OccurrenceRef[],
    );
  }
  const collapsed = collapsedOf(view);
  const internal = classifyInternalRelations(view, document, collapsed);
  interface Aggregate {
    members: OccurrenceRef[];
    relationIds: string[];
    projected: boolean;
  }
  const aggregates = new Map<string, Aggregate>();
  for (const key of Object.keys(view.relationOccurrences).sort()) {
    const occurrence = view.relationOccurrences[key] as RelationOccurrence;
    if (internal.has(key as OccurrenceRef)) continue;
    if (isFilterExcluded(occurrence)) continue;
    if (occurrence.endpoints.length !== 2) continue;
    const undirected = isUndirectedRelation(document, registry, occurrence.relation);
    let pair: [string, string];
    if (undirected) {
      const [first, second] = occurrence.endpoints as [RelationOccurrenceEndpoint, RelationOccurrenceEndpoint];
      const ordered: [string, string] = [first.occurrence, second.occurrence];
      pair = ordered[0] <= ordered[1] ? ordered : [ordered[1], ordered[0]];
    } else {
      const order = declaredRoleOrder(document, registry, occurrence.relation);
      const byRole = new Map(occurrence.endpoints.map((endpoint) => [endpoint.role, endpoint.occurrence] as const));
      if (order !== undefined && order.length >= 2 && byRole.has(order[0] as string) && byRole.has(order[1] as string)) {
        pair = [byRole.get(order[0] as string) as string, byRole.get(order[1] as string) as string];
      } else {
        const [first, second] = occurrence.endpoints as [RelationOccurrenceEndpoint, RelationOccurrenceEndpoint];
        const orderRoles = declaredRoleOrder(document, registry, occurrence.relation) ?? [];
        const indexOf = (role: string): number => {
          const index = orderRoles.indexOf(role);
          return index === -1 ? Number.MAX_SAFE_INTEGER : index;
        };
        const sorted = [first, second].sort((left, right) => {
          const orderDiff = indexOf(left.role) - indexOf(right.role);
          if (orderDiff !== 0) return orderDiff;
          return left.occurrence < right.occurrence ? -1 : left.occurrence > right.occurrence ? 1 : 0;
        });
        pair = [sorted[0]?.occurrence as string, sorted[1]?.occurrence as string];
      }
    }
    const style = occurrence.strokeStyle ?? "solid";
    const aggregateKey = `(${pair[0]},${pair[1]},${style})`;
    const aggregate = aggregates.get(aggregateKey) ?? { members: [], relationIds: [], projected: false };
    aggregate.members.push(key as OccurrenceRef);
    if (!aggregate.relationIds.includes(occurrence.relation)) aggregate.relationIds.push(occurrence.relation);
    if (occurrence.endpoints.some((endpoint) => endpoint.semanticTarget !== undefined)) aggregate.projected = true;
    aggregates.set(aggregateKey, aggregate);
  }
  for (const aggregate of aggregates.values()) {
    aggregate.members.sort();
    aggregate.relationIds.sort();
  }
  const active = new Map<string, ActiveSummary>();
  const winners = new Map<string, { id: string; definition: SummaryDefinition }[]>();
  for (const id of Object.keys(definitions).sort()) {
    if (invalid.has(id)) continue;
    const definition = definitions[id] as SummaryDefinition;
    const style = definition.strokeStyle ?? "solid";
    const sourceRep = representativeOfEndpoint(view, document, collapsed, internal, definition.sourceOccurrence);
    const targetRep = representativeOfEndpoint(view, document, collapsed, internal, definition.targetOccurrence);
    // The definition pair normalizes exactly like the aggregate pair when the
    // definition spans only undirected declarations (§4.5.1/§4.5.2).
    const undirected = definition.relationIds.every(
      (relation) => isUndirectedRelation(document, registry, relation) === true,
    );
    const pair: [string, string] =
      undirected && sourceRep > targetRep ? [targetRep, sourceRep] : [sourceRep, targetRep];
    const key = `(${pair[0]},${pair[1]},${style})`;
    const aggregate = aggregates.get(key);
    if (aggregate === undefined || !aggregate.projected) continue;
    const selected = validSelections.get(id) as OccurrenceRef[];
    if (selected.length !== aggregate.members.length) continue;
    if (!selected.every((member, index) => member === aggregate.members[index])) continue;
    const definitionRelations = [...definition.relationIds].sort();
    if (aggregate.relationIds.length !== definitionRelations.length) continue;
    if (!aggregate.relationIds.every((relation, index) => relation === definitionRelations[index])) continue;
    const list = winners.get(key) ?? [];
    list.push({ id, definition });
    winners.set(key, list);
  }
  const conflicts: SummaryIssue[] = [];
  for (const [key, list] of [...winners.entries()].sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  )) {
    const ordered = [...list].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
    const winner = ordered[0] as { id: string; definition: SummaryDefinition };
    // A conflicting active key selects no label: the first id is a diagnostic
    // reference, never a winning active label (B.5).
    if (ordered.length === 1) {
      const aggregate = aggregates.get(key) as Aggregate;
      active.set(key, {
        key,
        definitionId: winner.id,
        label: winner.definition.label,
        members: [...aggregate.members],
        relationIds: [...aggregate.relationIds] as RelationRef[],
      });
    }
    for (const loser of ordered.slice(1)) {
      const style = loser.definition.strokeStyle ?? "solid";
      const sourceRep = representativeOfEndpoint(view, document, collapsed, internal, loser.definition.sourceOccurrence);
      const targetRep = representativeOfEndpoint(view, document, collapsed, internal, loser.definition.targetOccurrence);
      conflicts.push({
        id: loser.id,
        check: "summary-active-key-conflict",
        firstId: winner.id,
        sourceRepresentative: sourceRep,
        targetRepresentative: targetRep,
        strokeStyle: style,
      });
    }
  }
  conflicts.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return { sourceIssues, conflicts, actives: active };
}

/**
 * Resolved active summaries of a folded view (§4.5.2): at most one authored
 * label per drawn binary aggregate key, and none for a colliding key.
 * Definitions remain retained unchanged; partial overlaps stay inactive.
 */
export function resolveSummaries(
  view: ViewDocument,
  document: SemanticDocument,
  options: SummaryResolutionOptions,
): Map<string, ActiveSummary> {
  return new Map(analyzeSummaries(view, document, options).actives);
}

function representativeOfEndpoint(
  view: ViewDocument,
  document: SemanticDocument,
  collapsed: ReadonlySet<string>,
  internal: ReadonlyMap<OccurrenceRef, OccurrenceRef>,
  id: OccurrenceRef,
): OccurrenceRef {
  if (view.relationOccurrences[id] !== undefined) return internal.get(id) ?? id;
  if (view.portOccurrences[id] !== undefined) return portRepresentativeOf(view, document, collapsed, id);
  if (view.entityOccurrences[id] !== undefined) return representativeOf(view, collapsed, id);
  return id;
}
