/**
 * The explorer's framework-free models (design §1.A.1, §1.A.2, §1.F).
 *
 * Three jobs, one file, because all three are pure projections of the same
 * source and must never be re-derived inside an adapter:
 *
 * - `buildExplorerTree()` groups entities the way the current view needs
 *   (lineage: lane → band; ERD: domain frame), with the descendant entity count
 *   each node carries as a `Badge`. It also emits the flat search index in the
 *   same walk, so the tree and what search can find cannot drift.
 * - `searchExplorerEntities()` filters that index. It matches display labels and
 *   contract `searchTerms` only — never an id the user has not seen — is
 *   case/diacritic-insensitive, and caps rendered results so an 824-node
 *   explorer stays navigable.
 * - `projectInspectorEntity()` builds the right pane's content and enforces the
 *   link policy: an `href` reaches the DOM only when the contract carried an
 *   `http(s):` or `#` scheme. Anything else is dropped **with a diagnostic**, so
 *   a generator bug cannot smuggle `javascript:` into a provenance link.
 *
 * Nothing here is lossy by accident: every dropped reference or refused href
 * leaves an `ExplorerDiagnostic` behind.
 */
import type {
  ExplorerDiagnostic,
  ExplorerLinkRef,
  ExplorerNeighbour,
  ExplorerSourceDocument,
  ExplorerSourceEntity,
  ExplorerSourceGroup,
  ExplorerTreeNode,
  ExplorerViewKind,
  InspectorEntity,
  InspectorProjection
} from './ontologyTypes.js';

/** Rendered search results cap (design §1.A.1). */
export const EXPLORER_SEARCH_RESULT_CAP = 50;

/** Bucket id/label of entities the view's grouping did not place. */
export const EXPLORER_UNGROUPED_ID = '__ungrouped';

/** One leaf of the flat search index. */
export interface ExplorerSearchEntry {
  readonly entityId: string;
  readonly label: string;
  /** Group labels from the root to the leaf's parent, for display. */
  readonly path: readonly string[];
  /** Case/diacritic-folded `label + searchTerms`: the only thing search reads. */
  readonly haystack: string;
}

export interface ExplorerSearchResult {
  /** The rows to render, at most `limit` of them. */
  readonly entries: readonly ExplorerSearchEntry[];
  /** Matches before the cap, so a "refine your search" row can say how many. */
  readonly total: number;
  readonly capped: boolean;
}

export interface ExplorerTreeBuild {
  readonly nodes: readonly ExplorerTreeNode[];
  /** Flat index of the same walk — the tree and search cannot drift. */
  readonly entries: readonly ExplorerSearchEntry[];
  readonly diagnostics: readonly ExplorerDiagnostic[];
}

const diagnostic = (
  code: string,
  severity: ExplorerDiagnostic['severity'],
  message: string,
  ref: string
): ExplorerDiagnostic => ({ code, severity, message, ref });

/**
 * Case/diacritic folding: `É` and `e` match, `ø` stays `ø` (no invented
 * transliteration), and the result is stable across runtimes.
 */
export const foldExplorerText = (value: string): string =>
  value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const groupKindOf = (view: ExplorerViewKind, group: ExplorerSourceGroup): ExplorerTreeNode['kind'] =>
  group.kind === 'frame' ? 'frame' : view === 'lineage' && group.kind === 'band' ? 'band' : 'lane';

interface WalkState {
  readonly document: ExplorerSourceDocument;
  readonly view: ExplorerViewKind;
  readonly nodes: ExplorerTreeNode[];
  readonly entries: ExplorerSearchEntry[];
  readonly diagnostics: ExplorerDiagnostic[];
}

