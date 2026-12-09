/**
 * Lot R2 asserted at the elements port (RD-26 T-10): a `generic@2` dossier
 * scene with full cards and no authored link style is painted as r7 —
 * `data-connector-mode="r7"` on every link, one closed head per link, no
 * `marker-end` arrow and 18-unit labels — where the predicate of R26-06
 * (`isR7ConnectorPresentation`) now takes that route for every architecture
 * scene, full cards included.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { drawDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";

const here = dirname(fileURLToPath(import.meta.url));

interface DossierSection {
  readonly id: string;
  readonly scene?: unknown;
}

/** The one diagram section of a dossier fixture file. */
function diagramSectionOf(path: string): DossierSection {
  const dossier = JSON.parse(readFileSync(path, "utf8")) as {
    readonly sections?: readonly DossierSection[];
    readonly dossier?: { readonly sections?: readonly DossierSection[] };
  };
  const sections = dossier.sections ?? dossier.dossier?.sections ?? [];
  const section = sections.find((entry) => entry.scene !== undefined);
  if (section === undefined) throw new Error(`no diagram section in ${path}`);
  return section;
}

function assertR7(svg: string, label: string): void {
  const links = [...svg.matchAll(/<path [^>]*data-scene-edge="[^"]*"[^>]*>/g)].map((match) => match[0]);
  expect(links.length, `${label}: links`).toBeGreaterThan(0);
  for (const link of links) expect(link, `${label}: every link is r7`).toContain('data-connector-mode="r7"');
  const heads = [...svg.matchAll(/data-head-for="[^"]*"/g)];
  expect(heads.length, `${label}: one head per link`).toBe(links.length);
  expect(svg, `${label}: no marker arrow`).not.toContain('marker-end="url(#scene-arrow)"');
  const labels = [...svg.matchAll(/<g [^>]*data-scene-label="[^"]*"[^>]*>/g)].map((match) => match[0]);
  expect(labels.length, `${label}: labels`).toBeGreaterThan(0);
  for (const group of labels) expect(group, `${label}: label size`).toContain('font-size="18"');
}

describe("the r7 route of a full-card architecture dossier scene (R26-10 / RD-26)", () => {
  it("paints the arch-hinted-narrow fixture as r7 in its wide drawing (T-10)", () => {
    const section = diagramSectionOf(join(here, "browser", "diagram-reference", "fixtures", "arch-hinted-narrow.json"));
    const { layout } = prepareDossierDiagram(section.id, "", section.scene as never);
    const drawing = drawDossierDiagram(section.id, "", layout, []);
    assertR7(drawing.svg, "arch-hinted-narrow");
  });

  it("paints the five-zone narrow dossier fixture as r7 (T-10)", () => {
    const section = diagramSectionOf(join(here, "fixtures", "diag-narrow-five-zones-no-stacks-dossier.json"));
    const { layout } = prepareDossierDiagram(section.id, "", section.scene as never);
    const drawing = drawDossierDiagram(section.id, "", layout, []);
    assertR7(drawing.svg, "diag-narrow-five-zones-no-stacks");
  });
});
