import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import SvelteScene from '../../components-svelte/src/lib/DiagramSceneFigure.svelte';
import VueScene from './DiagramSceneFigure.vue';
import { hCondInput } from '../../diagram-canvas/tests/layout/dc2a/h-cond.js';
import { CARD_GEOMETRY, layoutZone, projectZoneProps, defaultCardMeasure, sceneCardMeasure } from '@sentropic/diagram-canvas/diagramCardModel';

const fontMetrics = JSON.parse(readFileSync(new URL('../../diagram-canvas/tests/layout/dc2a/fixtures/h-cond/probe-font-metrics.json', import.meta.url).pathname.replace(/^\/@fs(?=\/)/, ''), 'utf8'));
function probeInput(name: 'architecture' | 'ontology', folded: boolean) {
  const input = hCondInput(name, folded);
  return { ...input, measureLines: Object.assign((request: Parameters<typeof input.measureLines>[0]) => {
    const recorded = fontMetrics.labelWidths[request.text] as number | undefined;
    const layout = input.measureLines(request);
    return request.role === 'edge-label'
      ? recorded !== undefined ? { lines: [request.text], width: recorded, height: 24, overflow: false }
        : { ...layout, height: layout.lines.length * 24 }
      : layout;
  }, { version: 'h-cond-probe-noto-sans-18-line24-v1' }) };
}
const records: Record<string, unknown>[] = [];
afterAll(() => { if (process.env.DC2A_PROBE_REPORT) writeFileSync(process.env.DC2A_PROBE_REPORT, JSON.stringify(records, null, 2) + '\n'); });

const hosts = [
  { name: 'Svelte', async mount(props: Record<string, unknown>) {
    const view = render(SvelteScene, props as never); await tick();
    return { element: view.container, flush: tick, dispose: () => view.unmount() };
  } },
  { name: 'Vue', async mount(props: Record<string, unknown>) {
    const view = mount(VueScene, { props: props as never }); await nextTick();
    return { element: view.element, flush: nextTick, dispose: () => view.unmount() };
  } },
];
const f64 = new Float64Array(1);
const i64 = new BigInt64Array(f64.buffer);
function ulpDistance(a: number, b: number): bigint {
  f64[0] = a;
  const ia = i64[0]!;
  f64[0] = b;
  const ib = i64[0]!;
  const ua = ia < 0n ? 0x8000_0000_0000_0000n - ia : ia;
  const ub = ib < 0n ? 0x8000_0000_0000_0000n - ib : ib;
  return ua >= ub ? ua - ub : ub - ua;
}

