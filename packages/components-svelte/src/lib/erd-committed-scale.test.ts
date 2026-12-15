import { readFileSync } from 'node:fs';
import { render, cleanup } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, it, expect, afterEach } from 'vitest';
import { type LayoutResult } from '@sentropic/diagram-canvas';
import { convertEngramErdScene, m3ProfileRegistry, shippedExecutorBindings, type EngramErdScene } from '../../../diagram-core/dist/index.js';
import DiagramSceneFigure from './DiagramSceneFigure.svelte';

// §6.1/§9: a plan commits the scale it routed at (`fit.erdScale`). The host must
// open the camera there, keep its range only ever widened — the committed scale
// may sit above the width-derived display cap — and return to it on reset.
const scenes = JSON.parse(readFileSync('../diagram-core/tests/fixtures/erd/ERD-SCENES.json', 'utf8')).ontologies as EngramErdScene[];
afterEach(cleanup);

async function mountAt(id: string, targetWidth: number, extra: Record<string, unknown> = {}) {
  const source = scenes.find(scene => scene.id === id);
  if (source === undefined) throw new Error('missing fixture ' + id);
  const layouts: LayoutResult[] = [];
  const mounted = render(DiagramSceneFigure, {
    ...convertEngramErdScene(source), registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
    targetWidth, title: id, onLayout: (layout: LayoutResult) => layouts.push(layout), ...extra,
  });
  await tick();
  await tick();
  const committed = layouts.at(-1);
  if (committed?.status !== 'laid-out') throw new Error('no layout for ' + id);
  return { mounted, erdScale: committed.fit.erdScale };
}

/**
 * Every case here mounts a whole `DiagramSceneFigure` and waits two ticks for
 * the plan to commit, so the per-case budget is the ERD layout, not an assertion.
 * Measured on an idle machine (Node 22, `--maxWorkers=2`): `diagram:archi@1` at
 * 992 px costs ~7.8 s per case, its 380 px twin ~0.6 s, the engram scene ~2.2 s.
 * The package default (20 s) sits only ~2.5x above the measured worst case, and
 * a loaded CI shard crossed it with no related change (PR #452, shard 2, on a
 * branch that does not touch the ERD renderer). 60 s keeps ~7x headroom over the
 * measured worst case while a real hang still fails.
 */
const MOUNT_BUDGET = 60_000;

describe('ERD Svelte host, committed camera scale (§6.1/§9)', () => {
  for (const id of ['engram:engram-spec@1', 'diagram:archi@1'])
    for (const width of [992, 380])
      it('should open at the plan scale, never a rescale of the painted bounds, for ' + id + ' at ' + width + ' px', async () => {
        const { mounted, erdScale } = await mountAt(id, width);
        expect(erdScale).toBeGreaterThan(0);
        const camera = mounted.component.getCamera();
        // The negative control: a host that ignores the committed scale opens at
        // the fit of the painted bounds (0.3 at these widths), not at the plan scale.
        expect(camera.zoom).toBeCloseTo(erdScale!, 12);
        // Widened, never narrowed: the committed scale is allowed above the
        // display cap, and the floor still lets the reader zoom out below it.
        expect(camera.maxZoom).toBeGreaterThanOrEqual(erdScale! - 1e-9);
        expect(camera.minZoom).toBeLessThan(erdScale!);
      }, MOUNT_BUDGET);

  // A document carrying explicit flows keeps the same committed scale: the ERD
  // renderer is shared, only the host that wraps it changes.
  for (const width of [992, 380])
    it('should open at the plan scale when the document carries explicit flows at ' + width + ' px', async () => {
      const { mounted, erdScale } = await mountAt('engram:engram-spec@1', width, { flows: {} });
      expect(erdScale).toBeGreaterThan(0);
      const camera = mounted.component.getCamera();
      expect(camera.zoom).toBeCloseTo(erdScale!, 12);
      expect(camera.maxZoom).toBeGreaterThanOrEqual(erdScale! - 1e-9);
    }, MOUNT_BUDGET);

  for (const id of ['engram:engram-spec@1', 'diagram:archi@1'])
    for (const width of [992, 380])
      it('should zoom out below the plan scale and reset back to it for ' + id + ' at ' + width + ' px', async () => {
        const { mounted, erdScale } = await mountAt(id, width);
        mounted.component.zoomOut();
        await tick();
        const zoomedOut = mounted.component.getCamera();
        expect(zoomedOut.zoom).toBeLessThan(erdScale!);
        expect(zoomedOut.zoom).toBeGreaterThanOrEqual(zoomedOut.minZoom);
        mounted.component.fitToFrame();
        await tick();
        expect(mounted.component.getCamera().zoom).toBeCloseTo(erdScale!, 12);
      }, MOUNT_BUDGET);

  // A manual request is honoured whatever its value. Asking for the fit zoom is
  // a request like any other: a host that drops it falls back to the committed
  // ERD scale and paints the reader's zoom away. Only a reset returns to the
  // committed scale, which is the negative control below.
  for (const width of [992, 380])
    it('should honour a zoom request that lands on the fit zoom at ' + width + ' px', async () => {
      const { mounted, erdScale } = await mountAt('engram:engram-spec@1', width);
      const fitZoom = mounted.component.getCamera().fitZoom;
      expect(fitZoom).not.toBeCloseTo(erdScale!, 12);
      mounted.component.setZoom(fitZoom);
      await tick();
      expect(mounted.component.getCamera().zoom).toBeCloseTo(fitZoom, 12);
      mounted.component.fitToFrame();
      await tick();
      expect(mounted.component.getCamera().zoom).toBeCloseTo(erdScale!, 12);
    }, MOUNT_BUDGET);
});
