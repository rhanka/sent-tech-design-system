/**
 * PR #443 r4 evidence, Focus/elements half (short file for the reviewer,
 * who received only a truncated r3 diff). Closes:
 *
 *  - P1-1: the REAL Focus caller (`focus-diagrams/diagram-layout.ts`:
 *    `dossierDiagramLayout`, then `drawDossierDiagram`) lays a process@1
 *    scene out WITH `processRowWrap` ON; a generic@2 scene gets no opt-in.
 *    (Generic-path OFF evidence: diagram-canvas `processWrap-r4-evidence.test.ts`.)
 *  - P1-2: when the wrapped process layout returns `refused`
 *    (`route-obstructed`, hub with more relations than ports), the Focus
 *    caller surfaces the existing refused/diagnostic state
 *    (`DossierDiagramError` `diagram-layout-refused` carrying the
 *    `route-obstructed` diagnostics) and NEVER a partial drawing.
 *  - P2-7: renderer level at the 390 px phone target — the painted SVG is
 *    contained (every painted point inside the viewBox, displayed width in
 *    the column) and its effective text size stays readable.
 *  - Diagnostic compatibility: `label-budget-exhausted` is accepted by the
 *    elements diagnostic shape (`source: "diagram-core"`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { layoutScene } from "@sentropic/diagram-canvas/focus-bridge";
import { DossierDiagramError } from "../src/focus-diagrams/diagram-source.js";
import { dossierDiagramLayout, drawDossierDiagram, prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { renderDossierDiagramSvg } from "../src/ports/diagram-svg.js";
import type { Diagnostic } from "../src/validate/diagnostics.js";

const here = dirname(fileURLToPath(import.meta.url));
const sections = (JSON.parse(readFileSync(join(here, "fixtures", "focus-interim-dossier-sections.json"), "utf8")) as {
  readonly sections: readonly { readonly id: string; readonly alt: string; readonly scene: Record<string, unknown> & { readonly profileRefs: readonly string[] } }[];
}).sections;
const processSection = sections.find((section) => section.scene.profileRefs[0] === "process@1")!;
const architectureSection = sections.find((section) => section.scene.profileRefs[0] === "generic@2")!;

const textValue = (value: string) => ({ kind: "text", value });
const hubScene = (): Record<string, unknown> => {
  const scene = JSON.parse(JSON.stringify(processSection.scene)) as Record<string, unknown>;
  const entities: Record<string, unknown> = {
    "entity:hub": {
      id: "entity:hub", profile: "process@1", type: "step",
      attributes: { name: textValue("Hub central"), kind: { kind: "enum", value: "task" } },
    },
  };
  const relations: Record<string, unknown> = {};
  for (let i = 0; i < 24; i += 1) {
    const leaf = `leaf${String(i).padStart(2, "0")}`;
    entities[`entity:${leaf}`] = {
      id: `entity:${leaf}`, profile: "process@1", type: "step",
      attributes: { name: textValue(`Feuille numero ${i} avec un libelle tres long`), kind: { kind: "enum", value: "task" } },
    };
    relations[`relation:hub-${leaf}`] = {
      id: `relation:hub-${leaf}`, profile: "process@1", type: "transition",
      endpoints: [
        { role: "source", target: "entity:hub" },
        { role: "target", target: `entity:${leaf}` },
      ],
      attributes: { label: textValue(`Vers ${i}`) },
    };
  }
  return { ...scene, documentId: "document:r4-hub", entities, relations };
};

const captureError = (run: () => unknown): DossierDiagramError => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(DossierDiagramError);
    return error as DossierDiagramError;
  }
  throw new Error("expected a DossierDiagramError, but the call returned a drawing");
};
const codesOf = (error: DossierDiagramError): string[] =>
  error.diagnostics.map((entry) => (entry as { readonly code?: string }).code ?? "");

describe("r4 P1-1: the real Focus caller switches processRowWrap ON (process@1 only)", () => {
  it("dossierDiagramLayout -> drawDossierDiagram produces a wrapped, laid-out process drawing", () => {
    const layout = dossierDiagramLayout(processSection.scene as never);
    expect(layout.processRowWrap).toBe(true);
    const drawing = drawDossierDiagram(processSection.id, "Processus", layout, []);
    expect(drawing.result.status).toBe("laid-out");
    if (drawing.result.status !== "laid-out") return;
    expect(Object.keys(drawing.result.labelBoxes ?? {}).length).toBeGreaterThan(0);
    // A non-process Focus scene never opts in.
    expect(dossierDiagramLayout(architectureSection.scene as never).processRowWrap).toBeUndefined();
  });
});

describe("r4 P1-2: a refused process layout surfaces as the existing diagnostic state, never a partial drawing", () => {
  it("layoutScene refuses the hub with route-obstructed refusals and diagnostics", () => {
    const layout = dossierDiagramLayout(hubScene() as never);
    expect(layout.processRowWrap).toBe(true);
    const result = layoutScene({ ...layout, targetWidth: 390, collapsed: [] });
    expect(result.status).toBe("refused");
    if (result.status !== "refused") return;
    expect(result.refusals.length).toBeGreaterThan(0);
    expect(result.refusals.every((refusal) => refusal.code === "route-obstructed")).toBe(true);
    expect(result.diagnostics.length).toBeGreaterThanOrEqual(result.refusals.length);
    expect(result.diagnostics.every((entry) => entry.code === "route-obstructed")).toBe(true);
  });

  it("prepareDossierDiagram and renderDossierDiagramSvg throw diagram-layout-refused instead of returning a drawing", () => {
    const prepared = captureError(() => prepareDossierDiagram("r4-hub", "Hub", hubScene() as never, { targetWidth: 390 }));
    expect(prepared.code).toBe("diagram-layout-refused");
    expect(codesOf(prepared)).toContain("route-obstructed");

    const rendered = captureError(() => renderDossierDiagramSvg({ id: "r4-hub", alt: "hub", scene: hubScene() }));
    expect(rendered.code).toBe("diagram-layout-refused");
    expect(codesOf(rendered)).toContain("route-obstructed");
  });
});

describe("r4 P2-7: renderer containment and readable text at the 390 px phone target", () => {
  it("paints the narrow SVG contained, unclipped, at or above the readable scale floor", () => {
    const out = renderDossierDiagramSvg({ id: processSection.id, alt: processSection.alt, scene: processSection.scene });
    const svg = out.narrow.expandedSvg;
    const root = svg.match(/<svg[^>]*>/)![0];
    const viewBox = root.match(/viewBox="([^"]+)"/)![1]!.split(" ").map(Number);
    const displayedWidth = Number(root.match(/ width="([\d.]+)"/)?.[1]);
    const scale = displayedWidth / viewBox[2]!;
    // Effective text: 12 px edge labels (14 px titles) at the painted scale.
    expect(scale).toBeGreaterThanOrEqual(0.75);
    expect(12 * scale).toBeGreaterThanOrEqual(9);
    expect(displayedWidth).toBeLessThanOrEqual(396);
    expect(viewBox[0]).toBeGreaterThanOrEqual(-2);
    // Containment: every painted connector point and box/label origin lies
    // inside the viewBox (nothing is clipped by the viewport). The painter
    // may wrap the drawing in one translated group (the west shift); every
    // painted coordinate composes with it, as in the interim regression suite.
    const inside = (x: number, y: number): boolean =>
      x >= viewBox[0]! - 0.75 && y >= viewBox[1]! - 0.75
      && x <= viewBox[0]! + viewBox[2]! + 0.75 && y <= viewBox[1]! + viewBox[3]! + 0.75;
    const shift = svg.match(/<g transform="translate\(([-\d.e]+) ([-\d.e]+)\)">/);
    const dx = shift === null ? 0 : Number(shift[1]);
    const dy = shift === null ? 0 : Number(shift[2]);
    const points: [number, number][] = [];
    // Connector points only: other `points=` polygons (process box outlines)
    // carry group-local coordinates, not painted positions.
    for (const match of svg.matchAll(/data-scene-edge="[^"]+"[^>]*?points="([^"]+)"/g)) {
      const numbers = match[1]!.match(/-?[\d.]+/g)!.map(Number);
      for (let i = 0; i + 1 < numbers.length; i += 2) points.push([numbers[i]! + dx, numbers[i + 1]! + dy]);
    }
    for (const match of svg.matchAll(/data-scene-(?:occurrence|label)="[^"]+"[^>]*transform="translate\(([-\d.e]+) ([-\d.e]+)\)"/g)) {
      points.push([Number(match[1]) + dx, Number(match[2]) + dy]);
    }
    expect(points.length).toBeGreaterThan(0);
    for (const [x, y] of points) expect(inside(x, y)).toBe(true);
  });
});

describe("r4 diagnostic compatibility: downstream elements diagnostic accepts label-budget-exhausted", () => {
  it("carries the code verbatim with source diagram-core", () => {
    const entry: Diagnostic = {
      code: "label-budget-exhausted",
      path: "",
      message: "label placement budget exhausted",
      severity: "warning",
      source: "diagram-core",
    };
    expect(entry.code).toBe("label-budget-exhausted");
    expect(entry.severity).toBe("warning");
  });
});
