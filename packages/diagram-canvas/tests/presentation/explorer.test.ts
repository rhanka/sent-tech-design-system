import { describe, expect, it } from 'vitest';
import {
  EXPLORER_SEARCH_RESULT_CAP,
  buildExplorerTree,
  foldExplorerText,
  isExplorerHrefAllowed,
  projectInspectorEntity,
  searchExplorerEntities,
  type ExplorerSearchEntry
} from '../../src/presentation/explorer.js';
import {
  ONTOLOGY_FIXTURE_ENTITY_COUNT,
  ONTOLOGY_FIXTURE_IDS,
  ontologyFixtureDocument
} from '../../test-support/ontologyFixture.js';

/**
 * The explorer models of design §1.A: the grouped tree with its counts, the flat
 * search index with its cap, and the inspector projection that refuses an href
 * whose scheme is not `http(s):` or a `#anchor` — always with a diagnostic, so
 * nothing is dropped silently.
 */
describe('buildExplorerTree (design §1.A.1)', () => {
  it('should group the lineage view by lane, then band, counting every entity once', () => {
    const build = buildExplorerTree(ontologyFixtureDocument(), 'lineage');
    expect(build.nodes.map((node) => node.kind)).toEqual(['lane', 'lane', 'lane']);
    expect(build.nodes.map((node) => node.label)).toEqual([
      'Ingestion',
      'Transformation',
      'Diffusion'
    ]);
    expect(build.nodes.map((node) => node.count)).toEqual([14, 17, 9]);
    expect(build.nodes.reduce((total, node) => total + (node.count ?? 0), 0)).toBe(
      ONTOLOGY_FIXTURE_ENTITY_COUNT
    );
    // Bands are the lane's children; leaves are entities with their entityId.
    const bands = build.nodes[0]?.children ?? [];
    expect(bands.map((band) => band.kind)).toEqual(['band', 'band']);
    expect(bands.map((band) => band.count)).toEqual([8, 6]);
    const leaves = bands.flatMap((band) => band.children ?? []);
    expect(leaves.every((leaf) => leaf.kind === 'entity')).toBe(true);
    expect(leaves.map((leaf) => leaf.entityId)).toEqual(ONTOLOGY_FIXTURE_IDS.slice(0, 14));
    // The flat index was built in the same walk, so it cannot drift from the tree.
    expect(build.entries).toHaveLength(ONTOLOGY_FIXTURE_ENTITY_COUNT);
    expect(build.diagnostics).toEqual([]);
  });

  it('counts distinct descendants while preserving each search path', () => {
    const build = buildExplorerTree({
      entities: { order: { id: 'order', label: 'Order', kindLabel: 'Model' } },
      lineage: [{
        id: 'lane', label: 'Lane', kind: 'lane',
        children: [
          { id: 'a', label: 'A', kind: 'band', entities: ['order'] },
          { id: 'b', label: 'B', kind: 'band', entities: ['order'] }
        ]
      }]
    }, 'lineage');
    expect(build.nodes[0]?.count).toBe(1);
    const bands = build.nodes[0]?.children ?? [];
    expect(bands.map(band => band.count)).toEqual([1, 1]);
    expect(bands.map(band => band.children?.[0]?.count)).toEqual([undefined, undefined]);
    expect(build.entries.map(entry => entry.path)).toEqual([['Lane', 'A'], ['Lane', 'B']]);
  });

  it('should group the ERD view by domain frame', () => {
    const build = buildExplorerTree(ontologyFixtureDocument(), 'erd');
    expect(build.nodes.map((node) => node.label)).toEqual([
      'Ordering',
      'Billing',
      'Catalogue',
      'Reference'
    ]);
    expect(build.nodes.every((node) => node.kind === 'frame')).toBe(true);
    expect(build.nodes.map((node) => node.count)).toEqual([12, 10, 11, 7]);
  });

  it('should collect an entity the grouping forgot under one labelled bucket', () => {
    const document = ontologyFixtureDocument();
    const grouped = new Set(document.lineage?.flatMap((lane) => lane.children?.flatMap((band) => band.entities ?? []) ?? []) ?? []);
    const forgotten = ONTOLOGY_FIXTURE_IDS.find((id) => !grouped.has(id));
    expect(forgotten).toBeUndefined(); // the fixture groups everything…
    // …so drop one id from the grouping to prove the bucket exists.
    const lastLane = document.lineage?.at(-1);
    const lastBand = lastLane?.children?.at(-1);
    const trimmedDocument = {
      ...document,
      lineage: (document.lineage ?? []).map((lane) =>
        lane.id !== lastLane?.id
          ? lane
          : {
              ...lane,
              children: (lane.children ?? []).map((band) =>
                band.id !== lastBand?.id ? band : { ...band, entities: (band.entities ?? []).slice(0, -1) }
              )
            }
      )
    };
    const build = buildExplorerTree(trimmedDocument, 'lineage');
    const ungrouped = build.nodes.at(-1);
    expect(ungrouped?.label).toBe('Ungrouped');
    expect(ungrouped?.count).toBe(1);
    expect(ungrouped?.children?.[0]?.count).toBeUndefined();
    expect(ungrouped?.children?.[0]?.entityId).toBe(lastBand?.entities?.at(-1));
    // Search still finds it: the bucket is part of the same walk.
    expect(build.entries).toHaveLength(ONTOLOGY_FIXTURE_ENTITY_COUNT);
  });

  it('should report a group naming an unknown entity instead of inventing a row', () => {
    const document = ontologyFixtureDocument();
    const build = buildExplorerTree(
      {
        ...document,
        erd: [{ id: 'frame-broken', label: 'Broken frame', kind: 'frame', entities: ['entity-ghost', 'entity-01'] }]
      },
      'erd'
    );
    expect(build.nodes[0]?.count).toBe(1);
    expect(build.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      'explorer-group-entity-missing'
    ]);
    expect(build.diagnostics[0]?.severity).toBe('warning');
    expect(build.diagnostics[0]?.ref).toBe('entity-ghost');
  });
});

