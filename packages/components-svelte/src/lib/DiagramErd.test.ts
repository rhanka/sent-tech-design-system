import { readFileSync } from 'node:fs';
import { render, fireEvent, cleanup } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, it, expect, afterEach } from 'vitest';
import { convertEngramErdScene, m3ProfileRegistry, shippedExecutorBindings, type EngramErdScene } from '../../../diagram-core/dist/index.js';
import DiagramSceneFigure from './DiagramSceneFigure.svelte';
const scenes = JSON.parse(readFileSync('../diagram-core/tests/fixtures/erd/ERD-SCENES.json', 'utf8')).ontologies as EngramErdScene[];
afterEach(cleanup);
describe('ERD Svelte host', () => {
  for (const source of scenes)
    it('should render and expose every field and relation in ' + source.id, async () => {
      const data = convertEngramErdScene(source);
      const mounted = render(DiagramSceneFigure, { ...data, registry: m3ProfileRegistry, bindings: shippedExecutorBindings, title: source.id });
      await tick();
      const root = mounted.container;
      expect(root.querySelector('[data-scene-refused]')).toBeNull();
      expect(root.querySelectorAll('[data-scene-kind="erd"]')).toHaveLength(source.classes.length);
      // Detail levels (§4.2): the card paints the rows its frame holds and
      // summarises the rest; the annex below exposes every field (asserted next).
      const totalFields = source.classes.reduce((n, c) => n + c.fields.length, 0);
      const paintedFields = root.querySelectorAll('[data-erd-field]').length;
      expect(paintedFields).toBeGreaterThan(0);
      expect(paintedFields).toBeLessThanOrEqual(totalFields);
      expect(root.querySelectorAll('[data-scene-edge]')).toHaveLength(source.relations.length);
      expect(root.querySelectorAll('[data-erd-marker]')).toHaveLength(2 * source.relations.length);
      expect(root.querySelectorAll('[data-erd-table-field]')).toHaveLength(Object.keys(data.document.ports).length);
      expect(root.querySelectorAll('[data-erd-table-relation]')).toHaveLength(source.relations.length);
      const button = root.querySelector<HTMLButtonElement>('.st-diagramErd-toggle')!;
      const node = button.parentElement!, fields = node.querySelectorAll('[data-erd-field]').length;
      await fireEvent.click(button);
      await tick();
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(node.querySelectorAll('[data-erd-field]')).toHaveLength(0);
      expect(root.querySelectorAll('[data-scene-edge]')).toHaveLength(source.relations.length);
      expect(root.ownerDocument.activeElement).toBe(button);
      await fireEvent.click(button);
      await tick();
      expect(node.querySelectorAll('[data-erd-field]')).toHaveLength(fields);
      // archi@1 plans in ~7.5 s at its dense 55-relationship grid (§6.7), and
      // this test lays it out three times (mount, fold, unfold).
    }, source.id === 'diagram:archi@1' ? 120_000 : undefined);
});

