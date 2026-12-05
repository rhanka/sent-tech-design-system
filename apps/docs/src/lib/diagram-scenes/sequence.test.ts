// The docs sequence family page mounts a real `sequence@1` scene, so the scene
// itself is what this test holds: the document the page builds must parse, lay
// out as a matrix and paint. A page that linked a broken document would render
// an empty frame and no test would say so.
//
// The page's own contract (route exists, mounts the figure, carries the live
// Interactions section and the "planned" editing subsection) is read from the
// source, because a docs family page is not catalogued: the component-index
// generator refuses a page in the catalogue ("exported nowhere").

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, m3ProfileRegistry, SEQUENCE_PROFILE_ID, shippedExecutorBindings } from "@sentropic/diagram-core";
import { layoutMeasured, sequenceGeometry } from "@sentropic/diagram-canvas";
import type { ScenePresentation } from "@sentropic/diagram-canvas/diagramSceneModel";
import type { TextMeasurer } from "@sentropic/diagram-canvas";
import { renderSceneSvg } from "@sentropic/diagram-canvas/diagram-render";
import { cardLineMeasurer } from "@sentropic/diagram-canvas/diagramCardModel";
import { sequenceDocument, sequenceFragments, sequenceMessages, sequenceParticipants, sequenceReading } from "./sequence";

const HERE = new URL(".", import.meta.url);
const pageSource = (): string =>
  readFileSync(fileURLToPath(new URL("../../routes/components/diagram-sequence/+page.svelte", HERE)), "utf8");

const emptyPresentation: ScenePresentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: []
};

/** The card measurer both hosts inject; a handwritten one leaves the geometry NaN. */
const measured = () => cardLineMeasurer();

const measureText: TextMeasurer = (value) => ({ width: value.length * 7, height: 16 });

const opts = {
  registry: m3ProfileRegistry,
  bindings: shippedExecutorBindings,
  measureText,
  presentation: emptyPresentation,
  measureLines: measured(),
  collapsed: [],
  targetWidth: 1440
} as const;

describe("docs sequence scene", () => {
  it("declares only the sequence profile and one message per authored step", () => {
    expect(sequenceDocument.profileRefs).toEqual([SEQUENCE_PROFILE_ID]);
    const steps = Object.values(sequenceDocument.relations).map((relation) => {
      const step = relation.attributes["step"];
      return step !== undefined && "value" in step ? step.value : undefined;
    });
    expect(steps).toEqual(sequenceMessages.map((_, index) => index));
    // The time axis is authored: the steps are unique, so no two messages share a row.
    expect(new Set(steps).size).toBe(steps.length);
  });

  it("lays the participants out as one column each, in the page's order", () => {
    const result = layoutMeasured(sequenceDocument, opts);
    expect(result.status).toBe("laid-out");
    const geometry = sequenceGeometry(sequenceDocument, opts.measureLines);
    expect(geometry.columns.map((column) => column.entity)).toEqual(
      sequenceParticipants.map((participant) => `entity:${participant.id}`)
    );
    // One row per message, strictly increasing down the drawing.
    expect(geometry.rows.map((row) => row.relation)).toEqual(
      sequenceMessages.map((message) => `relation:${message.id}`)
    );
    const ys = geometry.rows.map((row) => row.y);
    expect([...ys].sort((left, right) => left - right)).toEqual(ys);
  });

  it("paints a frame over the rows that name it", () => {
    const geometry = sequenceGeometry(sequenceDocument, opts.measureLines);
    expect(geometry.frames.map((frame) => frame.kind)).toEqual(sequenceFragments.map((fragment) => fragment.kind));
    for (const frame of geometry.frames) {
      const members = sequenceMessages.filter((message) => message.fragment !== undefined);
      expect(members.length).toBeGreaterThan(0);
      expect(frame.rect.height).toBeGreaterThan(0);
    }
  });

  it("renders the drawing with lifelines, one stroke per message and the table fallback", () => {
    const { svg, result } = renderSceneSvg({ document: sequenceDocument, ...opts });
    expect(result.status).toBe("laid-out");
    expect(svg).toContain("<svg");
    // The drawing width comes from the measured text; a measurer the layout
    // cannot use leaves data-sequence-width="NaN" behind.
    expect(svg).not.toContain("NaN");
    // One lifeline per participant, one group per message, one frame: the
    // drawing is read from what the paint emitted, not from the document.
    for (const participant of sequenceParticipants) {
      expect(svg).toContain(`data-sequence-lifeline="entity:${participant.id}"`);
    }
    for (const message of sequenceMessages) {
      expect(svg).toContain(`data-sequence-message="relation:${message.id}"`);
    }
    for (const fragment of sequenceFragments) {
      expect(svg).toContain(`data-sequence-fragment="entity:${fragment.id}"`);
    }
    // Labels wrap at the allocated width, so they are asserted as words, not
    // as one string.
    for (const word of sequenceMessages.flatMap((message) => message.label.split(" "))) {
      expect(svg).toContain(word.replace(/&/g, "&amp;"));
    }
    expect(sequenceReading.map((row) => row.step)).toEqual(sequenceMessages.map((_, index) => index));
  });

  it("serves the page, mounts the live figure and marks editing as planned", () => {
    const source = pageSource();
    expect(source).toContain("<DiagramSceneFigure");
    expect(source).toContain("sequenceDocument");
    // The owner rule: an « Interactions » section saying what the component does.
    expect(source).toMatch(/id="interactions"/);
    expect(source).toContain("<h2>Interactions</h2>");
    // Editing is announced, never simulated: the subsection is marked "prévu".
    expect(source).toMatch(/<h3>Édition — prévu<\/h3>/);
    expect(source).not.toMatch(/<img[^>]*(scene|diagram)[^>]*>/i);
  });
});