const rect = (el: HTMLElement) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top), width: parseFloat(el.style.width), height: parseFloat(el.style.height) });
const intersection = (a: ReturnType<typeof rect>, b: ReturnType<typeof rect>) => ({
  width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
  height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
});
function footerBands(element: Element, input: ReturnType<typeof probeInput>) {
  const bands: ReturnType<typeof rect>[] = [];
  for (const node of element.querySelectorAll<HTMLElement>('[data-scene-kind="zone"]')) {
    if (!node.querySelector('.st-diagramZone--expanded')) continue;
    const box = rect(node), projected = projectZoneProps(input.presentation.entities[node.dataset.sceneOccurrence!], {
      entityId: node.dataset.sceneOccurrence!, collapsed: false, width: box.width, height: box.height, toggleLabel: 'Toggle',
    });
    if (projected.kind !== 'zone') throw new Error('missing zone');
    const header = layoutZone(projected.props, sceneCardMeasure(defaultCardMeasure)).header!;
    if (header.footerRuleY !== undefined) bands.push({ x: box.x, y: box.y + header.footerRuleY - .5, width: box.width, height: box.height - header.footerRuleY + .5 });
  }
  return bands;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

for (const host of hosts) describe(`${host.name} h-cond probe regressions`, () => {
  it.each([{ width: 1440, height: 900, pans: false }, { width: 390, height: 844, pans: true }])(
    'should frame the folded ontology label and edge points left of the origin at $width px',
    async ({ width, height, pans }) => {
      const frameWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
      vi.stubGlobal('innerHeight', height);
      const view = await host.mount({ ...probeInput('ontology', true), targetWidth: 1440 });
      const viewport = view.element.querySelector<HTMLElement>('.st-diagramSceneFigure-viewport')!;
      const world = viewport.querySelector<HTMLElement>('.st-diagramSceneFigure-world')!;
      const extent = viewport.querySelector<HTMLElement>('.st-diagramSceneFigure-extent')!;
      const label = world.querySelector<HTMLElement>('[data-scene-label="occurrence:rel-ont-17"]')!;
      const edge = world.querySelector('[data-scene-edge="occurrence:rel-ont-17"]')!;
      const xOfLeftmostPoint = Math.min(...edge.getAttribute('points')!.split(' ').map(point => Number(point.split(',')[0])));
      const paintedLabel = rect(label);
      expect(label.textContent).toContain('reads');
      expect(label.textContent).toContain('writes');
      expect(paintedLabel.x).toBeLessThan(-300);
      expect(xOfLeftmostPoint).toBeLessThan(0);
      expect(paintedLabel.x).toBeLessThan(xOfLeftmostPoint);
      expect([...world.querySelectorAll<HTMLElement>('[data-scene-occurrence]')].every(node => rect(node).x >= 0)).toBe(true);
      expect(world.querySelector('polyline.st-diagramSceneFigure-edge:not([data-scene-edge])')).toBeNull();

      const [translateX, zoom] = /translate\(([-\d.e+]+)px,\s*[-\d.e+]+px\) scale\(([-\d.e+]+)\)/.exec(world.style.transform)!.slice(1).map(Number);
      const reachableRight = pans ? parseFloat(extent.style.width) : width;
      expect(translateX + paintedLabel.x * zoom).toBeGreaterThanOrEqual(1);
      expect(translateX + (paintedLabel.x + paintedLabel.width) * zoom).toBeLessThanOrEqual(reachableRight);
      expect(translateX + xOfLeftmostPoint * zoom).toBeGreaterThan(1);
      expect(viewport.dataset.pans).toBe(String(pans));
      expect(viewport.scrollLeft).toBe(0);

      const labelBoxes = () => Array.from(world.querySelectorAll<HTMLElement>('[data-scene-label]'),
        label => [label.dataset.sceneLabel, rect(label)]);
      const initialBoxes = labelBoxes();
      frameWidth.mockReturnValue(pans ? 1440 : 390);
      vi.stubGlobal('innerHeight', pans ? 900 : 844);
      window.dispatchEvent(new Event('resize'));
      await view.flush();
      expect(viewport.dataset.pans).toBe(String(!pans));
      expect(labelBoxes()).toEqual(initialBoxes);
      view.dispose();
    },
  );
  for (const name of ['architecture', 'ontology'] as const) for (const folded of [false, true]) {
    for (const size of [{ width: 1206, height: 900 }, { width: 340, height: 844 }]) {
      it(`should expose the full ${name}/${folded} slot text at ${size.width} (second probe A14)`, async () => {
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(size.width);
        vi.stubGlobal('innerHeight', size.height);
        const input = probeInput(name, folded), view = await host.mount(input);
        const cards = [...view.element.querySelectorAll<HTMLElement>('.st-diagramCard')];
        expect(cards.length).toBeGreaterThan(0);
        let truncatedLeaves = 0;
        for (const card of cards) {
          const occurrence = card.closest<HTMLElement>('[data-scene-occurrence]')!.dataset.sceneOccurrence!;
          const { form, text } = input.presentation.entities[occurrence]!;
          const expected = [text.kicker, text.title, text.body, text.detail, text.subtitle, text.footer].filter(Boolean).join('\n');
          // Compare the accessible name to the source slots, independently of
          // the tooltip/hidden description and of the ellipsised DOM lines.
          expect(card.getAttribute('aria-label'), occurrence).toBe(expected);
          if (form === 'container') {
            const title = [...card.querySelectorAll('.st-diagramCard-title')].map((line) => line.textContent).join('');
            expect(title.replace(/\s+/g, ''), occurrence).toBe(text.title!.replace(/\s+/g, ''));
          } else if (card.dataset.cardOverflow !== undefined) {
            // hf-narrow r7 (design §2): on the phone a leaf keeps its title on
            // two lines and marks the rest with `…`; the full text stays in the
            // accessible name asserted just above, and the cap is the contract.
            truncatedLeaves++;
            expect(card.querySelectorAll('.st-diagramCard-title').length, occurrence).toBeLessThanOrEqual(2);
          }
        }
        // A truncated leaf is a defect on the wide frame only: at 340 the phone
        // anatomy caps the title by design, line by line, above.
        if (size.width !== 340 && !folded) expect(truncatedLeaves).toBeGreaterThan(0);
        view.dispose();
      });
      it(`should clear painted ${name}/${folded} zone rules at ${size.width} (second probe rules)`, async () => {
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(size.width);
        vi.stubGlobal('innerHeight', size.height);
        const input = probeInput(name, folded), view = await host.mount(input);
        const figure = view.element.matches('figure') ? view.element as HTMLElement : view.element.querySelector<HTMLElement>('figure')!;
        const zoom = Number(figure.dataset.zoom);
        const labels = [...view.element.querySelectorAll<HTMLElement>('[data-scene-label]')];
        let checked = 0;
        for (const node of view.element.querySelectorAll<HTMLElement>('[data-scene-kind="zone"]')) {
          if (!node.querySelector('.st-diagramZone--expanded')) continue;
          const box = rect(node);
          const projected = projectZoneProps(input.presentation.entities[node.dataset.sceneOccurrence!], {
            entityId: node.dataset.sceneOccurrence!, collapsed: false, width: box.width, height: box.height, toggleLabel: 'Toggle',
          });
          if (projected.kind !== 'zone') throw new Error('missing zone');
          const header = layoutZone(projected.props, sceneCardMeasure(defaultCardMeasure)).header!;
          for (const y of [header.ruleY, header.footerRuleY]) {
            if (y === undefined) continue;
            // The probe measured a 1 CSS px non-scaling rule. Include its
            // full painted thickness plus one CSS px of label clearance.
            const half = 1.5 / zoom;
            const rule = { x: box.x, y: box.y + y + .5 - half, width: box.width, height: 2 * half };
            for (const label of labels) {
              const overlap = intersection(rect(label), rule);
              expect(overlap.width > .1 && overlap.height > .1,
                `${label.dataset.sceneLabel} / ${node.dataset.sceneOccurrence} rule ${y}: ${overlap.width} × ${overlap.height}`).toBe(false);
              checked++;
            }
          }
        }
        if (!folded) expect(checked).toBeGreaterThan(0);
        view.dispose();
      });
      it(`should hold readable screen gaps in ${name}/${folded} at ${size.width === 340 ? 390 : 1440} including the probe frame (second probe scale)`, async () => {
        const frameWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(size.width);
        vi.stubGlobal('innerHeight', size.height);
        const input = probeInput(name, folded), view = await host.mount(input);
        const figure = view.element.matches('figure') ? view.element as HTMLElement : view.element.querySelector<HTMLElement>('figure')!;
        const viewport = view.element.querySelector<HTMLElement>('.st-diagramSceneFigure-viewport')!;
        const fitButton = [...view.element.querySelectorAll('button')].find(el => el.textContent?.trim() === 'Fit')!;
        expect(Number(figure.dataset.zoom), 'initial scale').toBeGreaterThanOrEqual(.30);
        fitButton.click(); await view.flush();
        viewport.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true })); await view.flush();
        expect(Number(figure.dataset.zoom), 'zoom-out scale').toBeGreaterThanOrEqual(.30);
        fitButton.click(); await view.flush();
        const zoom = Number(figure.dataset.zoom);
        expect(zoom, 'absolute display scale').toBeGreaterThanOrEqual(.30);
        const nodes = [...view.element.querySelectorAll<HTMLElement>('[data-scene-occurrence]')];
        const parent = (id: string) => input.view.groups[input.view.entityOccurrences[id]?.group ?? '']?.occurrence;
        let checked = 0, minHorizontalGap = Infinity, minVerticalGap = Infinity;
        for (const [i, a] of nodes.entries()) for (const b of nodes.slice(i + 1)) {
          if (parent(a.dataset.sceneOccurrence!) !== parent(b.dataset.sceneOccurrence!)) continue;
          const x = rect(a), y = rect(b);
          const dx = Math.max(y.x - x.x - x.width, x.x - y.x - y.width);
          const dy = Math.max(y.y - x.y - x.height, x.y - y.y - y.height);
          if (dx > 0 && dy <= 0) { expect(dx * zoom).toBeGreaterThanOrEqual(96 * .30 - .01); minHorizontalGap = Math.min(minHorizontalGap, dx); checked++; }
          if (dy > 0 && dx <= 0) { expect(dy * zoom).toBeGreaterThanOrEqual(72 * .30 - .01); minVerticalGap = Math.min(minVerticalGap, dy); checked++; }
        }
        expect(checked).toBeGreaterThan(0);
        // Also exercise literal 390/1440 px frames, beyond the probe's
        // 340/1206 px content frames within those page widths.
        frameWidth.mockReturnValue(size.width === 340 ? 390 : 1440);
        window.dispatchEvent(new Event('resize')); await view.flush();
        fitButton.click(); await view.flush();
        const resizedZoom = Number(figure.dataset.zoom);
        expect(resizedZoom).toBeGreaterThanOrEqual(.30);
        expect(minVerticalGap * resizedZoom).toBeGreaterThanOrEqual(72 * .30 - .01);
        expect(minHorizontalGap * resizedZoom).toBeGreaterThanOrEqual(96 * .30 - .01);
        view.dispose();
      });
      it(`should retain all painted ${name}/${folded} content after Fit at ${size.width} (probe defect 1)`, async () => {
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(size.width);
        vi.stubGlobal('innerHeight', size.height);
        const input = probeInput(name, folded), view = await host.mount(input);
        const button = [...view.element.querySelectorAll('button')].find(el => el.textContent?.trim() === 'Fit')!;
        button.click(); await view.flush();
        const zoom = Number((view.element.matches('figure') ? view.element as HTMLElement : view.element.querySelector<HTMLElement>('figure')!).dataset.zoom);
        const viewport = view.element.querySelector<HTMLElement>('.st-diagramSceneFigure-viewport')!;
        const height = parseFloat(viewport.style.height);
        // Probe union, in diagram units; jsdom has no layout. Read mounted geometry
        // and add the camera's one-pixel paint inset on each side.
        const boxes = [...view.element.querySelectorAll<HTMLElement>('[data-scene-occurrence],[data-scene-label]')].map(rect);
        // Routes are part of the probe's union too, including segments that
        // lie outside the node bbox. Markers dock inside endpoint cards.
        for (const edge of view.element.querySelectorAll('[data-scene-edge]')) for (const point of edge.getAttribute('points')!.split(' ')) {
          const [x, y] = point.split(',').map(Number); boxes.push({ x, y, width: 0, height: 0 });
        }
        const left = Math.min(...boxes.map(r => r.x));
        const top = Math.min(...boxes.map(r => r.y));
        const right = Math.max(...boxes.map(r => r.x + r.width));
        const bottom = Math.max(...boxes.map(r => r.y + r.height));
        const overflowX = (right - left) * zoom + 2 > size.width + .5;
        const overflowY = (bottom - top) * zoom + 2 > height + .5;
        expect(viewport.dataset.pans).toBe(String(overflowX || overflowY));
        // hf-narrow r7 (design §4 and §7): on the phone the camera fits the
        // width at the readable floor and pans the vertical overflow; shrinking
        // the drawing to 0.30 to swallow that overflow is what §7 forbids.
        if (overflowX || overflowY) expect(zoom).toBeGreaterThanOrEqual(.30);
        const extent = view.element.querySelector<HTMLElement>('.st-diagramSceneFigure-extent')!;
        expect((right - left) * zoom).toBeLessThanOrEqual(Math.max(size.width, parseFloat(extent.style.width)) + .5);
        expect((bottom - top) * zoom).toBeLessThanOrEqual(Math.max(height, parseFloat(extent.style.height)) + .5);
        const transform = view.element.querySelector<HTMLElement>('.st-diagramSceneFigure-world')!.style.transform;
        const [tx, ty] = /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)/.exec(transform)!.slice(1).map(Number);
        const margins = { left: tx + left * zoom, top: ty + top * zoom,
          right: Math.max(size.width, parseFloat(extent.style.width)) - tx - right * zoom,
          bottom: Math.max(height, parseFloat(extent.style.height)) - ty - bottom * zoom };
        for (const margin of Object.values(margins)) expect(margin).toBeGreaterThanOrEqual(-.01);
        if (!overflowX) { expect(margins.left).toBeGreaterThanOrEqual(.75); expect(margins.right).toBeGreaterThanOrEqual(.75); }
        if (!overflowY) { expect(margins.top).toBeGreaterThanOrEqual(.75); expect(margins.bottom).toBeGreaterThanOrEqual(.75); }
        const nodes = [...view.element.querySelectorAll<HTMLElement>('[data-scene-occurrence]')];
        const cards = [...view.element.querySelectorAll<HTMLElement>('.st-diagramCard')];
        let fixedCards = 0;
        for (const card of cards) {
          const node = card.closest<HTMLElement>('[data-scene-occurrence]')!;
          const box = rect(node);
          if (node.dataset.sceneKind === 'card') {
            expect(parseFloat(card.style.height)).toBe(box.height);
            if (size.width === 340) {
              // hf-narrow r7 (design §2): on the phone the card is measured at the
              // width the pair afforded and paints exactly the box the scene sized
              // for it; the 460 anatomy width is the wide, pinned box, not a phone
              // contract, and a slot that does not fit is marked (`data-card-overflow`)
              // instead of escaping the card.
              expect(box.width).toBeGreaterThan(0);
              expect(box.width).toBeLessThanOrEqual(CARD_GEOMETRY.width);
              expect(box.height).toBeGreaterThan(0);
            } else {
              expect(box.height).toBe(CARD_GEOMETRY.height);
              expect(box.width).toBe(CARD_GEOMETRY.width);
            }
            fixedCards++;
          } else {
            expect(parseFloat(card.style.height)).toBe(box.height);
            expect(parseFloat(card.style.width || String(CARD_GEOMETRY.width))).toBe(box.width);
          }
          const description = card.querySelector('[hidden]')!.textContent!;
          expect(card.getAttribute('title')).toBe(description);
          expect(card.getAttribute('aria-describedby')).toBe(card.querySelector('[hidden]')!.id);
        }
        const labels = [...view.element.querySelectorAll<HTMLElement>('[data-scene-label]')];
        const bands = footerBands(view.element, input);
        let footerCollisions = 0;
        for (const label of labels) for (const band of bands) {
          const overlap = intersection(rect(label), band); if (overlap.width > .1 && overlap.height > .1) footerCollisions++;
        }
        expect(footerCollisions).toBe(0);
        let labelCardCollisions = 0, labelLabelCollisions = 0, textSpills = 0;
        for (const label of labels) for (const card of cards) {
          const overlap = intersection(rect(label), rect(card.closest<HTMLElement>('[data-scene-occurrence]')!));
          if (overlap.width > .1 && overlap.height > .1) labelCardCollisions++;
        }
        for (let i = 0; i < labels.length; i++) for (const other of labels.slice(i + 1)) {
          const overlap = intersection(rect(labels[i]!), rect(other));
          if (overlap.width > .1 && overlap.height > .1) labelLabelCollisions++;
        }
        const measure = sceneCardMeasure(defaultCardMeasure);
        for (const card of cards) {
          const { width: cardWidth } = rect(card.closest<HTMLElement>('[data-scene-occurrence]')!);
          const footerWidth = cardWidth - CARD_GEOMETRY.borderWidth - CARD_GEOMETRY.padding - CARD_GEOMETRY.headerInset;
          const headerWidth = parseFloat(card.querySelector<HTMLElement>('.st-diagramCardHeader-text')!.style.width);
          const bodyWidth = parseFloat(card.querySelector<HTMLElement>('.st-diagramCard-body')!.style.width);
          expect(Number.isFinite(headerWidth) && Number.isFinite(bodyWidth)).toBe(true);
          for (const [selector, role, width] of [
            ['.st-diagramCard-kicker', 'kicker', headerWidth], ['.st-diagramCard-title', 'title', headerWidth],
            ['.st-diagramCard-line,.st-diagramCard-detail', 'body', bodyWidth], ['.st-diagramCard-footerLine', 'footer', footerWidth],
          ] as const) for (const line of card.querySelectorAll<HTMLElement>(selector)) {
            if (measure(line.textContent!, role, Number.MAX_SAFE_INTEGER, 1).lineWidths![0]! > width + .1) textSpills++;
            expect(parseFloat(line.style.height)).toBe(parseFloat(line.style.lineHeight));
          }
        }
        expect({ labelCardCollisions, labelLabelCollisions, textSpills }).toEqual({ labelCardCollisions: 0, labelLabelCollisions: 0, textSpills: 0 });
        // hf-narrow L6d: the painter re-prices the edge labels to the 10 px floor
        // before it fits the frame, so the frozen 24 px line is the authored one,
        // not the one this scene paints. The frame publishes the resolved line
        // height it laid the boxes out with; every box must hold all its lines at
        // that height, and never below the authored 24.
        const publishedStyle = view.element.querySelector<HTMLElement>('[style*="--st-diagram-label-line-height"]')!.getAttribute('style') ?? '';
        const labelLineHeight = Number(
          (/--st-diagram-overview-edge-label-line-height:\s*([\d.]+)px/.exec(publishedStyle)
            ?? /--st-diagram-label-line-height:\s*([\d.]+)px/.exec(publishedStyle))?.[1],
        );
        expect(Number.isFinite(labelLineHeight) && labelLineHeight >= 24).toBe(true);
        for (const label of labels) {
          const groups = label.querySelectorAll('[data-bundle-relation]');
          const count = groups.length === 0 ? label.querySelectorAll(':scope > span').length
            : 1 + label.querySelectorAll('[data-bundle-relation] div > span').length;
          const actualHeight = rect(label).height;
          const expectedHeight = count * labelLineHeight + (groups.length === 0 ? 0 : 8 * (groups.length + 1));
          expect(Number.isFinite(actualHeight) && Number.isFinite(expectedHeight) && ulpDistance(actualHeight, expectedHeight) <= 1n).toBe(true);
        }
        const parent = (id: string) => input.view.groups[input.view.entityOccurrences[id]?.group ?? '']?.occurrence;
        let minGap = Infinity, minVerticalScreenGap = Infinity, minHorizontalScreenGap = Infinity;
        for (let i = 0; i < nodes.length; i++) for (const b of nodes.slice(i + 1)) {
          const a = nodes[i]!; if (parent(a.dataset.sceneOccurrence!) !== parent(b.dataset.sceneOccurrence!)) continue;
          const x = rect(a), y = rect(b);
          const dx = Math.max(x.x - y.x - y.width, y.x - x.x - x.width);
          const dy = Math.max(x.y - y.y - y.height, y.y - x.y - x.height);
          if (dx > 0 && dy <= 0) minHorizontalScreenGap = Math.min(minHorizontalScreenGap, dx * zoom);
          if (dy > 0 && dx <= 0) minVerticalScreenGap = Math.min(minVerticalScreenGap, dy * zoom);
          minGap = Math.min(minGap, Math.hypot(Math.max(0, x.x - y.x - y.width, y.x - x.x - x.width), Math.max(0, x.y - y.y - y.height, y.y - x.y - x.height)));
        }
        expect(minGap).toBeGreaterThanOrEqual(72 - .01);
        const icons = nodes.filter(node => node.querySelector('[data-diagram-icon]')).length;
        expect(icons).toBe(nodes.length);
        const fallback = view.element.querySelector('.st-diagramSceneFigure-fallback')!.textContent!.replace(/\s+/g, '');
        for (const node of nodes) for (const value of Object.values(input.presentation.entities[node.dataset.sceneOccurrence!]!.text)) {
          expect(fallback).toContain(value!.replace(/\s+/g, ''));
        }
        records.push({ host: host.name, view: name + '/' + (folded ? 'folded' : 'unfolded'), browserWidth: size.width === 340 ? 390 : 1440, viewportWidth: size.width,
          viewportHeight: height, zoom, bboxWidth: right - left, bboxHeight: bottom - top, margins, cards: cards.length,
          fixedCards, labels: labels.length, footerBands: bands.length, footerCollisions, labelCardCollisions,
          labelLabelCollisions, textSpills, minGap, minVerticalScreenGap, minHorizontalScreenGap,
          pans: viewport.dataset.pans === 'true', fullAccessibleCards: cards.filter(card => card.getAttribute('aria-label') === card.getAttribute('title')).length,
          icons, nodes: nodes.length });
        view.dispose();
      });
    }
    it(`should keep ${name}/${folded} labels clear of every footer band and rule (probe defect 2)`, async () => {
      const input = probeInput(name, folded);
      const view = await host.mount(input);
      const labels = [...view.element.querySelectorAll<HTMLElement>('[data-scene-label]')];
      let checked = 0;
      for (const node of view.element.querySelectorAll<HTMLElement>('[data-scene-kind="zone"]')) {
        if (!node.querySelector('.st-diagramZone--expanded')) continue;
        const box = rect(node);
        const presentation = input.presentation.entities[node.dataset.sceneOccurrence!]!;
        const projected = projectZoneProps(presentation, { entityId: node.dataset.sceneOccurrence!, collapsed: false, width: box.width, height: box.height, toggleLabel: 'Toggle' });
        if (projected.kind !== 'zone') throw new Error('missing zone');
        const header = layoutZone(projected.props, sceneCardMeasure(defaultCardMeasure)).header!;
        if (header.footerRuleY === undefined) continue;
        const band = { x: box.x, y: box.y + header.footerRuleY - .5, width: box.width, height: box.height - header.footerRuleY + .5 };
        for (const label of labels) {
          const overlap = intersection(rect(label), band);
          expect(overlap.width > .1 && overlap.height > .1, `${label.dataset.sceneLabel} / ${node.dataset.sceneOccurrence}: ${overlap.width} × ${overlap.height}`).toBe(false);
          checked++;
        }
      }
      if (!folded) expect(checked).toBeGreaterThan(0);
      view.dispose();
    });
  }
});
