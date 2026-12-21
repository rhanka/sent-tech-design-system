/**
 * Acceptance criteria for native r7 arrows & labels on complete composed
 * generic@2 zoned dossiers (dossier-wide-arrows / vue-ensemble-recadrage,
 * q1-avant-native, dossier-mujoco) and the unchanged r7 governance reference:
 * (1) unobstructed facing card neighbours (horizontal or vertical) are linked
 *     by a straight 2-point arrow at shared mid-height / mid-width;
 * (2) no route runs inside a non-endpoint zone, and no segment longer than
 *     24 px runs within 24 px of any zone wall;
 * (3) every pill is centred on its arrow's longest segment (<= 8 units for
 *     flipped fixtures), has no leader, height >= 30, keeps >= 8 px from card
 *     edges, and never overlaps any card, another pill, or a foreign link;
 * (4) when a link carries a label across a direct gap, the gap holds the pill
 *     plus 2 * routeSpacing (48 px); q1-avant "demande d'encaissement" sits on
 *     one line and "enregistre" does not start under it;
 * (5) folded zones and 390/412 composed dossiers remain valid with no overlaps.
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
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_WIDE = path.join(HERE, "fixtures", "dossier-wide-arrows.json");
const FIXTURE_Q1 = path.join(HERE, "fixtures", "q1-avant-native.json");
const FIXTURE_MUJOCO = path.join(HERE, "fixtures", "dossier-mujoco.json");
const FIXTURE_GOV = path.resolve(HERE, "../../../apps/docs/src/lib/diagram-scenes/governance-scene.json");
const measureLines = cardLineMeasurer(defaultCardMeasure);

type Rect = { x: number; y: number; width: number; height: number };
type Pt = { x: number; y: number };
type RawScene = Parameters<typeof dossierDiagramLayout>[0] & {
  relations: Record<string, { id?: string; type?: string; endpoints: { role: string; target: string }[] }>;
};

function loadScene(file: string): RawScene {
  const raw = JSON.parse(readFileSync(file, "utf8")) as {
    sections?: { kind: string; scene: RawScene }[];
    scene?: RawScene;
  };
  const scene = raw.sections?.find((s) => s.kind === "diagram")?.scene ?? raw.scene;
  if (!scene) throw new Error(`missing diagram scene in ${file}`);
  return scene;
}

function relationMeta(relations: RawScene["relations"]) {
  const parentOf = new Map<string, string>();
  const relMeta = new Map<string, { source: string; target: string }>();
  for (const [k, rel] of Object.entries(relations)) {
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
  return { parentOf, relMeta };
}

function renderDossier(file: string, opts: { targetWidth?: number; collapsed?: readonly string[] } = {}) {
  const sceneDoc = loadScene(file);
  const targetWidth = opts.targetWidth ?? 1440;
  const prep = dossierDiagramLayout(sceneDoc, targetWidth <= 412);
  const res = layoutScene({
    document: prep.document,
    registry: prep.registry,
    bindings: prep.bindings,
    ...(prep.view === undefined ? {} : { view: prep.view }),
    presentation: prep.presentation,
    collapsed: [...(opts.collapsed ?? [])] as never[],
    ...(prep.hints === undefined ? {} : { hints: prep.hints }),
    measureLines,
    targetWidth,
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
  return { scene, sceneDoc, zoom: res.fit.zoom };
}

function distToPolyline(px: number, py: number, pts: readonly Pt[]): number {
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

function onBoxEdge(p: Pt, r: Rect, eps = 0.5): boolean {
  if (p.x < r.x - eps || p.x > r.x + r.width + eps) return false;
  if (p.y < r.y - eps || p.y > r.y + r.height + eps) return false;
  return (
    Math.abs(p.x - r.x) <= eps ||
    Math.abs(p.x - (r.x + r.width)) <= eps ||
    Math.abs(p.y - r.y) <= eps ||
    Math.abs(p.y - (r.y + r.height)) <= eps
  );
}

function overlapArea(a: Rect, b: Rect): number {
  const ox = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return ox * oy;
}

function rectDistance(a: Rect, b: Rect): number {
  const dx = Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width));
  const dy = Math.max(0, b.y - (a.y + a.height), a.y - (b.y + b.height));
  return Math.hypot(dx, dy);
}

function segHitsRect(a: Pt, b: Pt, r: Rect): boolean {
  const horiz = Math.abs(a.y - b.y) < 0.01;
  if (horiz) {
    const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
    return a.y > r.y + 0.01 && a.y < r.y + r.height - 0.01 && hi > r.x + 0.01 && lo < r.x + r.width - 0.01;
  }
  const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
  return a.x > r.x + 0.01 && a.x < r.x + r.width - 0.01 && hi > r.y + 0.01 && lo < r.y + r.height - 0.01;
}

function checkSceneInvariants(
  scene: ReturnType<typeof renderDossier>["scene"],
  relMeta: Map<string, { source: string; target: string }>,
  parentOf: Map<string, string>,
  opts: { strictLongestCenter: boolean; checkBorderRun24: boolean; checkCardMargin8: boolean; checkForeignLinkOverlap: boolean },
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
  const visibleNodeOf = (entity: string): string => {
    let cur: string | undefined = entity;
    while (cur !== undefined && !boxOf.has(cur)) cur = parentOf.get(cur);
    return cur ?? entity;
  };

  expect(scene.r7Connectors).toBe(true);

  for (const edge of scene.edges) {
    const meta = relMeta.get(edge.occurrence);
    expect(meta, `relation metadata for ${edge.occurrence}`).toBeDefined();
    const srcId = visibleNodeOf(meta!.source);
    const tgtId = visibleNodeOf(meta!.target);
    const srcRect = boxOf.get(srcId);
    const tgtRect = boxOf.get(tgtId);
    expect(srcRect).toBeDefined();
    expect(tgtRect).toBeDefined();

    // Endpoints land on endpoint boxes.
    expect(onBoxEdge(edge.points[0]!, srcRect!), `${edge.occurrence} start off ${srcId}`).toBe(true);
    expect(onBoxEdge(edge.points.at(-1)!, tgtRect!), `${edge.occurrence} end off ${tgtId}`).toBe(true);

    // Unobstructed facing card neighbours (horizontal or vertical) are straight.
    // Obstruction scan matches architectureRoutes: every non-endpoint, non-passable node rect.
    const epZones = new Set([...ancestorZones(srcId), ...ancestorZones(tgtId)]);
    const loX = Math.max(srcRect!.x, tgtRect!.x), hiX = Math.min(srcRect!.x + srcRect!.width, tgtRect!.x + tgtRect!.width);
    const loY = Math.max(srcRect!.y, tgtRect!.y), hiY = Math.min(srcRect!.y + srcRect!.height, tgtRect!.y + tgtRect!.height);
    const sideBySide = hiY > loY && Math.max(tgtRect!.x - (srcRect!.x + srcRect!.width), srcRect!.x - (tgtRect!.x + tgtRect!.width)) >= 0;
    const stacked = hiX > loX && Math.max(tgtRect!.y - (srcRect!.y + srcRect!.height), srcRect!.y - (tgtRect!.y + tgtRect!.height)) >= 0;
    if ((sideBySide || stacked) && cards.has(srcId) && cards.has(tgtId)) {
      const bx0 = sideBySide ? Math.min(srcRect!.x + srcRect!.width, tgtRect!.x + tgtRect!.width) : loX;
      const bx1 = sideBySide ? Math.max(srcRect!.x, tgtRect!.x) : hiX;
      const by0 = sideBySide ? loY : Math.min(srcRect!.y + srcRect!.height, tgtRect!.y + tgtRect!.height);
      const by1 = sideBySide ? hiY : Math.max(srcRect!.y, tgtRect!.y);
      const blocked = [...boxOf].some(([id, r]) =>
        id !== srcId && id !== tgtId && !epZones.has(id) &&
        r.x < bx1 && r.x + r.width > bx0 && r.y < by1 && r.y + r.height > by0,
      );
      if (!blocked) {
        expect(edge.points, `${edge.occurrence} facing neighbours straight`).toHaveLength(2);
        if (sideBySide) {
          const midY = (loY + hiY) / 2;
          expect(edge.points[0]!.y).toBeCloseTo(midY, 1);
          expect(edge.points[1]!.y).toBeCloseTo(midY, 1);
        } else {
          const midX = (loX + hiX) / 2;
          expect(edge.points[0]!.x).toBeCloseTo(midX, 1);
          expect(edge.points[1]!.x).toBeCloseTo(midX, 1);
        }
      }
    }

    // Length-aware wall rule: no segment inside a non-endpoint zone, and on
    // flipped fixtures no run > 24 px within 24 px of a zone wall.
    for (let i = 1; i < edge.points.length; i += 1) {
      const a = edge.points[i - 1]!, b = edge.points[i]!;
      const horiz = Math.abs(a.y - b.y) < 0.01;
      const vert = Math.abs(a.x - b.x) < 0.01;
      expect(horiz || vert, `${edge.occurrence} seg${i} orthogonal`).toBe(true);
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      for (const z of zones) {
        const zr = z.rect;
        const isEp = epZones.has(zoneEntityOf.get(z.occurrence) ?? "");
        if (horiz) {
          const xov = Math.max(0, Math.min(Math.max(a.x, b.x), zr.x + zr.width) - Math.max(Math.min(a.x, b.x), zr.x));
          if (xov <= 0.01) continue;
          if (!isEp) {
            expect(a.y <= zr.y + 0.01 || a.y >= zr.y + zr.height - 0.01, `${edge.occurrence} inside ${z.occurrence}`).toBe(true);
          }
          if (opts.checkBorderRun24 && segLen > 24) {
            for (const by of [zr.y, zr.y + zr.height]) {
              expect(Math.abs(a.y - by), `${edge.occurrence} seg${i} (len ${segLen}) within 24px of ${z.occurrence} y=${by}`).toBeGreaterThan(24);
            }
          }
        } else {
          const yov = Math.max(0, Math.min(Math.max(a.y, b.y), zr.y + zr.height) - Math.max(Math.min(a.y, b.y), zr.y));
          if (yov <= 0.01) continue;
          if (!isEp) {
            expect(a.x <= zr.x + 0.01 || a.x >= zr.x + zr.width - 0.01, `${edge.occurrence} inside ${z.occurrence}`).toBe(true);
          }
          if (opts.checkBorderRun24 && segLen > 24) {
            for (const bx of [zr.x, zr.x + zr.width]) {
              expect(Math.abs(a.x - bx), `${edge.occurrence} seg${i} (len ${segLen}) within 24px of ${z.occurrence} x=${bx}`).toBeGreaterThan(24);
            }
          }
        }
      }
    }
  }

  // Pills: on-route, no leader, height >= 30, zero pill-pill overlap, zero
  // pill-card overlap, optional >= 8 px card margin & zero foreign-link overlap.
  const edgeByOcc = new Map(scene.edges.map((e) => [e.occurrence, e]));
  expect(scene.labels.length).toBeGreaterThan(0);
  for (let li = 0; li < scene.labels.length; li += 1) {
    const label = scene.labels[li]!;
    const edge = edgeByOcc.get(label.occurrence);
    expect(edge).toBeDefined();
    expect(label.leader).toBeUndefined();
    expect(label.onRoute).toBe(true);
    expect(label.box.height).toBeGreaterThanOrEqual(30);
    const cx = label.box.x + label.box.width / 2;
    const cy = label.box.y + label.box.height / 2;
    expect(distToPolyline(cx, cy, edge!.points)).toBeLessThanOrEqual(2);

    for (const [cardId, cardRect] of cards) {
      expect(overlapArea(label.box, cardRect), `${label.occurrence} pill overlaps card ${cardId}`).toBe(0);
      if (opts.checkCardMargin8) {
        expect(rectDistance(label.box, cardRect), `${label.occurrence} pill < 8px from card ${cardId}`).toBeGreaterThanOrEqual(8);
      }
    }
    for (let lj = li + 1; lj < scene.labels.length; lj += 1) {
      expect(overlapArea(label.box, scene.labels[lj]!.box), `${label.occurrence} overlaps ${scene.labels[lj]!.occurrence}`).toBe(0);
    }
    if (opts.checkForeignLinkOverlap) {
      for (const other of scene.edges) {
        if (other.occurrence === label.occurrence) continue;
        for (let i = 1; i < other.points.length; i += 1) {
          expect(segHitsRect(other.points[i - 1]!, other.points[i]!, label.box),
            `${label.occurrence} pill overlaps foreign link ${other.occurrence}`).toBe(false);
        }
      }
    }
    if (opts.strictLongestCenter) {
      let bestLen = -1;
      let bestMid: Pt = { x: 0, y: 0 };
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

describe("native r7 wide composed dossiers satisfy owner rules (wide 1440)", () => {
  for (const [name, file] of [
    ["dossier-wide-arrows", FIXTURE_WIDE],
    ["q1-avant-native", FIXTURE_Q1],
    ["dossier-mujoco", FIXTURE_MUJOCO],
  ] as const) {
    it(`${name} satisfies straight, >24px wall clearance, centred pills, and zero overlaps`, () => {
      const { scene, sceneDoc } = renderDossier(file);
      const { parentOf, relMeta } = relationMeta(sceneDoc.relations);
      checkSceneInvariants(scene, relMeta, parentOf, {
        strictLongestCenter: true,
        checkBorderRun24: true,
        checkCardMargin8: true,
        checkForeignLinkOverlap: true,
      });
    });
  }

  it("q1-avant widens the gap for 'demande d'encaissement' (1 line, pill + 2*routeSpacing) and separates 'enregistre'", () => {
    const { scene } = renderDossier(FIXTURE_Q1);
    const api = scene.nodes.find((n) => n.occurrence === "occurrence:e.api-commandes")!.rect;
    const paiement = scene.nodes.find((n) => n.occurrence === "occurrence:e.paiement")!.rect;
    const pill = scene.labels.find((l) => l.occurrence === "occurrence:r.api-commandes.paiement")!;
    const enregistre = scene.edges.find((e) => e.occurrence === "occurrence:r.api-commandes.base-commandes")!;
    expect(pill.lines).toHaveLength(1);
    const gap = paiement.x - (api.x + api.width);
    expect(gap).toBeGreaterThanOrEqual(pill.box.width + 2 * 24);
    expect(enregistre.points[0]!.y).toBeGreaterThan(pill.box.y + pill.box.height + 8);
  });
});

describe("folded zones and composed 390/412 restack", () => {
  it("dossier-wide-arrows folded zone keeps valid routes and non-overlapping pills", () => {
    const { scene, sceneDoc } = renderDossier(FIXTURE_WIDE, { collapsed: ["occurrence:e.zone-decision"] });
    const { parentOf, relMeta } = relationMeta(sceneDoc.relations);
    checkSceneInvariants(scene, relMeta, parentOf, {
      strictLongestCenter: true,
      checkBorderRun24: true,
      checkCardMargin8: true,
      checkForeignLinkOverlap: true,
    });
  });

  it("q1-avant-native folded zone keeps valid routes and non-overlapping pills", () => {
    const { scene, sceneDoc } = renderDossier(FIXTURE_Q1, { collapsed: ["occurrence:e.donnees"] });
    const { parentOf, relMeta } = relationMeta(sceneDoc.relations);
    checkSceneInvariants(scene, relMeta, parentOf, {
      strictLongestCenter: true,
      checkBorderRun24: true,
      checkCardMargin8: true,
      checkForeignLinkOverlap: true,
    });
  });

  for (const [name, file] of [
    ["q1-avant-native", FIXTURE_Q1],
    ["vue-ensemble-recadrage", FIXTURE_WIDE],
    ["dossier-mujoco", FIXTURE_MUJOCO],
  ] as const) {
    for (const width of [1440, 412, 390] as const) {
      it(`${name} static dossier SVG never splits a label word and matches live onRouteLabels at ${width} px`, () => {
        const sceneDoc = loadScene(file);
        const prepared = prepareDossierDiagram(name, name, sceneDoc, { targetWidth: width });
        const svg = prepared.expanded.svg;
        expect(svg).not.toMatch(/data-scene-leader="/);
        const svgLabels = [...svg.matchAll(/<g data-scene-label="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g)].map((m) => ({
          occurrence: m[1]!,
          lines: [...m[2]!.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((t) =>
            t[1]!.replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"'),
          ),
        }));
        const live = resolveSceneAtZoom(
          prepared.expanded.result,
          {
            document: prepared.layout.document,
            view: prepared.expanded.result.view,
            presentation: prepared.layout.presentation,
            measureLines,
            onRouteLabels: true,
          },
          prepared.expanded.result.fit.zoom,
        );
        expect(svgLabels.length).toBeGreaterThan(0);
        expect(svgLabels.map(({ occurrence, lines }) => ({ occurrence, lines }))).toEqual(
          live.labels.map(({ occurrence, lines }) => ({ occurrence, lines })),
        );
        for (const { occurrence, lines } of svgLabels) {
          const relationKey = occurrence.replace(/^occurrence:r\./, "relation:");
          const rawLabel = (sceneDoc.relations[relationKey] as { attributes?: { label?: { value?: string } | string } } | undefined)?.attributes?.label;
          const authored = typeof rawLabel === "string" ? rawLabel : rawLabel?.value;
          expect(authored, `${name}@${width} ${occurrence} missing authored label`).toBeDefined();
          expect(lines.every((line) => line.length > 0 && line === line.trim())).toBe(true);
          const expectedWords = authored!.trim().split(/\s+/);
          const actualWords = lines.flatMap((line) => line.split(/\s+/));
          expect(actualWords, `${name}@${width} ${occurrence} split word in ${JSON.stringify(lines)}`).toEqual(expectedWords);
        }
      });
    }
  }

  for (const [name, file] of [
    ["q1-avant-native", FIXTURE_Q1],
    ["dossier-wide-arrows", FIXTURE_WIDE],
  ] as const) {
    for (const width of [412, 390] as const) {
      it(`${name} composed dossier prepares cleanly at ${width} px with readable scale and zero overlaps`, () => {
        const sceneDoc = loadScene(file);
        const prepared = prepareDossierDiagram(name, name, sceneDoc, { targetWidth: width });
        expect(prepared.expanded.scene.r7Connectors).toBe(true);
        const scale = Number(prepared.expanded.svg.match(/data-display-scale="([\d.]+)"/)?.[1]);
        expect(scale).toBeGreaterThanOrEqual(0.45);
        const cards = prepared.expanded.scene.nodes.filter((n) => n.kind === "card").map((n) => n.rect);
        const labels = prepared.expanded.scene.labels;
        for (let i = 0; i < labels.length; i += 1) {
          for (const card of cards) expect(overlapArea(labels[i]!.box, card)).toBe(0);
          for (let j = i + 1; j < labels.length; j += 1) expect(overlapArea(labels[i]!.box, labels[j]!.box)).toBe(0);
        }
      });
    }
  }
});

describe("r7 governance reference stays unchanged", () => {
  it("r7 governance satisfies straight, on-route, and zero pill-card/pill-pill overlap at 1440", () => {
    const source = JSON.parse(readFileSync(FIXTURE_GOV, "utf8")) as {
      documentId: string;
      schemaVersion: unknown;
      revision: number;
      profileRefs: string[];
      typeDefinitions: Record<string, unknown>;
      entities: Record<string, unknown>;
      relations: RawScene["relations"];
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
    const { parentOf, relMeta } = relationMeta(governanceDocument.relations);
    checkSceneInvariants(scene, relMeta, parentOf, {
      strictLongestCenter: false,
      checkBorderRun24: false,
      checkCardMargin8: false,
      checkForeignLinkOverlap: false,
    });
  });
});
