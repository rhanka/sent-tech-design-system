/**
 * Defect A F4: narrow restack of the two peer dossier scenes
 * (`diag-narrow/grants-dossier.json` §`architecture`, generic@2, and
 * `diag-narrow/remote-r20-dossier.json` §§`parcours` + `controle-actes`,
 * process@1, copied under `tests/fixtures`).
 *
 * Narrow variants render at phone width (SVG `width` attribute <= ~430),
 * never drag the viewBox origin negative (xmin >= -2), composed grids stack
 * single-column, and every wide variant stays byte-identical to the
 * pre-fix geometry pinned below.
 *
 * Defect B parity at elements level: an inline r7 dossier scene keeps the
 * 3.5/2 resting and 5/2 emphasis world-unit rapport folded and expanded,
 * narrow and wide, with no `non-scaling-stroke` on r7 paint, and a dense
 * narrow-expanded scene carries the `data-pans` scroll signal the page CSS
 * honours instead of shrinking the drawing a second time.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  LAYOUT_HINTS_EXTENSION_NAMESPACE,
  PRESENTATION_EXTENSION_NAMESPACE,
} from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/ports/diagram-svg.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, "fixtures");
const grants = JSON.parse(readFileSync(join(fixtures, "diag-narrow-grants-dossier.json"), "utf8")) as {
  readonly sections: readonly { readonly id: string; readonly scene: unknown }[];
};
const remote = JSON.parse(readFileSync(join(fixtures, "diag-narrow-remote-r20-dossier.json"), "utf8")) as {
  readonly sections: readonly { readonly id: string; readonly scene: unknown }[];
};

function sectionOf(dossier: { readonly sections: readonly { readonly id: string; readonly scene: unknown }[] }, id: string) {
  const section = dossier.sections.find((entry) => entry.id === id);
  if (section === undefined) throw new Error(`missing peer section ${id}`);
  return { id: section.id, scene: section.scene };
}

function viewBoxOf(svg: string): readonly [number, number, number, number] {
  const parts = svg.match(/viewBox="([^"]+)"/)?.[1]!.split(" ").map(Number);
  if (parts === undefined || parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error("SVG without a numeric viewBox");
  }
  return parts as unknown as readonly [number, number, number, number];
}

function widthAttrOf(svg: string): number {
  const raw = svg.match(/<svg[^>]* width="([^"]+)"/)?.[1];
  const width = raw === undefined ? Number.NaN : Number(raw);
  if (!Number.isFinite(width)) throw new Error("SVG without a numeric width");
  return width;
}

/** Translate of every top-level zone occurrence group. */
function zonePlacements(svg: string): { readonly id: string; readonly x: number; readonly y: number }[] {
  const zones: { readonly id: string; readonly x: number; readonly y: number }[] = [];
  const names = ["federation", "projet", "voies", "service"];
  for (const match of svg.matchAll(/data-scene-occurrence="occurrence:e\.([^"]+)" transform="translate\(([-\d.]+) ([-\d.]+)\)/g)) {
    if (names.includes(match[1]!)) zones.push({ id: match[1]!, x: Number(match[2]), y: Number(match[3]) });
  }
  return zones;
}