describe('searchExplorerEntities (design §1.A.1: label + searchTerms only)', () => {
  const build = () => buildExplorerTree(ontologyFixtureDocument(), 'lineage');

  it('should match a display label, case- and diacritic-insensitively', () => {
    const { entries } = build();
    // Five labels start with `Customer`: indices 8, 16, 24, 32 and 40.
    expect(searchExplorerEntities(entries, 'CUSTOMER').total).toBe(5);
    expect(searchExplorerEntities(entries, '  order  ').total).toBeGreaterThan(0);
    expect(foldExplorerText('Café Zürich')).toBe('cafe zurich');
    const synthetic: ExplorerSearchEntry[] = [
      { entityId: 'e1', label: 'Café Zürich', path: [], haystack: foldExplorerText('Café Zürich') }
    ];
    expect(searchExplorerEntities(synthetic, 'zurich').entries).toHaveLength(1);
    expect(searchExplorerEntities(synthetic, 'ZÜR').entries).toHaveLength(1);
  });

  it('should match the contract searchTerms and nothing else', () => {
    const { entries } = build();
    // `zone 2` is a searchTerm of entities 9..16, never part of their labels.
    expect(searchExplorerEntities(entries, 'zone 2').total).toBe(8);
    expect(searchExplorerEntities(entries, 'zone 2').entries.every((entry) => !entry.label.includes('zone'))).toBe(true);
    // The entity id is not searchable: a user never saw it.
    expect(searchExplorerEntities(entries, 'entity-01').total).toBe(0);
  });

  it('should return no row for an empty query', () => {
    const { entries } = build();
    expect(searchExplorerEntities(entries, '   ')).toEqual({ entries: [], total: 0, capped: false });
  });

  it('should cap rendered results and keep the match count for the refine row', () => {
    const many: ExplorerSearchEntry[] = Array.from({ length: 120 }, (_, index) => ({
      entityId: `entity-${index}`,
      label: `Matching concept ${index}`,
      path: ['Lane'],
      haystack: foldExplorerText(`Matching concept ${index}`)
    }));
    const result = searchExplorerEntities(many, 'matching');
    expect(EXPLORER_SEARCH_RESULT_CAP).toBe(50);
    expect(result.entries).toHaveLength(50);
    expect(result.total).toBe(120);
    expect(result.capped).toBe(true);
    // A smaller corpus is not capped and keeps document order.
    const small = searchExplorerEntities(many.slice(0, 40), 'matching');
    expect(small.entries).toHaveLength(40);
    expect(small.capped).toBe(false);
    expect(small.entries.map((entry) => entry.entityId)).toEqual(
      many.slice(0, 40).map((entry) => entry.entityId)
    );
  });
});

