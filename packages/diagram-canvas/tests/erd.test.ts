import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { convertEngramErdScene, erdPortOccurrence, m3ProfileRegistry, shippedExecutorBindings, validateView, type EngramErdScene } from '@sentropic/diagram-core';
import { buildScene, layoutMeasured, layoutFolded, relationRoute, portAnchorPoint, ERD_GEOMETRY, measureErdCard, renderErdCardSvg, renderErdTable, erdMarkerGeometry, renderErdMarkerSvg, erdText, erdTextWidth } from '../src/index.js';
import { erdPill } from '../src/layout/erdPlan.js';
import { cardLineMeasurer } from '../src/presentation/index.js';
import { resolveScene } from '../src/presentation/diagramSceneModel.js';
import { wrapErdText } from '../src/presentation/erd.js';
import { renderSceneSvg } from '../src/presentation/renderSceneSvg.js';
import { ANON_ERD_SCENE } from '../test-support/anonErdFixture.js';
const scenes = JSON.parse(readFileSync(new URL('../../diagram-core/tests/fixtures/erd/ERD-SCENES.json', import.meta.url), 'utf8')).ontologies as EngramErdScene[];
const options = { registry: m3ProfileRegistry, bindings: shippedExecutorBindings, measureText: () => ({ width: 1, height: 1 }), measureLines: cardLineMeasurer(), targetWidth: 1440, rowPack: {} };
describe('ERD measured layout and SVG', () => {
  it('should refuse retained ERD occurrences with invalid connector fields (REQ-R7-11 / REQ-R7-17)', () => {
    const { document, view, presentation } = convertEngramErdScene(scenes[0]!);
    const [id, occurrence] = Object.entries(view.relationOccurrences)[0]!;
    const invalid = { ...view, relationOccurrences: { ...view.relationOccurrences, [id]: { ...occurrence, color: 'red', arrowhead: 'unknown' as never } } };
    expect(layoutMeasured(document, { ...options, presentation }, invalid)).toMatchObject({
      status: 'refused',
      refusals: [
        expect.objectContaining({ path: `sourceView.relationOccurrences.${id}.color` }),
        expect.objectContaining({ path: `sourceView.relationOccurrences.${id}.arrowhead` }),
      ],
    });
  });
  it('should paint every engram-spec pill on its own route with zero leaders (DESIGN-r2 §8)', () => {
    const source = scenes.find(scene => scene.id === 'engram:engram-spec@1')!;
    const data = convertEngramErdScene(source);
    const result = layoutMeasured(data.document, { ...options, presentation: data.presentation }, data.view);
    expect(result.status).toBe('laid-out');
    if (result.status !== 'laid-out') throw new Error('engram-spec refused');
    const scene = resolveScene(result, { ...data, measureLines: options.measureLines });
    expect(scene.labels.length).toBeGreaterThan(0);
    // §8.1: one pill per relationship, counted from the fixture — not from the
    // plan, which would make the assertion agree with whatever the plan emitted.
    expect(scene.labels).toHaveLength(source.relations.length);
    for (const label of scene.labels) {
      expect(label.leader, label.occurrence).toBeUndefined();
      expect(label.erdPill, label.occurrence).toBe(true);
      const edge = scene.edges.find(e => e.occurrence === label.occurrence)!;
      const points = edge.points;
      const centre = { x: label.box.x + label.box.width / 2, y: label.box.y + label.box.height / 2 };
      const hosted = points.some((p, i) => {
        if (i === 0) return false;
        const q = points[i - 1]!;
        return p.y === q.y && centre.y === p.y && centre.x >= Math.min(p.x, q.x) && centre.x <= Math.max(p.x, q.x);
      });
      expect(hosted, label.occurrence).toBe(true);
    }
  });
  it('should retain ERD fields, cardinalities and pills in standalone scene SVG (Carbon M4)', () => {
    const data = convertEngramErdScene(scenes[0]!);
    const rendered = renderSceneSvg({ ...data, collapsed: [], registry: m3ProfileRegistry, bindings: shippedExecutorBindings, measureLines: options.measureLines });
    // Detail levels (§4.2): a card paints only the rows its frame holds; every
    // field remains in the annex either way.
    const paintedFields = rendered.svg.match(/data-erd-field=/g) ?? [];
    expect(paintedFields.length).toBeGreaterThan(0);
    expect(paintedFields.length).toBeLessThanOrEqual(Object.keys(data.document.ports).length);
    expect(renderErdTable(data.document).match(/data-erd-table-field=/g)).toHaveLength(Object.keys(data.document.ports).length);
    expect(rendered.svg.match(/data-erd-marker=/g)).toHaveLength(2 * scenes[0]!.relations.length);
    expect(rendered.svg).not.toContain('marker-end="url(#scene-arrow)"');
    expect(rendered.scene.r7Connectors).toBe(false);
    expect(rendered.svg).toContain('<polyline data-scene-edge=');
    expect(rendered.svg).toContain('stroke-width="1.5"');
    expect(rendered.svg).not.toContain('stroke-width="2.5"');
    // Zero leaders (§8): every pill is planned on its own route.
    expect(rendered.scene.labels.length).toBeGreaterThan(0);
    for (const label of rendered.scene.labels) expect(label.leader, label.occurrence).toBeUndefined();
    expect(rendered.svg.match(/data-erd-pill/g)).toHaveLength(rendered.scene.labels.length);
  });
  for (const source of scenes)
    it('should validate and render every row and relation in ' + source.id, () => {
      const { document, view, presentation } = convertEngramErdScene(source);
      const result = layoutMeasured(document, { ...options, presentation }, view);
      expect(result.status).toBe('laid-out');
      if (result.status !== 'laid-out')
        return;
      expect(validateView(result.view, document, options)).toEqual([]);
      const scene = resolveScene(result, { document, presentation, measureLines: options.measureLines });
      expect(scene.nodes).toHaveLength(source.classes.length);
      expect(scene.edges).toHaveLength(source.relations.length);
      // One planned pill per relation erdPill labels (§8.1: role, else label,
      // else name, with field endpoint identifiers), painted without leaders.
      expect(scene.labels).toHaveLength(Object.values(document.relations).filter(rel => erdPill(document, rel, options.measureLines) !== undefined).length);
      for (const label of scene.labels) expect(label.leader, label.occurrence).toBeUndefined();
      for (const label of scene.labels)
        for (const rect of [...scene.nodes.map(n => n.rect), ...scene.labels.filter(l => l !== label).map(l => l.box)]) {
          const a = label.box;
          expect(a.x + a.width <= rect.x || rect.x + rect.width <= a.x || a.y + a.height <= rect.y || rect.y + rect.height <= a.y).toBe(true);
        }
      expect(scene.nodes.flatMap(n => n.erd?.rows ?? []).length).toBeLessThanOrEqual(source.classes.reduce((n, c) => n + c.fields.length, 0));
      const erdCards = scene.nodes.map(n => n.erd!);
      // No field is lost: the cards account for every port of the document, and
      // a detail level only decides how many of them a row shows (§4.2).
      expect(erdCards.reduce((n, card) => n + card.fieldCount, 0)).toBe(Object.keys(document.ports).length);
      const visible = erdCards.reduce((n, card) => n + card.rows.filter(row => !row.overflow).length, 0);
      expect(visible).toBeLessThanOrEqual(Object.keys(document.ports).length);
      const svg = erdCards.map(card => renderErdCardSvg(card)).join('');
      expect(svg.match(/data-erd-field=/g)).toHaveLength(visible);
      for (const card of erdCards) {
        expect(card.height).toBeCloseTo(card.width * 9 / 16, 9);
        expect(card.headerHeight + card.rows.length * ERD_GEOMETRY.rowHeight).toBeLessThanOrEqual(card.height);
      }
      expect(scene.edges.map(e => e.markers).join('').match(/data-erd-marker=/g)).toHaveLength(2 * source.relations.length);
      expect(layoutMeasured(document, { ...options, presentation }, view)).toEqual(result);
      const cards = scene.nodes.map(n => n.rect);
      for (let i = 0; i < cards.length; i++)
        for (let j = i + 1; j < cards.length; j++) {
          const a = cards[i]!, b = cards[j]!;
          expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
        }
      for (const edge of Object.values(result.view.relationOccurrences))
        for (const end of edge.endpoints) {
          const po = result.view.portOccurrences[end.occurrence];
          if (!po)
            continue;
          const node = scene.nodes.find(n => n.occurrence === po.ownerOccurrence)!;
          const point = portAnchorPoint(node.rect, po.side, po.anchor);
          // The row occurrence anchors at the field row centre; a slot minted
          // for one endpoint (§6.3) anchors at its planned slot instead, which
          // the route-end equality below pins either way.
          if ((po.side === 'east' || po.side === 'west') && end.occurrence === erdPortOccurrence(po.port, po.side)) {
            const row = node.erd!.rows.find(r => r.field.id === po.port);
            const expectedY = row === undefined ? node.rect.y + node.rect.height / 2 : node.rect.y + row.y + row.height / 2;
            expect(point.y).toBeCloseTo(expectedY, 8);
          }
          const route = relationRoute(result.view, edge.id)!;
          expect(end.role === 'from' ? route[0] : route[route.length - 1]).toEqual(point);
        }
    }, 180_000);
  it('should fold to headers, retain relation ends and restore row ports after repeated reflow', () => {
    const { document, view, presentation } = convertEngramErdScene(scenes[0]!);
    const collapsed = Object.values(view.entityOccurrences).map(o => o.id);
    const folded = layoutFolded(document, view, { ...options, presentation, collapsed });
    expect(folded.status).toBe('laid-out');
    if (folded.status !== 'laid-out')
      return;
    expect(validateView(folded.view, document, options)).toEqual([]);
    expect(buildScene({ document, views: { [folded.view.viewId]: folded.view } }, folded.view.viewId).items.filter(item => item.kind === 'port')).toHaveLength(0);
    // Owner rule 11/12: a folded card keeps its 16:9 frame and drops to the
    // header detail level; folding never stretches the frame to a header band.
    expect(Object.values(folded.view.entityOccurrences).every(o => o.geometry.height === (o.geometry.width * 9) / 16)).toBe(true);
    const foldedScene = resolveScene(folded, { document, presentation, measureLines: options.measureLines });
    expect(foldedScene.nodes.every(node => node.erd?.detail === 'header' && node.erd.rows.length === 0)).toBe(true);
    expect(Object.values(folded.view.relationOccurrences)).toHaveLength(scenes[0]!.relations.length);
    for (const r of Object.values(folded.view.relationOccurrences)) {
      const route = relationRoute(folded.view, r.id)!;
      expect(route.length).toBeGreaterThanOrEqual(2);
      for (const end of r.endpoints) {
        expect(folded.view.entityOccurrences[end.occurrence]).toBeDefined();
        const rect = folded.view.entityOccurrences[end.occurrence]!.geometry;
        const p = end.role === 'from' ? route[0]! : route[route.length - 1]!;
        expect(p.y).toBeGreaterThanOrEqual(rect.y);
        expect(p.y).toBeLessThanOrEqual(rect.y + rect.height);
      }
    }
    const unfolded = layoutFolded(document, folded.view, { ...options, presentation, collapsed: [] });
    expect(unfolded).toEqual(layoutMeasured(document, { ...options, presentation }, view));
    expect(renderErdTable(document).match(/data-erd-table-field=/g)).toHaveLength(Object.keys(document.ports).length);
  });
  it('should encode all four cardinalities with rotated token-driven geometry and hollow zeros', () => {
    for (const cardinality of ['1', '0..1', '1..n', '0..n'] as const) {
      const m = erdMarkerGeometry(cardinality, { x: 100, y: 50 }, { x: -1, y: 0 });
      expect(Boolean(m.circle)).toBe(cardinality.startsWith('0'));
      expect(m.lines).toHaveLength((cardinality.endsWith('n') ? 3 : 1) + (cardinality.startsWith('0') ? 0 : 1));
      expect(m.lines.flat().every(p => p.x < 100)).toBe(true);
      if (m.circle)
        expect(renderErdMarkerSvg(cardinality, { x: 0, y: 0 }, { x: 1, y: 0 })).toContain('fill="var(--st-semantic-surface-default, #ffffff)"');
    }
    // DESIGN-r2 §7: circle at t=16 (radius 3.5), crow's foot joins (11,0) to (2,-7),(2,0),(2,7).
    const many = erdMarkerGeometry('0..n', { x: 0, y: 0 }, { x: 0, y: 1 });
    expect(many.circle).toEqual({ center: { x: 0, y: 16 }, radius: 3.5 });
    expect(many.lines.map(([p, q]) => [p.y, q.y, Math.abs(q.x)])).toEqual([[11, 2, 7], [11, 2, 0], [11, 2, 7]]);
    const one = erdMarkerGeometry('1', { x: 0, y: 0 }, { x: 0, y: 1 });
    expect(one.lines.map(([p]) => p.y)).toEqual([6, 16]);
  });
  it('should escape untrusted identifiers and ellipsize a long type at a boundary without losing it', () => {
    const input: EngramErdScene = { id: 'test', container: 'schema', classes: [{ name: '<script>&', fields: [{ name: 'longCamelCaseIdentifier', type: 'enum(' + 'option|'.repeat(30) + ')', pk: true, fk: null, nullable: false }] }], relations: [] };
    const { document } = convertEngramErdScene(input);
    const c = measureErdCard(document, Object.values(document.entities)[0]!.id);
    const row = c.rows[0]!;
    // One line per row: the type never wraps into the next row's lattice.
    expect(row.height).toBe(ERD_GEOMETRY.rowHeight);
    expect(row.type).toHaveLength(1);
    expect(row.truncated).toContain('type');
    // Measured ellipsis, cut at a boundary of the notation, never mid-word.
    expect(row.type[0]!.endsWith('…')).toBe(true);
    expect(row.type[0]!.slice(0, -1)).toMatch(/[A-Za-z)]$/);
    const svg = renderErdCardSvg(c);
    expect(svg).not.toContain('<script>');
    expect(svg).toMatch(/data-erd-truncated="(name,type|type,name|type)"/);
    // Nothing is lost: the whole type travels in the card title.
    expect(svg).toContain('enum(option|option|');
    expect(renderErdTable(document)).toContain('&lt;script&gt;');
  });
  it('should mirror every ERD geometry token', () => {
    const source = readFileSync(new URL('../../tokens/src/component.ts', import.meta.url), 'utf8');
    const block = source.slice(source.indexOf('    diagramErd:'), source.indexOf('    diagramCard:'));
    for (const [key, value] of Object.entries(ERD_GEOMETRY))
      expect(block).toContain('"' + key + '": "' + value + 'px"');
  });
  it('should keep self loops inside their entity gutter regardless of the scene relation count', () => {
    const data = convertEngramErdScene(scenes[2]!);
    const result = layoutMeasured(data.document, { ...options, presentation: data.presentation }, data.view);
    expect(result.status).toBe('laid-out');
    if (result.status !== 'laid-out') return;
    for (const occurrence of Object.values(result.view.relationOccurrences)) {
      const relation = data.document.relations[occurrence.relation]!;
      const owners = relation.endpoints.map(e => data.document.ports[e.target]?.owner ?? e.target);
      if (owners[0] !== owners[1]) continue;
      const rect = Object.values(result.view.entityOccurrences).find(e => e.entity === owners[0])!.geometry;
      const route = relationRoute(result.view, occurrence.id)!;
      expect(Math.max(...route.map(p => p.x)) - rect.x - rect.width).toBeLessThan(ERD_GEOMETRY.gapInline / 2);
      expect(Math.max(...route.map(p => p.y)) - Math.min(...route.map(p => p.y))).toBeGreaterThan(0);
    }
  }, 180_000);
  it('should give a self loop two distinct slots on one side with a visible span (DESIGN-r2 §6.3)', () => {
    const input: EngramErdScene = { id: 'self', container: 'schema', classes: [{ name: 'self', fields: [{ name: 'id', type: 'uuid', pk: true, fk: { class: 'self', field: 'id' }, nullable: false }] }], relations: [{ name: 'self', roleLabel: '', from: { class: 'self', cardinality: '1' }, to: { class: 'self', cardinality: '1' } }] };
    const data = convertEngramErdScene(input);
    const result = layoutMeasured(data.document, { ...options, presentation: data.presentation }, data.view);
    expect(result.status).toBe('laid-out');
    if (result.status !== 'laid-out') return;
    const occurrence = Object.values(result.view.relationOccurrences)[0]!;
    const route = relationRoute(result.view, occurrence.id)!;
    const rect = Object.values(result.view.entityOccurrences)[0]!.geometry;
    // Two distinct slots on one side (§6.3 order south, east, north, west —
    // south is infeasible here because its 48-unit channel cannot clear the
    // three-line pill, so the loop takes the next side), even though both
    // ends reference the same field at the same row.
    const onEdge = (p: { x: number; y: number }) =>
      (p.y === rect.y && p.x >= rect.x && p.x <= rect.x + rect.width ? 'north' : undefined)
      ?? (p.y === rect.y + rect.height && p.x >= rect.x && p.x <= rect.x + rect.width ? 'south' : undefined)
      ?? (p.x === rect.x && p.y >= rect.y && p.y <= rect.y + rect.height ? 'west' : undefined)
      ?? (p.x === rect.x + rect.width && p.y >= rect.y && p.y <= rect.y + rect.height ? 'east' : undefined);
    expect(onEdge(route[0]!)).toBeDefined();
    expect(onEdge(route[0]!)).toBe(onEdge(route.at(-1)!));
    expect(route[0]).not.toEqual(route.at(-1));
    expect(Math.max(...route.map(p => p.y)) - Math.min(...route.map(p => p.y))).toBeGreaterThanOrEqual(ERD_GEOMETRY.rowHeight);
    for (let i = 1; i < route.length; i++) expect(route[i]!.x === route[i - 1]!.x || route[i]!.y === route[i - 1]!.y).toBe(true);
  });
  it('should ellipsize a title at a word boundary and keep the combined key clear of the field name', () => {
    const name = 'qualifier '.repeat(4).trim();
    const data = convertEngramErdScene({ id: 'wide', container: 'schema', classes: [{ name, fields: [{ name: 'id', type: 'uuid', pk: true, fk: { class: name, field: 'id' }, nullable: false }] }], relations: [] });
    const entity = Object.values(data.document.entities)[0]!.id;
    const measure = (request: Parameters<typeof options.measureLines>[0]) => ({ ...options.measureLines(request), width: request.text.length * ERD_GEOMETRY.fontSize * 0.6 });
    const card = measureErdCard(data.document, entity, false, measure);
    // A card title is one line (§4.3): it is ellipsized, never wrapped.
    expect(card.titleLines).toHaveLength(1);
    expect(card.titleTruncated).toBe(true);
    expect(card.titleLines[0]!.endsWith('…')).toBe(true);
    // Never a mid-word cut: what survives is a prefix of the name that ends on a
    // whole word, and the remainder starts on a separator.
    const kept = card.titleLines[0]!.slice(0, -1);
    expect(name.startsWith(kept)).toBe(true);
    expect(kept.endsWith('qualifier')).toBe(true);
    expect(name[kept.length]).toBe(' ');
    // A frame wide enough for the whole title keeps it untruncated.
    const wide = measureErdCard(data.document, entity, false, measure, 832);
    expect(wide.titleLines[0]).toBe(name);
    expect(wide.titleTruncated).toBe(false);
    expect(renderErdCardSvg(card)).toContain('data-erd-truncated="title"');
    // A token with no break opportunity and no room is still one line, and the
    // ellipsis marks the cut instead of the text being silently clipped.
    const token = 'i'.repeat(45);
    expect(wrapErdText(token, 100)).toEqual([token]);
  });
  it('should reserve enough room for the combined primary and foreign key label', () => {
    expect('PK/FK'.length * ERD_GEOMETRY.fontSize * 0.6).toBeLessThanOrEqual(ERD_GEOMETRY.keyWidth);
  });
  it('should use component typography and stroke tokens in card and marker SVG', () => {
    const data = convertEngramErdScene(scenes[0]!);
    const svg = renderErdCardSvg(measureErdCard(data.document, Object.values(data.document.entities)[0]!.id));
    // DESIGN-r2 §4.1: the card type is sans-serif. A monospaced table was the
    // previous anatomy; the token now resolves the sans family and keeps the
    // fallback chain that a stylesheet-less surface needs.
    expect(svg).toContain('var(--st-component-diagramErd-fontFamily, var(--st-font-sans');
    expect(svg).toContain('font-size="var(--st-component-diagramErd-fontSize, 18px)"');
    expect(svg).toContain('font-size="var(--st-component-diagramErd-titleFontSize, 24px)"');
    expect(svg).toContain('var(--st-component-diagramErd-strokeWidth, 1.5)');
    expect(renderErdMarkerSvg('1', { x: 0, y: 0 }, { x: 1, y: 0 })).toContain('var(--st-component-diagramErd-strokeWidth, 1.5)');
    const tokens = readFileSync(new URL('../../tokens/src/component.ts', import.meta.url), 'utf8');
    expect(tokens.slice(tokens.indexOf('    diagramErd:'), tokens.indexOf('    diagramCard:'))).toContain('fontFamily: "var(--st-font-sans)"');
  });
  it('should expose relationship names without role labels', () => {
    const data = convertEngramErdScene(scenes[0]!);
    const relation = Object.values(data.document.relations)[0]!;
    const document = { ...data.document, relations: { [relation.id]: { ...relation, attributes: { ...relation.attributes, name: { kind: 'text' as const, value: '<named>' }, label: { kind: 'text' as const, value: '' }, fromRole: { kind: 'text' as const, value: '' }, toRole: { kind: 'text' as const, value: '' } } } } };
    expect(renderErdTable(document)).toContain('&lt;named&gt;');
  });
  it('should show the current fold affordance', () => {
    const { document } = convertEngramErdScene(scenes[0]!);
    const entity = Object.values(document.entities)[0]!.id;
    for (const collapsed of [false, true]) {
      const card = measureErdCard(document, entity, collapsed);
      const svg = renderErdCardSvg(card);
      expect(svg).toContain(`data-collapsed="${collapsed}" data-fold-button="" transform="translate(${card.width - 40} 2)"`);
      expect(svg.indexOf('data-toggle=')).toBeGreaterThan(svg.indexOf('data-erd-card-accent='));
      expect(svg).toContain(`class="st-diagramCard-toggle" data-toggle="true" data-collapsed="${collapsed}"`);
      expect(svg).toContain(`<rect width="32" height="32" fill="transparent"/><g transform="translate(9 9) scale(${14 / 24})"`);
      expect(svg).toContain('stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"');
      expect(svg).toContain('<path d="M5 12h14"/>');
      expect(svg.includes('<path d="M12 5v14"/>')).toBe(collapsed);
      expect(svg).not.toMatch(/role="button"|tabindex=|onclick=|>−<|>\+</);
    }
  });
  it('should route shared PK corridors without fallbacks or card intersections in all acceptance scenes', () => {
    for (const source of scenes) {
      const data = convertEngramErdScene(source);
      const result = layoutMeasured(data.document, { ...options, presentation: data.presentation }, data.view);
      expect(result.status).toBe('laid-out');
      if (result.status !== 'laid-out') continue;
      expect(result.warnings.filter(w => w.code === 'route-obstructed'), source.id).toEqual([]);
      for (const occurrence of Object.values(result.view.relationOccurrences)) {
        const route = relationRoute(result.view, occurrence.id)!;
        for (let i = 1; i < route.length; i++) {
          const a = route[i - 1]!, b = route[i]!;
          expect(a.x === b.x || a.y === b.y).toBe(true);
          for (const node of Object.values(result.view.entityOccurrences)) {
            const r = node.geometry;
            const intersects = a.x === b.x
              ? a.x > r.x && a.x < r.x + r.width && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.height
              : a.y > r.y && a.y < r.y + r.height && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.width;
            expect(intersects, source.id + ' ' + occurrence.relation).toBe(false);
          }
        }
      }
    }
  }, 180_000);
  it('should draw square tables with a left accent, a header band and zebra rows (owner rule 04/12)', () => {
    const data = convertEngramErdScene(ANON_ERD_SCENE);
    const card = measureErdCard(data.document, Object.values(data.document.entities).find(e => erdText(e.attributes, 'name') === 'Record Main')!.id);
    const svg = renderErdCardSvg(card);
    expect(svg.match(/rx="([^"]*)"/g)).toEqual(['rx="0"']);
    // The ghost's path has its own icon stroke. Every table edge still uses the ERD width.
    const table = svg.replace(/<g class="st-diagramCard-toggle".*?<\/g>/, '');
    const strokes = [...table.matchAll(/stroke-width="([^"]*)"/g)].map(match => match[1]!);
    expect(strokes).not.toHaveLength(0);
    expect(new Set(strokes)).toEqual(new Set(['var(--st-component-diagramErd-strokeWidth, 1.5)']));
    expect(svg).not.toContain('<rect width="' + card.width + '" height="' + ERD_GEOMETRY.accentWidth + '"');
    // The one heavy edge is the left accent: token width, full height, no x offset.
    const accent = svg.match(/<rect data-erd-card-accent="[^>]*\/>/)![0];
    expect(accent).toContain('width="' + ERD_GEOMETRY.accentWidth + '"');
    expect(accent).toContain('height="' + card.height + '"');
    expect(accent).not.toContain('x="');
    // Header band and rule, zebra stripes on odd rows only.
    expect(svg).toContain('data-erd-header-band=""');
    expect(svg).toContain('data-erd-header-rule=""');
    expect(svg.match(/data-erd-zebra/g)).toHaveLength(Math.floor(card.rows.length / 2));
    // Theme portability: every literal colour is only a fallback inside a
    // token, so a host stylesheet always wins over it.
    const hexes = [...svg.matchAll(/#[0-9a-fA-F]{3,8}\b/g)];
    expect(hexes.length).toBeGreaterThan(0);
    expect([...svg.matchAll(/var\(--st-[a-z0-9-]+, (?:var\(--st-[a-z0-9-]+, )?#[0-9a-fA-F]{3,8}\)/g)]).toHaveLength(hexes.length);
    expect(svg).not.toMatch(/(fill|stroke|color)="#[0-9a-fA-F]{3,8}"/);
  });
  it('should hold card-wide key and identifier columns and right-align the field type', () => {
    const data = convertEngramErdScene(ANON_ERD_SCENE);
    const entity = (name: string) => Object.values(data.document.entities).find(e => erdText(e.attributes, 'name') === name)!.id;
    const sparse = measureErdCard(data.document, entity('Record A'));
    expect(sparse.keyWidth).toBeGreaterThan(0);
    const plainRows = sparse.rows.filter(row => row.keys.length === 0);
    expect(plainRows).toHaveLength(6);
    // §4.3: the columns are card-wide. A keyless row leaves the key gutter empty
    // instead of shifting its identifier and name to the left, so the table
    // reads as three aligned columns rather than a ragged list.
    const sparseRows = sparse.rows.filter(row => !row.overflow);
    expect(new Set(sparseRows.map(row => row.nameX)).size).toBe(1);
    for (const row of sparseRows) {
      expect(row.identifierX).toBe(ERD_GEOMETRY.padding + sparse.keyWidth);
      expect(row.nameX).toBeGreaterThan(row.identifierX);
    }
    expect(renderErdCardSvg(sparse).match(/data-erd-key/g)).toHaveLength(1);
    const keyed = measureErdCard(data.document, entity('Record Main'));
    expect(keyed.keyWidth).toBeGreaterThan(0);
    const keyedRows = keyed.rows.filter(row => !row.overflow);
    const offsets = keyedRows.map(row => row.nameX - ERD_GEOMETRY.padding - keyed.keyWidth);
    expect(new Set(offsets).size).toBe(1);
    expect(offsets[0]).toBeGreaterThan(0);
    expect(keyedRows.find(row => row.keys.includes('PK'))!.nameX).toBe(keyedRows.find(row => row.keys.join('/') === 'FK')!.nameX);
    // The type is right-aligned flush with the nullable chip, and the name
    // column keeps its 16-unit floor on every row of both cards.
    for (const card of [sparse, keyed])
      for (const row of card.rows) {
        expect(row.typeX).toBeLessThanOrEqual(card.width - ERD_GEOMETRY.padding - erdTextWidth('NN') - ERD_GEOMETRY.badgeGap);
        expect(row.typeX - row.nameX).toBeGreaterThanOrEqual(16);
      }
    const svg = renderErdCardSvg(keyed);
    const baseline = (row: (typeof keyed.rows)[number]) => row.y + Math.round(ERD_GEOMETRY.rowHeight * 0.7);
    for (const row of keyed.rows.filter(r => r.type.length > 0).slice(0, 3))
      expect(svg).toContain('<text x="' + row.typeX + '" y="' + baseline(row) + '" font-size="var(--st-component-diagramErd-fontSize, 18px)" data-erd-type="" text-anchor="end">' + row.type[0]);
    expect(svg).toContain('data-erd-key="PK"');
    expect(svg).toContain('data-erd-key="FK"');
  });
  it('should draw the self reference of the fixture as an orthogonal loop on two distinct slots of one side (DESIGN-r2 §6.3)', () => {
    const data = convertEngramErdScene(ANON_ERD_SCENE);
    const result = layoutMeasured(data.document, { ...options, presentation: data.presentation }, data.view);
    expect(result.status).toBe('laid-out');
    if (result.status !== 'laid-out') return;
    const selfRelation = Object.values(data.document.relations).find(relation => {
      const owners = relation.endpoints.map(end => data.document.ports[end.target]?.owner ?? end.target);
      return owners[0] === owners[1];
    })!;
    const occurrence = Object.values(result.view.relationOccurrences).find(o => o.relation === selfRelation.id)!;
    const route = relationRoute(result.view, occurrence.id)!;
    const main = Object.values(result.view.entityOccurrences).find(o => o.entity === Object.values(data.document.entities).find(e => erdText(e.attributes, 'name') === 'Record Main')!.id)!.geometry;
    expect(route.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < route.length; i++)
      expect(route[i]!.x === route[i - 1]!.x || route[i]!.y === route[i - 1]!.y).toBe(true);
    // Both ends on one side of the card at distinct slots; the loop stays
    // outside the card interior (§6.3, §8.3).
    const onEdge = (p: { x: number; y: number }) =>
      (p.y === main.y && p.x >= main.x && p.x <= main.x + main.width ? 'north' : undefined)
      ?? (p.y === main.y + main.height && p.x >= main.x && p.x <= main.x + main.width ? 'south' : undefined)
      ?? (p.x === main.x && p.y >= main.y && p.y <= main.y + main.height ? 'west' : undefined)
      ?? (p.x === main.x + main.width && p.y >= main.y && p.y <= main.y + main.height ? 'east' : undefined);
    expect(onEdge(route[0]!)).toBeDefined();
    expect(onEdge(route[0]!)).toBe(onEdge(route.at(-1)!));
    expect(route[0]).not.toEqual(route.at(-1));
    for (const point of route)
      expect(point.x < main.x || point.x > main.x + main.width || point.y < main.y || point.y > main.y + main.height
        || point.x === main.x || point.x === main.x + main.width || point.y === main.y || point.y === main.y + main.height).toBe(true);
    expect(Math.max(...route.map(p => p.y)) - Math.min(...route.map(p => p.y))).toBeGreaterThanOrEqual(ERD_GEOMETRY.rowHeight);
    const scene = resolveScene(result, { document: data.document, presentation: data.presentation, measureLines: options.measureLines });
    expect(scene.edges.find(edge => edge.occurrence === occurrence.id)!.markers).toContain('data-erd-marker=');
  });
  it('should hold planned pills at the DESIGN-r2 §3.1 floor at the plan scale in grid mode', () => {
    // Grid mode (§3.2): the plan owns the scale (`fit.zoom`), the host applies
    // no second shrink, and pill text is 12 world units — at the 2/3 floor
    // that is exactly the 8 CSS px hard minimum. Phone panels are lot L6.
    const data = convertEngramErdScene(ANON_ERD_SCENE);
    const result = layoutMeasured(data.document, { ...options, targetWidth: 1280, presentation: data.presentation }, data.view);
    expect(result.status).toBe('laid-out');
    if (result.status !== 'laid-out') return;
    const scene = resolveScene(result, { document: data.document, presentation: data.presentation, measureLines: options.measureLines });
    expect(scene.labels.length).toBeGreaterThan(0);
    expect(scene.bounds).toBeDefined();
    for (const label of scene.labels) {
      expect(label.erdPill, label.occurrence).toBe(true);
      expect(label.leader, label.occurrence).toBeUndefined();
    }
    expect(18 * result.fit.zoom).toBeGreaterThanOrEqual(11);
    const phone = layoutMeasured(data.document, { ...options, targetWidth: 390, presentation: data.presentation }, data.view);
    expect(phone.status).toBe('laid-out');
  });
});
