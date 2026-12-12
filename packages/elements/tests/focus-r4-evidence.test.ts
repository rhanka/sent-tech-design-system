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
 *  - P2-7: renderer level at the 390 px phone target — every painted
 *    element's full bounding box (stroke included, transforms composed)
 *    lies within the viewBox, and the smallest EMITTED font size at the
 *    painted scale stays readable (strengthened in r5).
 *  - Diagnostic compatibility: `label-budget-exhausted` is accepted by the
 *    elements diagnostic shape (`source: "diagram-core"`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { CARD_GEOMETRY, defaultCardMeasure, sceneCardMeasure } from "@sentropic/diagram-canvas/diagramCardModel";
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
  it("every painted element's bounding box lies within the viewBox, and font-size × scale is readable", () => {
    const out = renderDossierDiagramSvg({ id: processSection.id, alt: processSection.alt, scene: processSection.scene });
    const svg = out.narrow.expandedSvg;
    const rootAttrs: Record<string, string> = {};
    for (const match of svg.match(/<svg[^>]*>/)![0]!.matchAll(/([\w-]+)="([^"]*)"/g)) rootAttrs[match[1]!] = match[2]!;
    const viewBox = rootAttrs.viewBox!.split(" ").map(Number) as [number, number, number, number];
    const displayedWidth = Number(rootAttrs.width);
    const scale = Number(rootAttrs["data-display-scale"]);
    // The 390 px phone target: viewport width attribute, the printed scale
    // agrees with width/viewBox, and the fit (bounds width ≤ 390, viewBox
    // padded by 4 user units) keeps the displayed width within 390 + 4·scale.
    expect(rootAttrs["data-viewport-width"]).toBe("390");
    expect(scale).toBeGreaterThan(0);
    expect(Math.abs(displayedWidth / viewBox[2] - scale)).toBeLessThan(0.002);
    expect(displayedWidth).toBeLessThanOrEqual(390 + 4 * scale + 0.5);

    // Parse the painted SVG composing nested translate() groups (the only
    // transforms the painter emits), skipping <defs> templates. Every
    // painted rect/polygon/polyline/path/line/circle/text contributes its
    // full bounding box, expanded by half its stroke width (in viewBox
    // units for non-scaling strokes). Text widths use the production
    // measurer (sceneCardMeasure over defaultCardMeasure, advances scaled
    // linearly from the role size to the emitted font size).
    const measure = sceneCardMeasure(defaultCardMeasure);
    const textWidth = (text: string, fontSize: number): number => {
      const role = fontSize >= 14 ? "title" : "body";
      const roleSize = role === "title" ? CARD_GEOMETRY.title.size : CARD_GEOMETRY.body.size;
      const widths = measure(text, role, Number.MAX_SAFE_INTEGER, 1).lineWidths ?? [text.length * roleSize];
      return Math.max(...widths) * (fontSize / roleSize);
    };
    interface PaintedBox { readonly kind: string; readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }
    const boxes: PaintedBox[] = [];
    const fontSizes = new Set<number>();
    const stack: { dx: number; dy: number; fontSize: number | undefined; inDefs: boolean }[] = [{ dx: 0, dy: 0, fontSize: undefined, inDefs: false }];
    const pendingTexts: { attrs: Record<string, string>; dx: number; dy: number; fontSize: number; parts: string[] }[] = [];
    const parseTag = (token: string): { name: string; attrs: Record<string, string>; closing: boolean; selfClosing: boolean } => {
      const attrs: Record<string, string> = {};
      for (const match of token.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[match[1]!] = match[2]!;
      return { name: token.replace(/^<\/?/, "").split(/[\s/>]/)[0]!, attrs, closing: token.startsWith("</"), selfClosing: token.endsWith("/>") };
    };
    for (const token of svg.match(/<[^>]+>|[^<]+/g) ?? []) {
      if (!token.startsWith("<")) {
        const pending = pendingTexts[pendingTexts.length - 1];
        if (pending !== undefined) pending.parts.push(token);
        continue;
      }
      const tag = parseTag(token);
      const cur = stack[stack.length - 1]!;
      if (tag.closing) {
        if (tag.name === "g" || tag.name === "defs" || tag.name === "svg") stack.pop();
        if (tag.name === "text" || tag.name === "tspan") {
          const pending = pendingTexts.pop();
          if (pending !== undefined) {
            const text = pending.parts.join("").trim().replace(/\s+/g, " ");
            if (text.length > 0) {
              const width = textWidth(text, pending.fontSize);
              const anchor = pending.attrs["text-anchor"] ?? "start";
              const x = Number(pending.attrs.x ?? 0) + pending.dx;
              const y = Number(pending.attrs.y ?? 0) + pending.dy;
              const x0 = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
              boxes.push({ kind: "text", x0, y0: y - pending.fontSize * 0.85, x1: x0 + width, y1: y + pending.fontSize * 0.25 });
            }
          }
        }
        continue;
      }
      if (tag.name === "svg") { stack.push({ dx: 0, dy: 0, fontSize: undefined, inDefs: false }); continue; }
      if (tag.name === "defs") { if (!tag.selfClosing) stack.push({ dx: cur.dx, dy: cur.dy, fontSize: cur.fontSize, inDefs: true }); continue; }
      if (tag.name === "g") {
        let dx = cur.dx;
        let dy = cur.dy;
        const translate = tag.attrs.transform?.match(/translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)/) ?? undefined;
        if (translate !== undefined) { dx += Number(translate[1]); dy += Number(translate[2]); }
        if (!tag.selfClosing) stack.push({ dx, dy, fontSize: tag.attrs["font-size"] !== undefined ? Number(tag.attrs["font-size"]) : cur.fontSize, inDefs: cur.inDefs });
        continue;
      }
      if (tag.name === "text" || tag.name === "tspan") {
        const fontSize = tag.attrs["font-size"] !== undefined ? Number(tag.attrs["font-size"]) : (cur.fontSize ?? 12);
        if (!cur.inDefs) fontSizes.add(fontSize);
        pendingTexts.push({ attrs: tag.attrs, dx: cur.dx, dy: cur.dy, fontSize, parts: [] });
        continue;
      }
      if (cur.inDefs) continue;
      const strokeWidth = tag.attrs["stroke-width"] !== undefined ? Number(tag.attrs["stroke-width"]) : 0;
      const pad = tag.attrs.stroke !== undefined && tag.attrs.stroke !== "none" && strokeWidth > 0
        ? (strokeWidth / 2) * (tag.attrs["vector-effect"] === "non-scaling-stroke" ? 1 / scale : 1)
        : 0;
      const addPoints = (points: readonly (readonly [number, number])[]): void => {
        if (points.length === 0) return;
        boxes.push({
          kind: tag.name,
          x0: Math.min(...points.map((point) => point[0])) - pad,
          y0: Math.min(...points.map((point) => point[1])) - pad,
          x1: Math.max(...points.map((point) => point[0])) + pad,
          y1: Math.max(...points.map((point) => point[1])) + pad,
        });
      };
      if (tag.name === "rect") {
        const x = Number(tag.attrs.x ?? 0) + cur.dx;
        const y = Number(tag.attrs.y ?? 0) + cur.dy;
        addPoints([[x, y], [x + Number(tag.attrs.width ?? 0), y + Number(tag.attrs.height ?? 0)]]);
      } else if (tag.name === "polygon" || tag.name === "polyline") {
        const numbers = (tag.attrs.points ?? "").match(/-?[\d.]+(?:e[+-]?\d+)?/gi)?.map(Number) ?? [];
        const points: [number, number][] = [];
        for (let i = 0; i + 1 < numbers.length; i += 2) points.push([numbers[i]! + cur.dx, numbers[i + 1]! + cur.dy]);
        addPoints(points);
      } else if (tag.name === "path") {
        const d = tag.attrs.d ?? "";
        const points: [number, number][] = [];
        const parts = d.match(/[MLHVQZC]|-?[\d.]+(?:e[+-]?\d+)?/gi) ?? [];
        let cx = 0;
        let cy = 0;
        let cmd = "M";
        for (let i = 0; i < parts.length;) {
          const part = parts[i]!;
          if (/^[MLHVQZC]$/i.test(part)) { cmd = part.toUpperCase(); i += 1; if (cmd === "Z") continue; }
          if (cmd === "M" || cmd === "L") { cx = Number(parts[i]); cy = Number(parts[i + 1]); i += 2; points.push([cx + cur.dx, cy + cur.dy]); if (cmd === "M") cmd = "L"; }
          else if (cmd === "H") { cx = Number(parts[i]); i += 1; points.push([cx + cur.dx, cy + cur.dy]); }
          else if (cmd === "V") { cy = Number(parts[i]); i += 1; points.push([cx + cur.dx, cy + cur.dy]); }
          // Quadratic/cubic corners: the curve lies in the convex hull of
          // its control points, so including them is conservative.
          else if (cmd === "Q") { points.push([Number(parts[i]) + cur.dx, Number(parts[i + 1]) + cur.dy]); cx = Number(parts[i + 2]); cy = Number(parts[i + 3]); i += 4; points.push([cx + cur.dx, cy + cur.dy]); }
          else if (cmd === "C") { points.push([Number(parts[i]) + cur.dx, Number(parts[i + 1]) + cur.dy]); points.push([Number(parts[i + 2]) + cur.dx, Number(parts[i + 3]) + cur.dy]); cx = Number(parts[i + 4]); cy = Number(parts[i + 5]); i += 6; points.push([cx + cur.dx, cy + cur.dy]); }
          else i += 1;
        }
        addPoints(points);
      } else if (tag.name === "line") {
        addPoints([
          [Number(tag.attrs.x1 ?? 0) + cur.dx, Number(tag.attrs.y1 ?? 0) + cur.dy],
          [Number(tag.attrs.x2 ?? 0) + cur.dx, Number(tag.attrs.y2 ?? 0) + cur.dy],
        ]);
      } else if (tag.name === "circle") {
        const x = Number(tag.attrs.cx ?? 0) + cur.dx;
        const y = Number(tag.attrs.cy ?? 0) + cur.dy;
        const r = Number(tag.attrs.r ?? 0);
        addPoints([[x - r, y - r], [x + r, y + r]]);
      }
    }

    // Nonempty painted categories: boxes, decision polygons, connector
    // shafts, arrowheads and texts are all actually painted.
    const count = (kind: string): number => boxes.filter((box) => box.kind === kind).length;
    expect(count("rect")).toBeGreaterThan(0);
    expect(count("polygon")).toBeGreaterThan(0);
    expect(count("path")).toBeGreaterThan(0);
    expect(count("text")).toBeGreaterThan(0);
    expect([...svg.matchAll(/data-scene-edge="[^"]+"/g)].length).toBeGreaterThan(0);
    expect([...svg.matchAll(/data-connector-part="head"/g)].length).toBeGreaterThan(0);
    expect(boxes.length).toBeGreaterThan(50);

    // Painted containment: every painted element's full bounding box
    // (stroke included, transforms composed) lies within the viewBox.
    for (const box of boxes) {
      expect(box.x0).toBeGreaterThanOrEqual(viewBox[0]);
      expect(box.y0).toBeGreaterThanOrEqual(viewBox[1]);
      expect(box.x1).toBeLessThanOrEqual(viewBox[0] + viewBox[2]);
      expect(box.y1).toBeLessThanOrEqual(viewBox[1] + viewBox[3]);
    }

    // Effective text size from the EMITTED font sizes: the smallest
    // emitted size at the painted scale stays at or above 9 px readable.
    expect(fontSizes.size).toBeGreaterThan(0);
    const minFontSize = Math.min(...fontSizes);
    expect(minFontSize * scale).toBeGreaterThanOrEqual(9);
    for (const fontSize of fontSizes) expect(fontSize * scale).toBeGreaterThanOrEqual(9);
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
