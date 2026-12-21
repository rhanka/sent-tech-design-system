/**
 * Wide-arrows acceptance criteria for composed generic@2 zoned dossier diagrams
 * (owner report 21/12 ~07:00, « fleches legende » on the vue-ensemble-recadrage
 * overview): in the wide view (targetWidth 1440),
 * (a) no route segment runs inside a non-endpoint zone, and no segment runs
 *     parallel to a zone border within 4 px (perpendicular crossings stay free);
 * (b) every link label centre lies on its route polyline (<= 2 world units);
 * (c) every route endpoint (arrowhead) lies on its endpoint card box.
 * The zone bottom-wall no-travel strips in diagram-canvas measured.ts enforce
 * (a) for the bottom walls; the gate keeps r7 routing, portrait/narrow restack,
 * archimate and uncomposed scenes byte-identical.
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
const FIXTURE = path.join(HERE, "fixtures", "dossier-wide-arrows.json");
const measureLines = cardLineMeasurer(defaultCardMeasure);

function loadPrep(file: string) {
  const dossier = JSON.parse(readFileSync(file, "utf8")) as {
    sections: { kind: string; scene: Parameters<typeof dossierDiagramLayout>[0] }[];
  };
  const section = dossier.sections.find((s) => s.kind === "diagram");
  if (!section) throw new Error(`missing diagram section in ${file}`);
  return { prep: dossierDiagramLayout(section.scene, false), sceneDoc: section.scene };
}

function renderWide(file: string) {
  const { prep, sceneDoc } = loadPrep(file);
  const res = layoutScene({
    document: prep.document,
    registry: prep.registry,
    bindings: prep.bindings,
    ...(prep.view === undefined ? {} : { view: prep.view }),
    presentation: prep.presentation,
    collapsed: [],
    ...(prep.hints === undefined ? {} : { hints: prep.hints }),
    measureLines,
    targetWidth: 1440,
    foldableCards: true,
  });
  expect(res.status).toBe("laid-out");
  if (res.status !== "laid-out") throw new Error("unexpected refusal");
  const scene = resolveSceneAtZoom(
    res,
    {
      document: prep.document,
      view: res.view,
      presentation: prep.presentation,
      measureLines,
      foldableCards: true,
      onRouteLabels: true,
    },
    res.fit.zoom,
  );
  return { scene, sceneDoc };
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

/** True when p lies on the boundary of rect r (within eps). */
function onBoxEdge(p: { x: number; y: number }, r: { x: number; y: number; width: number; height: number }, eps = 0.5): boolean {
  if (p.x < r.x - eps || p.x > r.x + r.width + eps) return false;
  if (p.y < r.y - eps || p.y > r.y + r.height + eps) return false;
  return (
    Math.abs(p.x - r.x) <= eps ||
    Math.abs(p.x - (r.x + r.width)) <= eps ||
    Math.abs(p.y - r.y) <= eps ||
    Math.abs(p.y - (r.y + r.height)) <= eps
  );
}

