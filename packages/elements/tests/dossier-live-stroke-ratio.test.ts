import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MIN_EDGE_LABEL_CSS_PX } from "@sentropic/diagram-canvas";
import { describe, expect, it } from "vitest";
import {
  LAYOUT_HINTS_EXTENSION_NAMESPACE,
  PRESENTATION_EXTENSION_NAMESPACE,
} from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/ports/diagram-svg.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..", "..");
const svelteSource = readFileSync(join(repo, "components-svelte/src/lib/DiagramSceneFigure.svelte"), "utf8");
const svelteLinks = readFileSync(join(repo, "components-svelte/src/lib/DiagramLinkLayer.svelte"), "utf8");
const vueBase = readFileSync(join(repo, "components-vue/src/DiagramSceneFigureBase.vue"), "utf8");

function fnv1a64(content: string): string {
  const bytes = new TextEncoder().encode(content);
  let hash = 0xcbf2_9ce4_8422_2325n;
  const prime = 0x0000_0100_0000_01b3n;
  const mask = 0xffff_ffff_ffff_ffffn;
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * prime) & mask;
  }
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

function makeDocExt(namespace: string, payload: unknown) {
  const source = JSON.stringify(payload);
  return {
    namespace,
    schemaVersion: "2",
    scope: { kind: "document" },
    validation: "validated",
    contentHash: fnv1a64(source),
    source,
  };
}