/** Walks one group level, resolving entity ids and counting known descendants. */
function walkGroups(
  state: WalkState,
  groups: readonly ExplorerSourceGroup[],
  parents: readonly string[]
): readonly ExplorerTreeNode[] {
  return groups.map((group) => {
    const path = [...parents, group.label];
    const children: ExplorerTreeNode[] = [];
    let count = 0;
    for (const child of group.children ?? []) {
      for (const node of walkGroups(state, [child], path)) {
        children.push(node);
        count += node.count ?? 0;
      }
    }
    for (const entityId of group.entities ?? []) {
      const entity = state.document.entities[entityId];
      if (entity === undefined) {
        state.diagnostics.push(
          diagnostic(
            'explorer-group-entity-missing',
            'warning',
            `Group "${group.label}" references an entity the document does not declare.`,
            entityId
          )
        );
        continue;
      }
      children.push({
        id: `${group.id}/${entityId}`,
        label: entity.label,
        kind: 'entity',
        entityId,
        count: 1
      });
      state.entries.push({
        entityId,
        label: entity.label,
        path,
        haystack: foldExplorerText([entity.label, ...(entity.searchTerms ?? [])].join(' '))
      });
      count += 1;
    }
    return {
      id: group.id,
      label: group.label,
      kind: groupKindOf(state.view, group),
      count,
      children
    } satisfies ExplorerTreeNode;
  });
}

/** Entities the view's grouping did not place, so a count is never lost. */
function ungroupedBucket(
  state: WalkState,
  placed: ReadonlySet<string>,
  labels: { readonly ungrouped: string }
): readonly ExplorerTreeNode[] {
  const leftovers = Object.keys(state.document.entities)
    .filter((id) => !placed.has(id))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (leftovers.length === 0) return [];
  const children: ExplorerTreeNode[] = leftovers.map((entityId) => {
    const entity = state.document.entities[entityId]!;
    state.entries.push({
      entityId,
      label: entity.label,
      path: [labels.ungrouped],
      haystack: foldExplorerText([entity.label, ...(entity.searchTerms ?? [])].join(' '))
    });
    return { id: `${EXPLORER_UNGROUPED_ID}/${entityId}`, label: entity.label, kind: 'entity', entityId, count: 1 };
  });
  return [
    {
      id: EXPLORER_UNGROUPED_ID,
      label: labels.ungrouped,
      kind: state.view === 'erd' ? 'frame' : 'lane',
      count: children.length,
      children
    }
  ];
}

export interface BuildExplorerTreeOptions {
  /** Label of the bucket that collects entities the grouping did not place. */
  readonly ungroupedLabel?: string;
}

/**
 * Builds the current view's tree plus its flat search index.
 *
 * Lineage groups by lane then band (the contract's own nesting); ERD groups by
 * domain frame. An entity the grouping forgot still appears — under one labelled
 * bucket — and a group naming an unknown entity reports a diagnostic instead of
 * inventing a row, so a broken contract degrades visibly.
 */
export function buildExplorerTree(
  document: ExplorerSourceDocument,
  view: ExplorerViewKind,
  options: BuildExplorerTreeOptions = {}
): ExplorerTreeBuild {
  const state: WalkState = { document, view, nodes: [], entries: [], diagnostics: [] };
  const groups = view === 'lineage' ? document.lineage ?? [] : document.erd ?? [];
  const nodes = [
    ...walkGroups(state, groups, []),
    ...ungroupedBucket(state, new Set(state.entries.map((entry) => entry.entityId)), {
      ungrouped: options.ungroupedLabel ?? 'Ungrouped'
    })
  ];
  return { nodes, entries: state.entries, diagnostics: state.diagnostics };
}

/**
 * Filters the flat index.
 *
 * One substring match on the folded haystack: the label first (so a label match
 * reads as a match, not as a coincidence in a search term), then the contract
 * terms. Results keep document order — a stable order is what makes the list
 * re-readable after every keystroke — and the cap is applied last.
 */
export function searchExplorerEntities(
  entries: readonly ExplorerSearchEntry[],
  query: string,
  limit: number = EXPLORER_SEARCH_RESULT_CAP
): ExplorerSearchResult {
  const needle = foldExplorerText(query.trim());
  if (needle === '') return { entries: [], total: 0, capped: false };
  const matches = entries.filter((entry) => entry.haystack.includes(needle));
  const cap = Math.max(0, limit);
  return {
    entries: matches.slice(0, cap),
    total: matches.length,
    capped: matches.length > cap
  };
}

