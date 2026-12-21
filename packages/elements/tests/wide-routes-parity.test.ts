/**
 * Guards wide routing and portrait interior corridor routing:
 * 1. grants (`r7`, incomplete legacy composition) MUST keep origin/main's exact
 *    wide edge polylines whether onRouteLabels/foldableCards are on or off.
 * 2. mujoco (complete native r7 composition) pins native r7 routing with straight
 *    horizontal corridor link r.l1 and wall-clear corridor link r.l2.
 * 3. With onRouteLabels enabled, every regular label centre lies on its route
 *    polyline (<= 2 world units) with zero leaders and zero overlapping pills.
 * 4. In Portrait 9:16 (compactPortrait + transverse_bands reading order),
 *    inter-zone routes for generic@2/v2 stay inside the stacked zone frames
 *    and never hug the left/right frame edges.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { layoutScene } from "@sentropic/diagram-canvas/focus-bridge";
import { resolveSceneAtZoom } from "@sentropic/diagram-canvas/diagramSceneModel";
import { cardLineMeasurer } from "@sentropic/diagram-canvas/diagram-render";
import { defaultCardMeasure } from "@sentropic/diagram-canvas/diagramCardModel";
import { dossierDiagramLayout } from "../src/ports/diagram-layout.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_R7 = path.join(HERE, "fixtures", "diag-narrow-grants-dossier.json");
const FIXTURE_MUJOCO = path.join(HERE, "fixtures", "dossier-mujoco.json");
const measureLines = cardLineMeasurer(defaultCardMeasure);

// grants (incomplete legacy composition, missing container kickers) matches
// origin/main verbatim; mujoco (complete native r7 composition) pins native
// r7 routing: straight r.l1 in the label-widened zone gutter, wall-clear r.l2
// in the inter-zone corridor (48 px below page, 107 px above fil).
const PINNED_WIDE_ROUTES = {
  r7: {
    "occurrence:r.agents-cli": [
      { x: 827, y: 343.1875 },
      { x: 827, y: 407.1875 },
      { x: 500, y: 407.1875 },
      { x: 500, y: 1134.375 },
      { x: 246, y: 1134.375 },
      { x: 246, y: 1142.375 },
    ],
    "occurrence:r.cli-evaluateur": [
      { x: 246, y: 1342.375 },
      { x: 246, y: 1350.375 },
      { x: 813, y: 1350.375 },
      { x: 813, y: 1342.375 },
    ],
    "occurrence:r.conductors-agents": [
      { x: 834, y: 415.1875 },
      { x: 834, y: 351.1875 },
      { x: 841, y: 351.1875 },
      { x: 841, y: 343.1875 },
    ],
    "occurrence:r.conductors-mcp": [
      { x: 834, y: 615.1875 },
      { x: 834, y: 991.1875 },
      { x: 540, y: 991.1875 },
      { x: 540, y: 1378.375 },
      { x: 239, y: 1378.375 },
      { x: 239, y: 1414.375 },
    ],
    "occurrence:r.controle-mcp": [
      { x: 16, y: 243.1875 },
      { x: -8, y: 243.1875 },
      { x: -8, y: 1521.375 },
      { x: 16, y: 1521.375 },
    ],
    "occurrence:r.evaluateur-journal": [
      { x: 841, y: 1342.375 },
      { x: 841, y: 1350.375 },
      { x: 834, y: 1350.375 },
      { x: 834, y: 1414.375 },
    ],
    "occurrence:r.evaluateur-registre": [
      { x: 855, y: 1342.375 },
      { x: 855, y: 1406.375 },
      { x: 1072, y: 1406.375 },
      { x: 1072, y: 1622.375 },
      { x: 827, y: 1622.375 },
      { x: 827, y: 1686.375 },
    ],
    "occurrence:r.journal-registre": [
      { x: 834, y: 1614.375 },
      { x: 834, y: 1678.375 },
      { x: 841, y: 1678.375 },
      { x: 841, y: 1686.375 },
    ],
    "occurrence:r.mcp-evaluateur": [
      { x: 253, y: 1414.375 },
      { x: 253, y: 1406.375 },
      { x: 827, y: 1406.375 },
      { x: 827, y: 1342.375 },
    ],
    "occurrence:r.operateur-mcp": [
      { x: 16, y: 515.1875 },
      { x: -192.89398000000003, y: 515.1875 },
      { x: -192.89398000000003, y: 1507.375 },
      { x: 16, y: 1507.375 },
    ],
    "occurrence:r.owner-cli": [
      { x: 16, y: 787.1875 },
      { x: -377.78796000000006, y: 787.1875 },
      { x: -377.78796000000006, y: 1242.375 },
      { x: 16, y: 1242.375 },
    ],
  },
  mujoco: {
    // l1 is a straight horizontal link at shared mid-height y=243.375 across
    // the label-widened zone gutter (155 px, so "enregistrement" fits on 1 line).
    // l2 rides y=407.375 in the corridor (48 px from page, 107 px from fil).
    "occurrence:r.l1": [
      { x: 476, y: 243.375 },
      { x: 663, y: 243.375 },
    ],
    "occurrence:r.l2": [
      { x: 1123, y: 243.375 },
      { x: 1204, y: 243.375 },
      { x: 1204, y: 407.375 },
      { x: 1802, y: 407.375 },
      { x: 1802, y: 284.96875 },
      { x: 1866, y: 284.96875 },
    ],
  },
} as const;

function loadPrep(file: string) {
  const dossier = JSON.parse(readFileSync(file, "utf8")) as {
    sections: { kind: string; scene: Parameters<typeof dossierDiagramLayout>[0] }[];
  };
  const section = dossier.sections.find((s) => s.kind === "diagram");
  if (!section) throw new Error(`missing diagram section in ${file}`);
  return dossierDiagramLayout(section.scene, false);
}

function renderFixture(
  file: string,
  opts: {
    targetWidth: number;
    compactPortrait?: boolean;
    foldableCards?: boolean;
    onRouteLabels?: boolean;
    dropComposition?: boolean;
  },
) {
  const prep = loadPrep(file);
  let hints = prep.hints;
  if (opts.dropComposition && hints?.composition !== undefined) {
    const { composition, ...rest } = hints;
    const bandOrder = composition.grids?.root?.transverse_bands?.flatMap((b) => b.items) ?? [];
    hints = bandOrder.length > 0 ? { ...rest, rootOrder: bandOrder } : rest;
  }
  const res = layoutScene({
    document: prep.document,
    registry: prep.registry,
    bindings: prep.bindings,
    ...(prep.view === undefined ? {} : { view: prep.view }),
    presentation: prep.presentation,
    collapsed: [],
    ...(hints === undefined ? {} : { hints }),
    measureLines,
    targetWidth: opts.targetWidth,
    ...(opts.compactPortrait === undefined ? {} : { compactPortrait: opts.compactPortrait }),
    ...(opts.foldableCards === undefined ? {} : { foldableCards: opts.foldableCards }),
  });
  expect(res.status).toBe("laid-out");
  if (res.status !== "laid-out") throw new Error("unexpected refusal");
  return resolveSceneAtZoom(
    res,
    {
      document: prep.document,
      view: res.view,
      presentation: prep.presentation,
      measureLines,
      ...(opts.compactPortrait === undefined ? {} : { compactPortrait: opts.compactPortrait }),
      ...(opts.foldableCards === undefined ? {} : { foldableCards: opts.foldableCards }),
      ...(opts.onRouteLabels === undefined ? {} : { onRouteLabels: opts.onRouteLabels }),
    },
    res.fit.zoom,
  );
}

function distToPolyline(px: number, py: number, pts: readonly { x: number; y: number }[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]!, b = pts[i]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2));
    const d = Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
    if (d < best) best = d;
  }
  return best;
}

describe("wide routes parity / native r7 pins and portrait corridor routing", () => {
  for (const [name, file] of [
    ["r7", FIXTURE_R7],
    ["mujoco", FIXTURE_MUJOCO],
  ] as const) {
    const label = name === "r7"
      ? `${name} wide edge polylines match origin/main verbatim`
      : `${name} wide edge polylines match pinned native r7 routes`;
    it(label, () => {
      const expected = PINNED_WIDE_ROUTES[name];
      const off = renderFixture(file, { targetWidth: 1440, foldableCards: false, onRouteLabels: false });
      const on = renderFixture(file, { targetWidth: 1440, foldableCards: true, onRouteLabels: true });
      const offEdges = Object.fromEntries(off.edges.map((e) => [e.occurrence, e.points]));
      const onEdges = Object.fromEntries(on.edges.map((e) => [e.occurrence, e.points]));
      expect(offEdges).toEqual(expected);
      expect(onEdges).toEqual(expected);
    });

    it(`${name} wide onRouteLabels sit on route with zero leaders and zero overlaps`, () => {
      const scene = renderFixture(file, { targetWidth: 1440, foldableCards: true, onRouteLabels: true });
      const edgeByOcc = new Map(scene.edges.map((e) => [e.occurrence, e]));
      for (const label of scene.labels) {
        expect(label.leader).toBeUndefined();
        const edge = edgeByOcc.get(label.occurrence);
        expect(edge).toBeDefined();
        const cx = label.box.x + label.box.width / 2;
        const cy = label.box.y + label.box.height / 2;
        expect(distToPolyline(cx, cy, edge!.points)).toBeLessThanOrEqual(2);
      }
      for (let i = 0; i < scene.labels.length; i += 1) {
        const a = scene.labels[i]!.box;
        for (let j = i + 1; j < scene.labels.length; j += 1) {
          const b = scene.labels[j]!.box;
          const ox = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
          const oy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
          expect(ox * oy).toBe(0);
        }
      }
    });

    it(`${name} portrait routes stay inside stacked zones with no edge-hugging rails`, () => {
      const scene = renderFixture(file, {
        targetWidth: 390,
        compactPortrait: true,
        foldableCards: true,
        onRouteLabels: true,
        dropComposition: true,
      });
      const zones = scene.nodes.filter((n) => n.kind === "zone");
      expect(zones.length).toBeGreaterThanOrEqual(2);
      const minX = Math.min(...zones.map((z) => z.rect.x));
      const maxX = Math.max(...zones.map((z) => z.rect.x + z.rect.width));
      for (const edge of scene.edges) {
        for (const p of edge.points) {
          expect(p.x).toBeGreaterThanOrEqual(minX - 0.5);
          expect(p.x).toBeLessThanOrEqual(maxX + 0.5);
        }
        for (let i = 1; i < edge.points.length; i += 1) {
          const a = edge.points[i - 1]!, b = edge.points[i]!;
          if (Math.abs(a.x - b.x) < 0.5 && Math.abs(b.y - a.y) > 80) {
            expect(Math.abs(a.x - minX)).toBeGreaterThan(20);
            expect(Math.abs(a.x - maxX)).toBeGreaterThan(20);
          }
        }
      }
    });
  }
});