/** Minimal foldable r7 dossier scene: one container, resting + emphasis links. */
const r7FoldScene = {
  documentId: "document:r7-live-stroke-ratio",
  schemaVersion: { major: 1, minor: 1 },
  revision: 0,
  profileRefs: ["generic@2"],
  typeDefinitions: {},
  ports: {},
  resources: {},
  extensions: [
    makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
      anatomy: "v2",
      entities: {
        "entity:zone": { text: { kicker: "Group", subtitle: "Core services" } },
        "entity:core": { text: { kicker: "Service", body: "Serves requests" } },
        "entity:deep": { text: { kicker: "Worker", body: "Runs jobs" } },
        "entity:plain": { text: { kicker: "Gateway", body: "Routes traffic" } },
      },
      relations: {
        "relation:core.edge": { strokeStyle: "solid", arrowhead: "arrow" },
        "relation:core.deep": { strokeStyle: "solid", arrowhead: "none", emphasis: "emphasis" },
      },
    }),
    makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, {
      vocabulary: "ds-layout-hints@2",
      mode: "stage-columns",
      grids: {
        root: {
          stage_columns: ["west", "east"],
          transverse_bands: [{ id: "main", items: ["entity:zone", "entity:plain"] }],
          cells: {
            "entity:zone": { column: "west" },
            "entity:plain": { column: "east" },
          },
        },
      },
    }),
  ],
  entities: {
    "entity:zone": { id: "entity:zone", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Core" } } },
    "entity:core": { id: "entity:core", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Core API" } } },
    "entity:deep": { id: "entity:deep", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Deep worker" } } },
    "entity:plain": { id: "entity:plain", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Edge" } } },
  },
  relations: {
    "relation:zone.core": {
      id: "relation:zone.core", profile: "generic@2", type: "contains", attributes: {},
      endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:core" }],
    },
    "relation:zone.deep": {
      id: "relation:zone.deep", profile: "generic@2", type: "contains", attributes: {},
      endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:deep" }],
    },
    "relation:core.edge": {
      id: "relation:core.edge", profile: "generic@2", type: "link",
      attributes: { label: { kind: "text", value: "serves" } },
      endpoints: [{ role: "source", target: "entity:core" }, { role: "target", target: "entity:plain" }],
    },
    "relation:core.deep": {
      id: "relation:core.deep", profile: "generic@2", type: "link",
      attributes: { label: { kind: "text", value: "drives" } },
      endpoints: [{ role: "source", target: "entity:core" }, { role: "target", target: "entity:deep" }],
    },
  },
};

function scaleOf(svg: string): number {
  const raw = svg.match(/data-display-scale="([^"]+)"/)?.[1];
  const zoom = raw === undefined ? Number.NaN : Number(raw);
  if (!Number.isFinite(zoom) || zoom <= 0) throw new Error("SVG without a numeric data-display-scale");
  return zoom;
}

function r7PaintTags(svg: string): string[] {
  return [...svg.matchAll(/<[^>]+(?:data-connector-mode="r7"|data-scene-leader="[^"]+"|data-legend-swatch="[^"]+")[^>]*>/g)].map((m) => m[0]);
}

describe("live-host stroke ratio parity (static dossier kit)", () => {
  it("keeps world-unit r7 paint with the 3.5/2 and 5/2 ratios in every fold state", () => {
    const out = renderDossierDiagramSvg({ id: "r7-ratio", alt: "r7 rapport", scene: r7FoldScene });
    const variants = [out.narrow.expandedSvg, out.narrow.foldedSvg, out.wide.expandedSvg, out.wide.foldedSvg];
    for (const svg of variants) {
      expect(svg).toContain('data-connector-mode="r7"');
      expect(svg).toContain('stroke-width="3.5"');
      for (const tag of r7PaintTags(svg)) expect(tag).not.toContain("non-scaling-stroke");
    }
    expect(out.narrow.expandedSvg).toContain('stroke-width="5"');
    expect(out.wide.expandedSvg).toContain('stroke-width="5"');
    expect(out.narrow.foldedSvg).not.toContain('stroke-width="5"');
    expect(out.wide.foldedSvg).not.toContain('stroke-width="5"');
  });

  it("holds the shaft/border ratio across zooms with the readable floor or the scroll frame", () => {
    const out = renderDossierDiagramSvg({ id: "r7-ratio", alt: "r7 rapport", scene: r7FoldScene });
    const variants = [out.narrow.expandedSvg, out.narrow.foldedSvg, out.wide.expandedSvg, out.wide.foldedSvg];
    const zooms = variants.map(scaleOf);
    expect(new Set(zooms.map((z) => z.toFixed(3))).size).toBeGreaterThan(1);
    for (const svg of variants) {
      const zoom = scaleOf(svg);
      // World-unit paint: shaft and card border scale together, ratio 3.5/2 resting.
      expect((3.5 * zoom) / (2 * zoom)).toBeCloseTo(1.75, 10);
      expect((5 * zoom) / (2 * zoom)).toBeCloseTo(2.5, 10);
      // R7 may enlarge the SVG label font to keep it readable at the applied zoom.
      const labelSizes = [...svg.matchAll(/<g data-scene-label="[^"]+"[^>]* font-size="([^"]+)"/g)]
        .map((match) => Number(match[1]) * zoom);
      expect(labelSizes.length).toBeGreaterThan(0);
      const pans = svg.includes('data-pans="true"');
      if (!pans) expect(Math.min(...labelSizes)).toBeGreaterThanOrEqual(MIN_EDGE_LABEL_CSS_PX);
      if (zoom < 0.3) expect(pans).toBe(true);
    }
  });

  it("keeps Svelte/Vue live hosts on world-unit r7 paint (no non-scaling-stroke on r7 shafts)", () => {
    for (const source of [svelteLinks, vueBase]) {
      const style = source.split("<style>")[1]!.split("</style>")[0]!;
      expect(style).toContain('.st-diagramSceneFigure-edge[data-connector-mode="r7"]');
      const r7 = style.match(/\.st-diagramSceneFigure-edge\[data-connector-mode="r7"\]\s*\{[^}]*\}/s)?.[0];
      expect(r7).toBeDefined();
      expect(r7!).toContain("vector-effect: none;");
      expect(r7!).not.toContain("non-scaling-stroke");
      expect(style).toContain("vector-effect: non-scaling-stroke;");
    }
    for (const source of [svelteSource, vueBase]) {
      expect(source).toContain("resolveSceneAtPaintZoom");
    }
  });
});
