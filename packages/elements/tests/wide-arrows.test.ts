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
import { DIAGRAM_PRESENTATION_CONTRACT_PIN, occurrenceRef } from "@sentropic/diagram-core";
import { resolveSceneAtZoom, shippedSceneBindings, shippedSceneRegistry } from "@sentropic/diagram-canvas/diagramSceneModel";
import { cardLineMeasurer } from "@sentropic/diagram-canvas/diagram-render";
import { defaultCardMeasure } from "@sentropic/diagram-canvas/diagramCardModel";
import { dossierDiagramLayout } from "../src/ports/diagram-layout.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, "fixtures", "dossier-wide-arrows.json");
const FIXTURE_Q1 = path.join(HERE, "fixtures", "q1-avant-native.json");
const FIXTURE_GOV = path.resolve(HERE, "../../../apps/docs/src/lib/diagram-scenes/governance-scene.json");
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
  const relByOcc = new Map<string, { endpoints: readonly { role: string; target: string }[] }>();
  for (const [key, rel] of Object.entries((sceneDoc as unknown as { relations?: Record<string, { id?: string; type?: string; endpoints: readonly { role: string; target: string }[] }> }).relations ?? {})) {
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

describe("native r7 arrows & labels acceptance criteria (1)-(4) on q1-avant and r7 governance", () => {
  function checkNativeScene(
    scene: ReturnType<typeof renderWide>["scene"],
    relMeta: Map<string, { source: string; target: string }>,
    parentOf: Map<string, string>,
    strictLongestCenter: boolean,
  ) {
    const zones = scene.nodes.filter((n) => n.kind === "zone");
    const zoneEntityOf = new Map(zones.map((z) => [z.occurrence, z.entity]));
    const cards = new Map(scene.nodes.filter((n) => n.kind === "card").map((n) => [n.entity, n.rect]));
    const boxOf = new Map(scene.nodes.map((n) => [n.entity, n.rect]));
    const ancestorZones = (entity: string): Set<string> => {
      const out = new Set<string>();
      for (let cur: string | undefined = parentOf.get(entity); cur !== undefined; cur = parentOf.get(cur)) {
        out.add(cur);
      }
      return out;
    };

    expect(scene.r7Connectors).toBe(true);

    for (const edge of scene.edges) {
      const meta = relMeta.get(edge.occurrence);
      expect(meta, `relation metadata for ${edge.occurrence}`).toBeDefined();
      const srcRect = boxOf.get(meta!.source);
      const tgtRect = boxOf.get(meta!.target);
      expect(srcRect).toBeDefined();
      expect(tgtRect).toBeDefined();

      // (4) Arrowheads land on the target card box (and source starts on source box).
      expect(onBoxEdge(edge.points[0]!, srcRect!), `${edge.occurrence} start off ${meta!.source}`).toBe(true);
      expect(onBoxEdge(edge.points.at(-1)!, tgtRect!), `${edge.occurrence} end off ${meta!.target}`).toBe(true);

      // (1) Unobstructed side-by-side cards are linked by a straight horizontal arrow at shared mid-height.
      const hGap = Math.max(tgtRect!.x - (srcRect!.x + srcRect!.width), srcRect!.x - (tgtRect!.x + tgtRect!.width));
      const yLo = Math.max(srcRect!.y, tgtRect!.y);
      const yHi = Math.min(srcRect!.y + srcRect!.height, tgtRect!.y + tgtRect!.height);
      const sideBySide = yHi > yLo && hGap >= 0;
      if (sideBySide && cards.has(meta!.source) && cards.has(meta!.target)) {
        const bx0 = Math.min(srcRect!.x + srcRect!.width, tgtRect!.x + tgtRect!.width);
        const bx1 = Math.max(srcRect!.x, tgtRect!.x);
        const blocked = [...cards].some(([id, r]) =>
          id !== meta!.source && id !== meta!.target &&
          r.x < bx1 && r.x + r.width > bx0 && r.y < yHi && r.y + r.height > yLo,
        );
        if (!blocked) {
          expect(edge.points, `${edge.occurrence} side-by-side straight`).toHaveLength(2);
          const midY = (yLo + yHi) / 2;
          expect(edge.points[0]!.y).toBeCloseTo(midY, 1);
          expect(edge.points[1]!.y).toBeCloseTo(midY, 1);
        }
      }

      // (2) No segment runs along or inside 8 px of a zone border, nor inside a non-endpoint zone.
      const epZones = new Set([...ancestorZones(meta!.source), ...ancestorZones(meta!.target)]);
      for (let i = 1; i < edge.points.length; i += 1) {
        const a = edge.points[i - 1]!, b = edge.points[i]!;
        const horiz = Math.abs(a.y - b.y) < 0.01;
        for (const z of zones) {
          const zr = z.rect;
          const isEp = epZones.has(zoneEntityOf.get(z.occurrence) ?? "");
          if (horiz) {
            const xov = Math.max(0, Math.min(Math.max(a.x, b.x), zr.x + zr.width) - Math.max(Math.min(a.x, b.x), zr.x));
            if (xov <= 0.01) continue;
            if (!isEp) {
              expect(a.y <= zr.y + 0.01 || a.y >= zr.y + zr.height - 0.01, `${edge.occurrence} inside ${z.occurrence}`).toBe(true);
            }
            for (const by of [zr.y, zr.y + zr.height]) {
              expect(Math.abs(a.y - by), `${edge.occurrence} within 8px of ${z.occurrence} y=${by}`).toBeGreaterThanOrEqual(8);
            }
          } else {
            const yov = Math.max(0, Math.min(Math.max(a.y, b.y), zr.y + zr.height) - Math.max(Math.min(a.y, b.y), zr.y));
            if (yov <= 0.01) continue;
            if (!isEp) {
              expect(a.x <= zr.x + 0.01 || a.x >= zr.x + zr.width - 0.01, `${edge.occurrence} inside ${z.occurrence}`).toBe(true);
            }
            for (const bx of [zr.x, zr.x + zr.width]) {
              expect(Math.abs(a.x - bx), `${edge.occurrence} within 8px of ${z.occurrence} x=${bx}`).toBeGreaterThanOrEqual(8);
            }
          }
        }
      }
    }

    // (3) Readable native r7 pills (height >= 30, onRoute, no leader), centered on longest segment.
    const edgeByOcc = new Map(scene.edges.map((e) => [e.occurrence, e]));
    expect(scene.labels.length).toBeGreaterThan(0);
    for (const label of scene.labels) {
      const edge = edgeByOcc.get(label.occurrence);
      expect(edge).toBeDefined();
      expect(label.leader).toBeUndefined();
      expect(label.onRoute).toBe(true);
      expect(label.box.height).toBeGreaterThanOrEqual(30);
      const cx = label.box.x + label.box.width / 2;
      const cy = label.box.y + label.box.height / 2;
      expect(distToPolyline(cx, cy, edge!.points)).toBeLessThanOrEqual(2);
      if (strictLongestCenter) {
        let bestLen = -1;
        let bestMid = { x: 0, y: 0 };
        for (let i = 1; i < edge!.points.length; i += 1) {
          const a = edge!.points[i - 1]!, b = edge!.points[i]!;
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len > bestLen) {
            bestLen = len;
            bestMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          }
        }
        // Allow arrowhead pullback shift (~7 world units) on short straight links.
        expect(Math.hypot(cx - bestMid.x, cy - bestMid.y), `${label.occurrence} off longest-segment centre`).toBeLessThanOrEqual(8);
      }
    }
  }

  it("q1-avant satisfies (1)-(4) at wide 1440", () => {
    const raw = JSON.parse(readFileSync(FIXTURE_Q1, "utf8")) as {
      scene: Parameters<typeof dossierDiagramLayout>[0] & {
        relations: Record<string, { id?: string; type?: string; endpoints: { role: string; target: string }[] }>;
      };
    };
    const prep = dossierDiagramLayout(raw.scene, false);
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
    if (res.status !== "laid-out") throw new Error("refused");
    const scene = resolveSceneAtZoom(res, {
      document: prep.document, view: res.view, presentation: prep.presentation,
      measureLines, foldableCards: true, onRouteLabels: true,
    }, res.fit.zoom);
    const parentOf = new Map<string, string>();
    const relMeta = new Map<string, { source: string; target: string }>();
    for (const [k, rel] of Object.entries(raw.scene.relations)) {
      const id = rel.id ?? k;
      if (rel.type === "contains") {
        const p = rel.endpoints.find((e) => e.role === "parent")?.target;
        const c = rel.endpoints.find((e) => e.role === "child")?.target;
        if (p && c) parentOf.set(c, p);
      } else {
        const s = rel.endpoints.find((e) => e.role === "source")?.target;
        const t = rel.endpoints.find((e) => e.role === "target")?.target;
        if (s && t) relMeta.set("occurrence:" + id.replace(/^relation:/, "r."), { source: s, target: t });
      }
    }
    checkNativeScene(scene, relMeta, parentOf, true);
  });

  it("r7 governance satisfies (1)-(4) at wide 1440", () => {
    const source = JSON.parse(readFileSync(FIXTURE_GOV, "utf8")) as {
      documentId: string;
      schemaVersion: unknown;
      revision: number;
      profileRefs: string[];
      typeDefinitions: Record<string, unknown>;
      entities: Record<string, unknown>;
      relations: Record<string, { id?: string; type?: string; endpoints: { role: string; target: string }[] }>;
      ports: Record<string, unknown>;
      resources: Record<string, unknown>;
      extensions: { namespace: string; source: string }[];
    };
    const legendEntities = new Set(["entity:legend-gov", "entity:key-proposal", "entity:key-identity"]);
    const categoryTokens: Record<string, string> = {
      "entity:key-proposal": "st-semantic-data-category1",
      "entity:key-identity": "st-semantic-data-category2",
    };
    const containers: Record<string, { title: string; description: string }> = {
      "entity:h2a": { title: "h2a · Organisation", description: "Humains et agents, Track, Focus" },
      "entity:surfaces": { title: "Surfaces d’accès", description: "Fournisseurs IA, Cowork, CLI, applications tierces" },
      "entity:cluster-mesh": { title: "Sentropic · Socle", description: "API, workflows, catalogues, stockage et sécurité" },
      "entity:engram": { title: "Engram · Savoirs", description: "Ontologies, mémoire et savoirs validés" },
      "entity:design-system": { title: "Design System", description: "Annotations, diagrammes et dossiers de décision" },
      "entity:cm-catalog": { title: "3. Catalogues", description: "MCP, IA, ressources, UI, canvas et apps" },
      "entity:cat-mcp": { title: "MCP · Connecteurs", description: "Ressources et connecteurs, registre synchrone" },
      "entity:cm-storage": { title: "4. Stockage", description: "Interface de base neutre : SQLite puis Postgres" },
      "entity:cm-security": { title: "5. Sécurité", description: "Sécurité et observabilité, distinctes des capacités IA" },
      "entity:cm-cluster": { title: "6. Intégration", description: "Instances Sentropic, cloud et registres externes" },
    };
    const presSrc = JSON.parse(source.extensions.find((e) => e.namespace === "sentropic:diagram-presentation")!.source) as {
      anatomy: "v1" | "v2";
      align: "left" | "center";
      depthParityStart: 0 | 1;
      entities: Record<string, { form?: "card" | "container"; text: Record<string, string>; categoryRef?: string }>;
    };
    const governanceDocument = {
      documentId: source.documentId,
      schemaVersion: source.schemaVersion,
      revision: source.revision,
      profileRefs: source.profileRefs,
      typeDefinitions: source.typeDefinitions,
      entities: Object.fromEntries(Object.entries(source.entities).filter(([id]) => !legendEntities.has(id))),
      relations: Object.fromEntries(
        Object.entries(source.relations).filter(([, rel]) => rel.endpoints.every((ep) => !legendEntities.has(ep.target))),
      ),
      ports: source.ports,
      resources: source.resources,
      extensions: [],
    };
    const governancePresentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
      entities: Object.fromEntries(
        Object.entries(presSrc.entities)
          .filter(([id]) => !legendEntities.has(id))
          .map(([id, entry]) => {
            const token = entry.categoryRef === undefined ? undefined : categoryTokens[entry.categoryRef];
            const c = containers[id];
            return [
              occurrenceRef(`e.${id.slice("entity:".length)}`),
              {
                ...entry,
                ...(token === undefined ? {} : { categoryRef: token }),
                anatomy: presSrc.anatomy,
                align: presSrc.align,
                text: c === undefined ? entry.text : { kicker: entry.text.kicker, title: c.title, subtitle: c.description },
              },
            ];
          }),
      ),
      legends: {},
      categoryTokens: [],
    };
    const res = layoutScene({
      document: governanceDocument as never,
      presentation: governancePresentation as never,
      depthParityStart: presSrc.depthParityStart,
      legend: "none",
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      collapsed: [],
      measureLines,
      targetWidth: 1440,
    });
    expect(res.status).toBe("laid-out");
    if (res.status !== "laid-out") throw new Error("refused");
    const scene = resolveSceneAtZoom(res, {
      document: governanceDocument as never,
      view: res.view,
      presentation: governancePresentation as never,
      depthParityStart: presSrc.depthParityStart,
      legend: "none",
      measureLines,
    }, res.fit.zoom);
    const parentOf = new Map<string, string>();
    const relMeta = new Map<string, { source: string; target: string }>();
    for (const [k, rel] of Object.entries(governanceDocument.relations)) {
      const id = rel.id ?? k;
      if (rel.type === "contains") {
        const p = rel.endpoints.find((e) => e.role === "parent")?.target;
        const c = rel.endpoints.find((e) => e.role === "child")?.target;
        if (p && c) parentOf.set(c, p);
      } else {
        const s = rel.endpoints.find((e) => e.role === "source")?.target;
        const t = rel.endpoints.find((e) => e.role === "target")?.target;
        if (s && t) relMeta.set("occurrence:" + id.replace(/^relation:/, "r."), { source: s, target: t });
      }
    }
    checkNativeScene(scene, relMeta, parentOf, false);
  });
});
