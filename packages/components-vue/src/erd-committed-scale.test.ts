import { readFileSync } from 'node:fs';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, it, expect } from 'vitest';
import { type LayoutResult } from '@sentropic/diagram-canvas';
import { convertEngramErdScene, m3ProfileRegistry, shippedExecutorBindings, type EngramErdScene } from '../../diagram-core/dist/index.js';
import DiagramSceneFigure from './DiagramSceneFigure.vue';

// §6.1/§9: a plan commits the scale it routed at (`fit.erdScale`). The host must
// open the camera there, keep its range only ever widened — the committed scale
// may sit above the width-derived display cap — and return to it on reset.
const scenes = JSON.parse(readFileSync('../diagram-core/tests/fixtures/erd/ERD-SCENES.json', 'utf8')).ontologies as EngramErdScene[];

async function mountAt(id: string, targetWidth: number, extra: Record<string, unknown> = {}) {
  const source = scenes.find(scene => scene.id === id);
  if (source === undefined) throw new Error('missing fixture ' + id);
  const layouts: LayoutResult[] = [];
  const wrapper = mount(DiagramSceneFigure, {
    props: {
      ...convertEngramErdScene(source), registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
      targetWidth, title: id, onLayout: (layout: LayoutResult) => layouts.push(layout), ...extra,
    },
  });
  for (let i = 0; i < 20 && layouts.length === 0; i += 1) await nextTick();
  await nextTick();
  const committed = layouts.at(-1);
  if (committed?.status !== 'laid-out') throw new Error('no layout for ' + id);
  return { wrapper, erdScale: committed.fit.erdScale };
}

describe('ERD Vue host, committed camera scale (§6.1/§9)', () => {
  for (const id of ['engram:engram-spec@1', 'diagram:archi@1'])
    for (const width of [992, 380])
      it('should open at the plan scale, never a rescale of the painted bounds, for ' + id + ' at ' + width + ' px', async () => {
        const { wrapper, erdScale } = await mountAt(id, width);
        try {
          expect(erdScale).toBeGreaterThan(0);
          const camera = (wrapper.vm as unknown as { getCamera: () => { zoom: number; minZoom: number; maxZoom: number } }).getCamera();
          // The negative control: a host that ignores the committed scale opens
          // at the fit of the painted bounds (0.3 at these widths), not at the
          // plan scale — and clamps the display cap below it.
          expect(camera.zoom).toBeCloseTo(erdScale!, 12);
          // Widened, never narrowed: the committed scale is allowed above the
          // display cap, and the floor still lets the reader zoom out below it.
          expect(camera.maxZoom).toBeGreaterThanOrEqual(erdScale! - 1e-9);
          expect(camera.minZoom).toBeLessThan(erdScale!);
        } finally { wrapper.unmount(); }
      });

  // A document carrying explicit flows renders in the numbered host, not the
  // base one: the committed scale must land there too, or an ERD fed `flows`
  // silently falls back to the fit of its painted bounds.
  for (const width of [992, 380])
    it('should open at the plan scale on the numbered host when the document carries explicit flows at ' + width + ' px', async () => {
      const { wrapper, erdScale } = await mountAt('engram:engram-spec@1', width, { flows: {} });
      try {
        expect(erdScale).toBeGreaterThan(0);
        const camera = (wrapper.vm as unknown as { getCamera: () => { zoom: number; maxZoom: number } }).getCamera();
        expect(camera.zoom).toBeCloseTo(erdScale!, 12);
        expect(camera.maxZoom).toBeGreaterThanOrEqual(erdScale! - 1e-9);
      } finally { wrapper.unmount(); }
    });

  for (const id of ['engram:engram-spec@1', 'diagram:archi@1'])
    for (const width of [992, 380])
      it('should zoom out below the plan scale and reset back to it for ' + id + ' at ' + width + ' px', async () => {
        const { wrapper, erdScale } = await mountAt(id, width);
        const host = wrapper.vm as unknown as { getCamera: () => { zoom: number; minZoom: number }; zoomOut: () => void; fitToFrame: () => void };
        try {
          host.zoomOut();
          await nextTick();
          const zoomedOut = host.getCamera();
          expect(zoomedOut.zoom).toBeLessThan(erdScale!);
          expect(zoomedOut.zoom).toBeGreaterThanOrEqual(zoomedOut.minZoom);
          host.fitToFrame();
          await nextTick();
          expect(host.getCamera().zoom).toBeCloseTo(erdScale!, 12);
        } finally { wrapper.unmount(); }
      });

  // A manual request is honoured whatever its value. Asking for the fit zoom is
  // a request like any other: a host that drops it falls back to the committed
  // ERD scale and paints the reader's zoom away. Only a reset returns to the
  // committed scale, which is the negative control below.
  for (const width of [992, 380])
    it('should honour a zoom request that lands on the fit zoom at ' + width + ' px', async () => {
      const { wrapper, erdScale } = await mountAt('engram:engram-spec@1', width);
      const host = wrapper.vm as unknown as { getCamera: () => { zoom: number; fitZoom: number }; setZoom: (next: number) => void; fitToFrame: () => void };
      try {
        const fitZoom = host.getCamera().fitZoom;
        expect(fitZoom).not.toBeCloseTo(erdScale!, 12);
        host.setZoom(fitZoom);
        await nextTick();
        expect(host.getCamera().zoom).toBeCloseTo(fitZoom, 12);
        host.fitToFrame();
        await nextTick();
        expect(host.getCamera().zoom).toBeCloseTo(erdScale!, 12);
      } finally { wrapper.unmount(); }
    });
});