describe('ERD Svelte host, phone panels (DESIGN-r2 §9)', () => {
  const scene = scenes.find(candidate => candidate.id === 'engram:engram-spec@1')!;
  // Cards a phone plan paints, mirrored from the fixture alone (§9.1 ownership,
  // §9.4 strips): the owner of a strip is the endpoint with more incident ends
  // (ties go to the target), a panel paints one focus card per strip it owns —
  // three relationships mean three focus cards — and a strip whose ends belong
  // to different entities adds one reference card. An entity owning no strip
  // still gets its single card.
  const phoneCards = (source: EngramErdScene): number => {
    const incident = new Map<string, number>();
    for (const relation of source.relations)
      for (const end of [relation.from, relation.to]) incident.set(end.class, (incident.get(end.class) ?? 0) + 1);
    const ownerOf = (relation: EngramErdScene['relations'][number]): string => {
      const from = relation.from.class, to = relation.to.class;
      if (from === to) return from;
      return (incident.get(from) ?? 0) > (incident.get(to) ?? 0) ? from : to;
    };
    const owned = new Map<string, number>();
    for (const relation of source.relations) owned.set(ownerOf(relation), (owned.get(ownerOf(relation)) ?? 0) + 1);
    const panels = [...owned.keys(), ...source.classes.map(entity => entity.name).filter(entity => !owned.has(entity))];
    const focus = panels.reduce((total, entity) => total + Math.max(1, owned.get(entity) ?? 0), 0);
    return focus + source.relations.filter(relation => relation.from.class !== relation.to.class).length;
  };
  for (const width of [340, 360, 390, 412])
    it('should never scroll the drawing sideways at ' + width + ' px', async () => {
      const data = convertEngramErdScene(scene);
      const mounted = render(DiagramSceneFigure, { ...data, registry: m3ProfileRegistry, bindings: shippedExecutorBindings, targetWidth: width, title: scene.id });
      await tick();
      const root = mounted.container;
      expect(root.querySelector('[data-scene-refused]')).toBeNull();
      const extent = root.querySelector<HTMLElement>('.st-diagramSceneFigure-extent')!;
      const contentWidth = Number.parseFloat(extent.style.width);
      // The rendered overflow, not a plan flag: the drawing's own extent is the
      // width the host would have to scroll, and it stays inside the viewport.
      expect(contentWidth).toBeLessThanOrEqual(width);
      // §9.4: every strip starts on the edge of its own card, so the drawing
      // carries one card per strip plus one reference card per cross-entity
      // strip. Derived from the fixture, not read back from the plan.
      expect(root.querySelectorAll('[data-scene-kind="erd"]')).toHaveLength(phoneCards(scene));
    });

  for (const width of [320, 360, 390, 412, 430, 480, 560, 631])
    it('should mark narrow phone target, keep portrait frame, restack in one column, and avoid bare ellipsis at ' + width + ' px (L6)', async () => {
      const data = convertEngramErdScene(scene);
      const mounted = render(DiagramSceneFigure, { ...data, registry: m3ProfileRegistry, bindings: shippedExecutorBindings, targetWidth: width, title: scene.id });
      await tick();
      const figure = mounted.container.querySelector('figure.st-diagramSceneFigure')!;
      expect(figure.getAttribute('data-layout-target')).toBe('narrow');
      const viewport = figure.querySelector<HTMLElement>('.st-diagramSceneFigure-viewport')!;
      expect(Number.parseFloat(viewport.style.aspectRatio)).toBeCloseTo(9 / 16, 4);
      expect(Number(figure.getAttribute('data-zoom'))).toBe(1);
      const cards = [...figure.querySelectorAll<HTMLElement>('[data-scene-kind="erd"]')];
      expect(new Set(cards.map(card => card.style.left)).size).toBe(1);
      const types = [...figure.querySelectorAll('[data-erd-type]')];
      expect(new Set(types.map(type => type.getAttribute('font-size')))).toEqual(new Set(['12px']));
      const names = [...figure.querySelectorAll('[data-erd-name]')];
      expect(names.some(node => node.textContent === '…')).toBe(false);
      // Wrapped camelCase fields paint multiple text lines at >= 11 px.
      const multiLine = [...figure.querySelectorAll('[data-erd-field]')].filter(field => field.querySelectorAll('[data-erd-name]').length > 1);
      expect(multiLine.length).toBeGreaterThan(0);
      for (const nameEl of names) {
        const raw = nameEl.getAttribute('font-size') ?? '18px';
        const match = raw.match(/([0-9.]+)px/);
        const size = Number.parseFloat(match?.[1] ?? raw);
        expect(size).toBeGreaterThanOrEqual(11);
      }
    });

  it('should leave desktop 1440 free of narrow layout target', async () => {
    const data = convertEngramErdScene(scene);
    const mounted = render(DiagramSceneFigure, { ...data, registry: m3ProfileRegistry, bindings: shippedExecutorBindings, targetWidth: 1440, title: scene.id });
    await tick();
    const figure = mounted.container.querySelector('figure.st-diagramSceneFigure')!;
    expect(figure.getAttribute('data-layout-target')).toBeNull();
  });
});

describe('ERD Svelte host, planned pills (DESIGN-r2 §8.1)', () => {
  it('should paint the planned pill box with the planned typography', async () => {
    const source = scenes.find(candidate => candidate.id === 'engram:engram-spec@1')!;
    const data = convertEngramErdScene(source);
    const mounted = render(DiagramSceneFigure, { ...data, registry: m3ProfileRegistry, bindings: shippedExecutorBindings, title: source.id });
    await tick();
    const pills = [...mounted.container.querySelectorAll<HTMLElement>('[data-erd-pill]')];
    expect(pills).toHaveLength(source.relations.length);
    for (const pill of pills) {
      // The grid uses the ordinary scene label type, 18 on 22 world units
      // (docs/diagram-dossier-preset.md, "Edge labels"), and the plan reserves
      // exactly its lines plus the 4 px paddings, inside the 192-unit cap.
      // Only phone panels keep the compact 12 on 16 type.
      const lines = pill.querySelectorAll('span').length;
      expect(lines).toBeGreaterThan(0);
      expect(Number.parseFloat(pill.style.height)).toBeCloseTo(lines * 22 + 8, 6);
      expect(Number.parseFloat(pill.style.width)).toBeLessThanOrEqual(192);
      // Painted, not just planned: the host carries the plan typography inline,
      // so it paints the same pill as the SVG path whatever the stylesheet does.
      expect(pill.style.fontSize).toBe('18px');
      expect(pill.style.lineHeight).toBe('22px');
      expect(pill.style.paddingTop).toBe('4px');
      expect(pill.style.paddingLeft).toBe('8px');
      expect(pill.style.borderRadius).toBe('999px');
      expect(pill.style.boxSizing).toBe('border-box');
    }
  });
});
