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
    });
});

describe('ERD Svelte host, phone panels (DESIGN-r2 §9)', () => {
  const scene = scenes.find(candidate => candidate.id === 'engram:engram-spec@1')!;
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
      // §9.4: a strip repeats the remote entity as a reference card, so a phone
      // drawing carries one card per entity plus one per relationship whose two
      // ends belong to different entities. Derived from the fixture, not the plan.
      expect(root.querySelectorAll('[data-scene-kind="erd"]'))
        .toHaveLength(scene.classes.length + scene.relations.filter(relation => relation.from.class !== relation.to.class).length);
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
      // The host owns the typography, the plan owns the box: three lines at 16
      // plus the 4 px paddings, inside the planned 192-unit cap.
      const lines = pill.querySelectorAll('span').length;
      expect(lines).toBeGreaterThan(0);
      expect(Number.parseFloat(pill.style.height)).toBeCloseTo(lines * 16 + 8, 6);
      expect(Number.parseFloat(pill.style.width)).toBeLessThanOrEqual(192);
      // Painted, not just planned: the host carries the plan typography inline,
      // so it paints the same pill as the SVG path whatever the stylesheet does.
      expect(pill.style.fontSize).toBe('12px');
      expect(pill.style.lineHeight).toBe('16px');
      expect(pill.style.paddingTop).toBe('4px');
      expect(pill.style.paddingLeft).toBe('8px');
      expect(pill.style.borderRadius).toBe('999px');
      expect(pill.style.boxSizing).toBe('border-box');
    }
  });
});