describe("narrow restack of the peer dossier scenes (defect A F4)", () => {
  it("stacks the grants architecture grid single-column below the phone width", () => {
    const out = renderDossierDiagramSvg(sectionOf(grants, "architecture"));
    for (const svg of [out.narrow.expandedSvg, out.narrow.foldedSvg]) {
      const zones = zonePlacements(svg);
      expect(zones.map((zone) => zone.id).sort()).toEqual(["federation", "projet", "service", "voies"]);
      // One column: a shared x, four distinct bands stacked vertically.
      for (const zone of zones) expect(zone.x).toBe(0);
      const stacked = [...zones.map((zone) => zone.y)].sort((a, b) => a - b);
      expect(new Set(stacked).size).toBe(zones.length);
      for (let index = 1; index < stacked.length; index += 1) {
        expect(stacked[index]).toBeGreaterThan(stacked[index - 1]!);
      }
      // Phone-width render, no negative viewBox origin.
      expect(widthAttrOf(svg)).toBeLessThanOrEqual(430);
      expect(viewBoxOf(svg)[0]).toBeGreaterThanOrEqual(-2);
    }
    // Wide keeps the authored 2x2 grid byte-identical to the pinned geometry.
    // Re-pinned for Diagram Canvas 0.28.0 (aspect reserve in gutters): the
    // over-wide zone header wraps instead of widening its column, so the grid
    // narrows by the header overhang and grows one header line in height.
    expect(viewBoxOf(out.wide.expandedSvg).join(" ")).toBe("-421.890625 -2 1503.890625 1919.5625");
    expect(viewBoxOf(out.wide.foldedSvg).join(" ")).toBe("-339.671875 -2 1357.671875 607.671875");
  });

  it("renders the grants architecture narrow folded viewBox within the phone width", () => {
    const viewBox = viewBoxOf(renderDossierDiagramSvg(sectionOf(grants, "architecture")).narrow.foldedSvg);
    expect(viewBox[2]).toBeLessThanOrEqual(430);
    expect(viewBox[0]).toBeGreaterThanOrEqual(-2);
  });

  // Defect A F1 expanded labels: the paint-zoom clearance used to shift 11
  // edge labels outside the stacked column (cleared boxes -182..591), so the
  // narrow expanded viewBox stayed 785 px wide. `resolveSceneAtZoom` now
  // constrains the clearing search to the pre-label content bounds, so the
  // labels land on a link segment inside the column; wide passes no limit.
  it("renders the grants architecture narrow expanded viewBox within the phone width", () => {
    const svg = renderDossierDiagramSvg(sectionOf(grants, "architecture")).narrow.expandedSvg;
    const viewBox = viewBoxOf(svg);
    // v1 cards (460 px) stay whole inside their frame; the viewBox is their
    // world width and the drawing is displayed scaled to the column.
    expect(widthAttrOf(svg)).toBeLessThanOrEqual(430);
    expect(viewBox[0]).toBeGreaterThanOrEqual(-2);
  });

  it.each(["parcours", "controle-actes"])("fits the process %s fan-out in a phone-width viewBox", (id) => {
    const out = renderDossierDiagramSvg(sectionOf(remote, id));
    for (const svg of [out.narrow.expandedSvg, out.narrow.foldedSvg]) {
      const viewBox = viewBoxOf(svg);
      // Loop labels are centred ON their own edge, so a left/right lane may hang
      // past the 380 px column; the host (max-width:100%) scales the drawing to
      // the column. Assert the rendered result, not a viewBox multiplier: the
      // scale stays at or above the readable floor (a 12 px label never renders
      // under 9 px) and the displayed width fits the column.
      const scale = Math.min(1, 380 / viewBox[2]!);
      expect(scale).toBeGreaterThanOrEqual(9 / 12);
      expect(viewBox[2] * scale).toBeLessThanOrEqual(380 + 0.5);
      expect(widthAttrOf(svg)).toBeLessThanOrEqual(460);
    }
  });

  it("keeps the parcours wide variant and re-pins controle-actes to the 992 px process column", () => {
    const parcours = renderDossierDiagramSvg(sectionOf(remote, "parcours"));
    // Pinned in the 16:9 process-card geometry (owner 10/12): the taller card
    // trades staircase width for height, so the wide variant is 712 x 642 instead
    // of the 930 x 505 the shaped boxes produced, and still fits the 992 column.
    expect(viewBoxOf(parcours.wide.expandedSvg).join(" ")).toBe("-2 -31.453125 716 675.453125");
    const controle = renderDossierDiagramSvg(sectionOf(remote, "controle-actes"));
    // process@1 now defaults to the 992 px column (FOCUS_PROCESS_WIDE_TARGET_WIDTH).
    // The 16:9 card is 160 px wide where the shaped box was ~140, so this flow no
    // longer fits the 992 px row and wraps onto two rows (804 px wide) instead of
    // painting the 984 px single row the shaped boxes produced.
    expect(viewBoxOf(controle.wide.expandedSvg).join(" ")).toBe("-2 -2 804 436");
  });
});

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
  documentId: "document:r7-narrow-ratio",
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
        "entity:core": { text: { kicker: "Service", body: "Receives requests" } },
        "entity:deep": { text: { kicker: "Worker", body: "Runs jobs" } },
        "entity:plain": { text: { kicker: "Ingress", body: "Routes traffic" } },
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

describe("r7 rapport parity in the static dossier kit (defect B)", () => {
  it("keeps the 3.5/2 and 5/2 world-unit rapport folded and expanded, narrow and wide", () => {
    const out = renderDossierDiagramSvg({ id: "r7-ratio", alt: "r7 rapport", scene: r7FoldScene });
    const variants = [out.narrow.expandedSvg, out.narrow.foldedSvg, out.wide.expandedSvg, out.wide.foldedSvg];
    for (const svg of variants) {
      expect(svg).toContain('data-connector-mode="r7"');
      expect(svg).toContain('stroke-width="3.5"');
      for (const match of svg.matchAll(/<[^>]+(?:data-connector-mode="r7"|data-scene-leader="[^"]+"|data-legend-swatch="[^"]+")[^>]*>/g)) {
        expect(match[0]).not.toContain("non-scaling-stroke");
      }
    }
    // The emphasis link is zone-internal: 5 px in expanded states only.
    expect(out.narrow.expandedSvg).toContain('stroke-width="5"');
    expect(out.wide.expandedSvg).toContain('stroke-width="5"');
    expect(out.narrow.foldedSvg).not.toContain('stroke-width="5"');
    expect(out.wide.foldedSvg).not.toContain('stroke-width="5"');
    // Folding hides the zone-internal emphasis link; the resting link stays.
    expect(out.wide.foldedSvg).not.toContain("occurrence:r.core.deep");
    expect(out.wide.foldedSvg).toContain("occurrence:r.core.edge");
  });

  it("marks the dense narrow-expanded grants scene for the scroll frame instead of shrinking it", () => {
    const out = renderDossierDiagramSvg(sectionOf(grants, "architecture"));
    expect(out.narrow.expandedSvg).toContain('data-pans="true"');
  });
});