describe('projectInspectorEntity (design §1.A.2)', () => {
  it('should project every section of a well-formed entity', () => {
    const projection = projectInspectorEntity(ontologyFixtureDocument(), 'entity-01');
    const entity = projection.entity;
    expect(entity).toBeDefined();
    expect(entity?.title).toBe('Order profile 01');
    expect(entity?.kindLabel).toBe('Data model'); // index 1 → Data model is index%3===1
    expect(entity?.properties).toEqual([
      { label: 'Domain', value: 'Finance' },
      { label: 'Owner', value: 'Data governance office' }
    ]);
    expect(entity?.provenance[0]?.href).toBe('https://registry.test/objects/1');
    expect(entity?.provenance[1]?.href).toBe('#index-entry');
    expect(entity?.provenance[1]?.anchor).toEqual({ label: '§4.2', href: '#section-4-2' });
    expect(entity?.slideRefs).toEqual([
      { label: 'Quarterly review, slide 12', href: '#slide-12' }
    ]);
    expect(entity?.workbookRefs).toEqual([]);
    expect(projection.diagnostics).toEqual([]);
  });

  it('should drop a javascript: or data: href and report it with a diagnostic', () => {
    const projection = projectInspectorEntity(ontologyFixtureDocument(), 'entity-03');
    const refs = projection.entity?.provenance ?? [];
    // The labels survive; only the hrefs are dropped.
    expect(refs.map((ref) => ref.label)).toEqual([
      'Source registry',
      'Index entry',
      'Broken export',
      'Pasted data'
    ]);
    expect(refs.some((ref) => ref.href?.startsWith('javascript:'))).toBe(false);
    expect(refs.some((ref) => ref.href?.startsWith('data:'))).toBe(false);
    expect(projection.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      'explorer-href-scheme',
      'explorer-href-scheme'
    ]);
    expect(projection.diagnostics.every((diagnostic) => diagnostic.ref === 'entity-03')).toBe(true);
    // Nothing in the projected model still carries the refused values.
    expect(JSON.stringify(projection.entity)).not.toContain('javascript:');
    expect(JSON.stringify(projection.entity)).not.toContain('data:text/html');
  });

  it('should rewrite a neighbour label from its target and drop a dangling one', () => {
    const projection = projectInspectorEntity(
      ontologyFixtureDocument(),
      `entity-${ONTOLOGY_FIXTURE_ENTITY_COUNT}`
    );
    expect(projection.entity?.neighbours).toHaveLength(1);
    expect(projection.entity?.neighbours[0]?.label).not.toBe('stale label');
    expect(projection.entity?.neighbours[0]?.label).toBe('Order profile 01');
    expect(projection.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      'explorer-neighbour-missing'
    ]);
  });

  it('should return no model and one diagnostic for an entity the document lacks', () => {
    const projection = projectInspectorEntity(ontologyFixtureDocument(), 'entity-ghost');
    expect(projection.entity).toBeUndefined();
    expect(projection.diagnostics).toEqual([
      {
        code: 'explorer-entity-missing',
        severity: 'warning',
        message: 'The selected entity is not declared by the document.',
        ref: 'entity-ghost'
      }
    ]);
  });
});

describe('isExplorerHrefAllowed (link policy)', () => {
  it('should allow http(s) and same-page anchors only', () => {
    for (const href of [
      'https://registry.test/objects/1',
      'http://registry.test/objects/1',
      'HTTPS://registry.test/objects/1',
      '#index-entry',
      '#section-4-2'
    ]) {
      expect(isExplorerHrefAllowed(href), href).toBe(true);
    }
    for (const href of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html,<b>x</b>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'mailto:someone@example.test',
      'tel:+15550100',
      '//registry.test/objects/1',
      '/relative/path',
      'objects/1',
      ''
    ]) {
      expect(isExplorerHrefAllowed(href), href).toBe(false);
    }
  });
});
