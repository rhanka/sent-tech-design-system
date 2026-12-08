import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { convertEngramErdScene, m3ProfileRegistry, shippedExecutorBindings, type EngramErdScene } from '@sentropic/diagram-core';
import { layoutMeasured } from '../src/index.js';
import { cardLineMeasurer } from '../src/presentation/index.js';
import { renderSceneSvg } from '../src/presentation/renderSceneSvg.js';
import { DEFAULT_MAX_DISPLAY_SCALE, DEFAULT_MIN_READABLE_SCALE, FIT_PAINT_INSET } from '../src/camera.js';
import { ERD_GEOMETRY } from '../src/presentation/erd.js';

// The .erd-case.json reproduction (Focus dossier, ERD section): three tables.
// Kept verbatim (mermaid source) so the case cannot drift from the brief.
const CASE: EngramErdScene = {
  id: 'case:erdNarrowOverflow@1',
  container: 'types-schemas',
  classes: [
    {
      name: 'client',
      fields: [
        { name: 'id', type: 'uuid', pk: true, fk: null, nullable: false },
        { name: 'nom', type: 'string', pk: false, fk: null, nullable: false },
      ],
    },
    {
      name: 'commande',
      fields: [
        { name: 'id', type: 'uuid', pk: true, fk: null, nullable: false },
        { name: 'client_id', type: 'uuid', pk: false, fk: { class: 'client', field: 'id' }, nullable: false },
        { name: 'passee_le', type: 'date', pk: false, fk: null, nullable: false },
      ],
    },
    {
      name: 'ligne',
      fields: [
        { name: 'id', type: 'uuid', pk: true, fk: null, nullable: false },
        { name: 'commande_id', type: 'uuid', pk: false, fk: { class: 'commande', field: 'id' }, nullable: false },
        { name: 'quantite', type: 'int', pk: false, fk: null, nullable: false },
      ],
    },
  ],
  relations: [
    { name: 'passe', roleLabel: 'passe', from: { class: 'client', cardinality: '1' }, to: { class: 'commande', cardinality: '0..n' } },
    { name: 'contient', roleLabel: 'contient', from: { class: 'commande', cardinality: '1' }, to: { class: 'ligne', cardinality: '1..n' } },
  ],
};

const options = { registry: m3ProfileRegistry, bindings: shippedExecutorBindings, measureText: () => ({ width: 1, height: 1 }), measureLines: cardLineMeasurer(), rowPack: {} };
const GOLDEN_PATH = new URL('./fixtures/erd-narrow-wide-golden.svg', import.meta.url);

const readableScale = DEFAULT_MAX_DISPLAY_SCALE;
const narrowViewWidth = (targetWidth: number): number => (targetWidth - 2 * FIT_PAINT_INSET) / readableScale;

describe('ERD narrow layout (owner rule: every card stays inside the view)', () => {
  it('keeps every table card inside the narrow view width (case: 390 target)', () => {
    const data = convertEngramErdScene(CASE);
    const result = layoutMeasured(data.document, { ...options, targetWidth: 390, presentation: data.presentation }, data.view);
    expect(result.status).toBe('laid-out');
    if (result.status !== 'laid-out') return;
    const viewWidth = narrowViewWidth(390);
    const rects = Object.values(result.view.entityOccurrences).map((o) => o.geometry);
    expect(rects).toHaveLength(3);
    for (const rect of rects) {
      expect(rect.x, 'card must not start past the left edge').toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width, 'right edge past the view width').toBeLessThanOrEqual(viewWidth + 0.5);
    }
    // One column for this case: both 460-wide cards do not fit even at the
    // readability threshold, so no two cards share a row.
    const rows = new Map<number, number[]>();
    for (const rect of rects) rows.set(rect.y, [...(rows.get(rect.y) ?? []), rect.x]);
    for (const xs of rows.values()) {
      expect(xs).toHaveLength(1);
      for (const x of xs) expect(x).toBe(ERD_GEOMETRY.gapInline);
    }
    // The bug's 360 px viewport: the single column fits at the camera
    // readability floor (the wide [2, 1] totals 420 CSS px and pans).
    expect(result.fit.width * DEFAULT_MIN_READABLE_SCALE).toBeLessThanOrEqual(360);
    const again = layoutMeasured(data.document, { ...options, targetWidth: 360, presentation: data.presentation }, data.view);
    expect(again.status).toBe('laid-out');
    if (again.status === 'laid-out') expect(again.fit.width * DEFAULT_MIN_READABLE_SCALE).toBeLessThanOrEqual(360);
  });

  it('places two cards per row of equal width when two fit at the readability threshold', () => {
    // A wide-enough narrow target (< 900 px): two 460-wide cards plus their
    // gap fit in the world width the readability threshold affords.
    const data = convertEngramErdScene(CASE);
    const twoFitWidth = ERD_GEOMETRY.width * 2 + ERD_GEOMETRY.gapInline + 2 * ERD_GEOMETRY.gapInline;
    const targetWidth = twoFitWidth * readableScale + 2 * FIT_PAINT_INSET;
    expect(targetWidth).toBeGreaterThan(390);
    expect(targetWidth).toBeLessThan(900);
    const result = layoutMeasured(data.document, { ...options, targetWidth, presentation: data.presentation }, data.view);
    expect(result.status).toBe('laid-out');
    if (result.status !== 'laid-out') return;
    const viewWidth = narrowViewWidth(targetWidth);
    const rects = Object.values(result.view.entityOccurrences).map((o) => o.geometry)
      .sort((a, b) => a.y - b.y || a.x - b.x);
    // Two on the first row, one on the second; equal width throughout.
    expect(rects).toHaveLength(3);
    for (const rect of rects) expect(rect.width).toBe(ERD_GEOMETRY.width);
    expect(rects[0]!.y).toBe(rects[1]!.y);
    expect(rects[0]!.x).toBe(ERD_GEOMETRY.gapInline);
    expect(rects[1]!.x).toBe(ERD_GEOMETRY.gapInline + ERD_GEOMETRY.width + ERD_GEOMETRY.gapInline);
    expect(rects[2]!.y).toBeGreaterThan(rects[0]!.y);
    for (const rect of rects) expect(rect.x + rect.width).toBeLessThanOrEqual(viewWidth + 0.5);
  });

  it('leaves the wide rendering byte-identical (committed golden)', () => {
    const data = convertEngramErdScene(CASE);
    const wide = renderSceneSvg({ ...data, collapsed: [], registry: m3ProfileRegistry, bindings: shippedExecutorBindings, measureLines: options.measureLines });
    // Conductor workflow: run this once on the pre-fix code (git stash the
    // fix), which captures the wide golden here; restore, then this asserts
    // byte-equality of the wide output before/after the fix.
    if (!existsSync(GOLDEN_PATH)) {
      mkdirSync(new URL('./fixtures/', import.meta.url), { recursive: true });
      writeFileSync(GOLDEN_PATH, wide.svg + '\n');
      throw new Error('captured wide golden at ' + GOLDEN_PATH.pathname + ' — re-run to assert');
    }
    expect(wide.svg + '\n').toBe(readFileSync(GOLDEN_PATH, 'utf8'));
  });
});