/** `http(s):` and same-page `#anchor` are the only schemes a link may carry. */
export const isExplorerHrefAllowed = (href: string): boolean => {
  if (href.startsWith('#')) return true;
  // The scheme is matched by hand: this module has no URL parser and must never
  // read an unknown scheme leniently.
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(href);
  if (match === null) return false;
  const scheme = match[1]?.toLowerCase();
  return scheme === 'http' || scheme === 'https';
};

interface LinkProjection {
  readonly ref?: ExplorerLinkRef;
}

/**
 * Projects one link ref: the label always survives, the `href` only when the
 * scheme is allowed, and a refused href leaves a diagnostic naming the ref.
 */
function projectLinkRef(
  ref: ExplorerLinkRef,
  section: string,
  entityId: string,
  diagnostics: ExplorerDiagnostic[]
): LinkProjection {
  const anchor = ref.anchor === undefined ? undefined : projectLinkRef(ref.anchor, `${section} anchor`, entityId, diagnostics);
  const projection: ExplorerLinkRef = {
    label: ref.label,
    ...(anchor?.ref === undefined ? {} : { anchor: anchor.ref })
  };
  if (ref.href === undefined) return { ref: projection };
  if (!isExplorerHrefAllowed(ref.href)) {
    diagnostics.push(
      diagnostic(
        'explorer-href-scheme',
        'warning',
        `${section} link "${ref.label}" carries an href whose scheme is not http(s): or a #anchor; it is dropped.`,
        entityId
      )
    );
    return { ref: projection };
  }
  return { ref: { ...projection, href: ref.href } };
}

function projectLinkRefs(
  refs: readonly ExplorerLinkRef[] | undefined,
  section: string,
  entityId: string,
  diagnostics: ExplorerDiagnostic[]
): readonly ExplorerLinkRef[] {
  return (refs ?? []).flatMap((ref) => {
    const projected = projectLinkRef(ref, section, entityId, diagnostics).ref;
    return projected === undefined ? [] : [projected];
  });
}

function projectNeighbours(
  document: ExplorerSourceDocument,
  entity: ExplorerSourceEntity,
  diagnostics: ExplorerDiagnostic[]
): readonly ExplorerNeighbour[] {
  return (entity.neighbours ?? []).flatMap((neighbour) => {
    const target = document.entities[neighbour.entityId];
    if (target === undefined) {
      diagnostics.push(
        diagnostic(
          'explorer-neighbour-missing',
          'warning',
          `"${entity.label}" names a neighbour the document does not declare; the row is dropped.`,
          entity.id
        )
      );
      return [];
    }
    // The target's own label wins: a neighbour row must never show a stale or
    // identifier-shaped label the source happened to carry.
    return [{ ...neighbour, label: target.label }];
  });
}

/**
 * Builds the right pane's content for one entity.
 *
 * Every string is contract display text and every href passed the scheme policy.
 * A missing entity returns no model and one diagnostic — the pane renders its
 * labelled empty state instead of a blank panel.
 */
export function projectInspectorEntity(
  document: ExplorerSourceDocument,
  entityId: string,
  sectionLabels: { readonly provenance: string; readonly slides: string; readonly workbooks: string } = {
    provenance: 'Provenance',
    slides: 'Slides',
    workbooks: 'Workbooks'
  }
): InspectorProjection {
  const entity = document.entities[entityId];
  if (entity === undefined) {
    return {
      diagnostics: [
        diagnostic(
          'explorer-entity-missing',
          'warning',
          'The selected entity is not declared by the document.',
          entityId
        )
      ]
    };
  }
  const diagnostics: ExplorerDiagnostic[] = [];
  const projected: InspectorEntity = {
    title: entity.label,
    ...(entity.kindLabel === undefined ? {} : { kindLabel: entity.kindLabel }),
    ...(entity.detail === undefined ? {} : { detail: entity.detail }),
    properties: entity.properties ?? [],
    provenance: projectLinkRefs(entity.provenance, sectionLabels.provenance, entityId, diagnostics),
    slideRefs: projectLinkRefs(entity.slideRefs, sectionLabels.slides, entityId, diagnostics),
    workbookRefs: projectLinkRefs(entity.workbookRefs, sectionLabels.workbooks, entityId, diagnostics),
    neighbours: projectNeighbours(document, entity, diagnostics)
  };
  return { entity: projected, diagnostics };
}