describe("wide-arrows acceptance criteria (composed generic@2 zoned dossier, wide 1440)", () => {
  const { scene, sceneDoc } = renderWide(FIXTURE);
  const zones = scene.nodes.filter((n) => n.kind === "zone");
  const cards = new Map(scene.nodes.filter((n) => n.kind === "card").map((n) => [n.entity, n.rect]));
  expect(zones.length).toBeGreaterThanOrEqual(2);

  // Endpoint zone ancestry per relation, from the source document.
  const parentOf = new Map<string, string>();
  const relByOcc = new Map<string, { endpoints: { role: string; target: string }[] }>();
  for (const [key, rel] of Object.entries((sceneDoc as { relations?: Record<string, { id?: string; type?: string; endpoints: { role: string; target: string }[] }> }).relations ?? {})) {
    const id = rel.id ?? key;
    if (rel.type === "contains") {
      const parent = rel.endpoints.find((e) => e.role === "parent")?.target;
      const child = rel.endpoints.find((e) => e.role === "child")?.target;
      if (parent && child) parentOf.set(child, parent);
    } else {
      relByOcc.set("occurrence:" + id.replace(/^relation:/, "r."), rel);
    }
  }
  const zoneEntityOf = new Map(zones.map((z) => [z.occurrence, z.entity]));

  it("(a) no route segment inside a non-endpoint zone or along a zone border within 4 px", () => {
    for (const edge of scene.edges) {
      const rel = relByOcc.get(edge.occurrence);
      expect(rel, `relation for ${edge.occurrence}`).toBeDefined();
      const epZones = new Set(
        rel!.endpoints.map((ep) => parentOf.get(ep.target)).filter((z): z is string => z !== undefined),
      );
      for (let i = 1; i < edge.points.length; i += 1) {
        const a = edge.points[i - 1]!, b = edge.points[i]!;
        const horiz = Math.abs(a.y - b.y) < 0.01;
        const vert = Math.abs(a.x - b.x) < 0.01;
        expect(horiz || vert, `${edge.occurrence} seg${i} orthogonal`).toBe(true);
        for (const z of zones) {
          const zr = z.rect;
          const isEp = epZones.has(zoneEntityOf.get(z.occurrence) ?? "");
          if (horiz) {
            const y = a.y;
            const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
            const xov = Math.max(0, Math.min(hi, zr.x + zr.width) - Math.max(lo, zr.x));
            if (xov <= 0.01) continue;
            if (!isEp) {
              expect(
                y <= zr.y + 0.01 || y >= zr.y + zr.height - 0.01,
                `${edge.occurrence} seg${i} inside non-endpoint zone ${z.occurrence} at y=${y}`,
              ).toBe(true);
            }
            for (const by of [zr.y, zr.y + zr.height]) {
              expect(
                Math.abs(y - by) > 4,
                `${edge.occurrence} seg${i} runs along ${z.occurrence} border y=${by} at y=${y} (dist ${Math.abs(y - by).toFixed(2)})`,
              ).toBe(true);
            }
          } else {
            const x = a.x;
            const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
            const yov = Math.max(0, Math.min(hi, zr.y + zr.height) - Math.max(lo, zr.y));
            if (yov <= 0.01) continue;
            if (!isEp) {
              expect(
                x <= zr.x + 0.01 || x >= zr.x + zr.width - 0.01,
                `${edge.occurrence} seg${i} inside non-endpoint zone ${z.occurrence} at x=${x}`,
              ).toBe(true);
            }
            for (const bx of [zr.x, zr.x + zr.width]) {
              expect(
                Math.abs(x - bx) > 4,
                `${edge.occurrence} seg${i} runs along ${z.occurrence} border x=${bx} at x=${x} (dist ${Math.abs(x - bx).toFixed(2)})`,
              ).toBe(true);
            }
          }
        }
      }
    }
  });

  it("(b) every link label centre lies on its route polyline (<= 2 units)", () => {
    const edgeByOcc = new Map(scene.edges.map((e) => [e.occurrence, e]));
    let checked = 0;
    for (const label of scene.labels) {
      const edge = edgeByOcc.get(label.occurrence);
      if (!edge) continue;
      checked += 1;
      expect(label.leader).toBeUndefined();
      const cx = label.box.x + label.box.width / 2;
      const cy = label.box.y + label.box.height / 2;
      expect(
        distToPolyline(cx, cy, edge.points),
        `${label.occurrence} label centre off its route`,
      ).toBeLessThanOrEqual(2);
    }
    expect(checked).toBe(scene.edges.length);
  });

  it("(c) every route endpoint lies on its endpoint card box", () => {
    for (const edge of scene.edges) {
      const rel = relByOcc.get(edge.occurrence);
      expect(rel, `relation for ${edge.occurrence}`).toBeDefined();
      const srcEnt = rel!.endpoints.find((ep) => ep.role === "source")?.target;
      const tgtEnt = rel!.endpoints.find((ep) => ep.role === "target")?.target;
      const srcRect = srcEnt ? cards.get(srcEnt) : undefined;
      const tgtRect = tgtEnt ? cards.get(tgtEnt) : undefined;
      expect(srcRect, `source card ${srcEnt}`).toBeDefined();
      expect(tgtRect, `target card ${tgtEnt}`).toBeDefined();
      const start = edge.points[0]!;
      const end = edge.points[edge.points.length - 1]!;
      expect(
        onBoxEdge(start, srcRect!),
        `${edge.occurrence} source endpoint (${start.x},${start.y}) off card ${srcEnt}`,
      ).toBe(true);
      expect(
        onBoxEdge(end, tgtRect!),
        `${edge.occurrence} arrowhead endpoint (${end.x},${end.y}) off card ${tgtEnt}`,
      ).toBe(true);
    }
  });
});
