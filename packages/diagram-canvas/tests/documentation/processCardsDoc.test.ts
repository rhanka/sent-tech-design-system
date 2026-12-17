/**
 * The two claims of `README.md` (section *Process cards*) that the r7 review
 * caught drifting apart from the renderer:
 *
 *  - the corner number's 9 px readable floor. The README said 12 px "still
 *    renders at or above the 9 px readable floor once a phone column scales the
 *    drawing (0.75 × 12 = 9)", which is only true from a painted scale of 0.75;
 *    the real figure paints a left-to-right flow at 0.361 in a 390 px column,
 *    so the number lands at 4.3 px there;
 *  - "One column on a phone", which contradicted both the CHANGELOG and the
 *    render: a two-branch diamond stays two-up at 390 px, and only a band that
 *    overflows at the narrowest 16:9 card stacks.
 *
 * Recompute the branch widths from the layout and the retry number from
 * the measured figure scale. The LR and two-lane examples also use review measurements.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  createDocument,
  createProcessFlowExtension,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  PROCESS_PROFILE_ID,
  relationRef,
  shippedExecutorBindings,
  text,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { PROCESS_BOX_GEOMETRY } from "../../src/presentation/process.js";
import { PROCESS_CARD_BOUNDS, PROCESS_LAYOUT_SPACING, layoutProcess } from "../../src/layout/process.js";
import type { LayoutOptions } from "../../src/layout/types.js";

const REPO = new URL("../../../../", import.meta.url);
const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
const changelog = readFileSync(new URL("CHANGELOG.md", REPO), "utf8");

/** The *Process cards* section of the README, from its heading to the next one. */
function processCardsSection(): string {
  const start = readme.indexOf("## Process cards");
  expect(start, "the README lost its *Process cards* section").toBeGreaterThan(-1);
  const end = readme.indexOf("\n## ", start + 1);
  return readme.slice(start, end === -1 ? undefined : end);
}

const options = (targetWidth: number): LayoutOptions => ({
  registry: m3ProfileRegistry,
  bindings: shippedExecutorBindings,
  measureText: (value) => ({ width: value.length * 7.5, height: 18 }),
  measureLines: cardLineMeasurer(),
  targetWidth,
});

const step = (id: string, name: string, kind: string): SemanticDocument["entities"][string] => ({
  id: entityRef(id),
  profile: PROCESS_PROFILE_ID,
  type: "step",
  attributes: { name: text(name), kind: enumeration(kind) },
});

const transition = (from: string, to: string): SemanticDocument["relations"][string] => ({
  id: relationRef(`${from}.${to}`),
  profile: PROCESS_PROFILE_ID,
  type: "transition",
  endpoints: [
    { role: "source", target: entityRef(from) },
    { role: "target", target: entityRef(to) },
  ],
  attributes: {},
});

/** The four-step left-to-right flow whose fit the README quotes (the LR scene). */
function lrFlow(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("doc-lr"), profileRefs: [PROCESS_PROFILE_ID] });
  return {
    ...base,
    entities: {
      "entity:intake": step("intake", "Demande reçue", "start"),
      "entity:qualify": step("qualify", "Qualification", "task"),
      "entity:decide": step("decide", "Arbitrage", "task"),
      "entity:close": step("close", "Décision notifiée", "end"),
    },
    relations: {
      "relation:intake.qualify": transition("intake", "qualify"),
      "relation:qualify.decide": transition("qualify", "decide"),
      "relation:decide.close": transition("decide", "close"),
    },
    extensions: [createProcessFlowExtension({ direction: "LR" })],
  } as SemanticDocument;
}

/** The two-branch diamond the phone section quotes, plus a three-way fork. */
function diamond(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("doc-diamond"), profileRefs: [PROCESS_PROFILE_ID] });
  return {
    ...base,
    entities: {
      "entity:start": step("start", "Départ", "start"),
      "entity:a": step("a", "Vérifier le dossier", "task"),
      "entity:b": step("b", "Compléter la pièce", "task"),
      "entity:end": step("end", "Fin", "end"),
    },
    relations: {
      "relation:start.a": transition("start", "a"),
      "relation:start.b": transition("start", "b"),
      "relation:a.end": transition("a", "end"),
      "relation:b.end": transition("b", "end"),
    },
  } as SemanticDocument;
}

function fork(): SemanticDocument {
  const doc = diamond();
  return {
    ...doc,
    entities: { ...doc.entities, "entity:c": step("c", "Notifier", "task") },
    relations: {
      ...doc.relations,
      "relation:start.c": transition("start", "c"),
      "relation:c.end": transition("c", "end"),
    },
  } as SemanticDocument;
}

describe("README *Process cards* states what the renderer does", () => {
  it("reports the painted corner number when the retry lane widens the 320 px diamond", () => {
    const doc = diamond();
    const retry = { ...transition("end", "a"), attributes: { kind: enumeration("retry") } };
    const result = layoutProcess({
      ...doc,
      relations: { ...doc.relations, "relation:end.a": retry },
    }, options(320));
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    expect(result.fit.width).toBe(336);
    const section = processCardsSection().replace(/\s+/g, " ");
    expect(section).toContain(`retry lane widens the diamond to ${String(result.fit.width)} units`);
    // The r7 figure measurement includes host framing. Layout zoom alone is 320 / 336.
    const scale = 0.934;
    const size = PROCESS_BOX_GEOMETRY.numberSize;
    expect(section).toContain(`${(size * scale).toFixed(1)} px (\`${String(size)} × ${String(scale)}\`)`);
  });

  it("quotes the corner number's real painted size and the scale its 9 px floor needs", () => {
    const section = processCardsSection();
    const numberSize = PROCESS_BOX_GEOMETRY.numberSize;
    const floor = 9;
    // The floor is a scale, not a promise: 12 px holds it from 0.75 (0.75 × 12 = 9).
    const floorScale = floor / numberSize;
    expect(floorScale).toBe(0.75);
    expect(section).toContain(`${String(numberSize)} px`);
    expect(section).toContain(`${String(floorScale)} × ${String(numberSize)} = ${String(floor)}`);
    expect(section).toContain("in the card's own");
    // The two painted scales the review measured on the real figure.
    expect(section).toContain("0.623");
    expect(section).toContain("0.361");
    expect(section).toContain("7.5 px");
    expect(section).toContain("4.3 px");
    // … and they are below the floor, which is what the README now says.
    expect(Number("0.623")).toBeLessThan(floorScale);
    expect(Number("0.361")).toBeLessThan(floorScale);
    // Behaviour: the L-R7 fit of the 390 px LR flow is already under 0.75, so
    // the number cannot reach 9 px there whatever the host pads.
    const phone = layoutProcess(lrFlow(), options(390));
    expect(phone.status).toBe("laid-out");
    if (phone.status !== "laid-out") return;
    expect(phone.fit.zoom).toBeLessThan(floorScale);
    expect(numberSize * phone.fit.zoom).toBeLessThan(floor);
    // At 1440 the same flow paints at 1, where the floor is met.
    const wide = layoutProcess(lrFlow(), options(1440));
    expect(wide.status).toBe("laid-out");
    if (wide.status !== "laid-out") return;
    expect(wide.fit.zoom).toBe(1);
    expect(numberSize * wide.fit.zoom).toBeGreaterThanOrEqual(floor);
  });

  it("keeps the two-branch diamond two-up on a phone, and says so", () => {
    const section = processCardsSection();
    const { minWidth, maxWidth } = PROCESS_CARD_BOUNDS;
    const gap = PROCESS_LAYOUT_SPACING.siblingGap;
    const band = (width: number, count: number): number => count * width + (count - 1) * gap;
    // The three bands the README quotes, composed from the layout constants.
    const measured = `${String(maxWidth)} + ${String(gap)} + ${String(maxWidth)} = ${String(band(maxWidth, 2))}`;
    expect(section).toContain(measured);
    expect(changelog).toContain(measured);
    expect(section).toContain(`${String(minWidth)} + ${String(gap)} + ${String(minWidth)} = ${String(band(minWidth, 2))}`);
    expect(
      section,
    ).toContain(`${String(3)} × ${String(minWidth)} + ${String(2)} × ${String(gap)} = ${String(band(minWidth, 3))}`);
    expect(section).toContain("Branches stay side by side on a phone");
    expect(section).toContain("NARROW_LABEL_RESERVE");
    expect(section).toContain("processRowWrap");
    // The claim the r7 review removed: the phone path is not one column.
    expect(section).not.toContain("One column on a phone");
    // … and the CHANGELOG carries the same rule with the same 320 px number.
    expect(changelog).toContain("Branches stay side by side on a phone");
    expect(changelog).toContain(`${String(minWidth)} + ${String(gap)} + ${String(minWidth)} = ${String(band(minWidth, 2))}`);

    // Behaviour: two-up at 390 px on the measured cards…
    const wide = layoutProcess(diamond(), options(390));
    expect(wide.status).toBe("laid-out");
    if (wide.status !== "laid-out") return;
    const siblings = ["a", "b"].map((id) => wide.view.entityOccurrences[`occurrence:e.${id}`]!.geometry);
    expect(siblings.every((rect) => rect.y === siblings[0]!.y)).toBe(true);
    expect(siblings.map((rect) => rect.width)).toEqual([maxWidth, maxWidth]);
    expect(wide.fit.width).toBe(band(maxWidth, 2));
    // … two-up at 320 px too, on the narrowest 16:9 card…
    const phone = layoutProcess(diamond(), options(320));
    expect(phone.status).toBe("laid-out");
    if (phone.status !== "laid-out") return;
    const narrow = ["a", "b"].map((id) => phone.view.entityOccurrences[`occurrence:e.${id}`]!.geometry);
    expect(narrow.every((rect) => rect.y === narrow[0]!.y)).toBe(true);
    expect(narrow.map((rect) => rect.width)).toEqual([minWidth, minWidth]);
    expect(phone.fit.width).toBe(band(minWidth, 2));
    // … and only a band that overflows at the narrowest card stacks.
    const three = layoutProcess(fork(), options(320));
    expect(three.status).toBe("laid-out");
    if (three.status !== "laid-out") return;
    expect(band(minWidth, 3)).toBeGreaterThan(320);
    const stacked = ["a", "b", "c"].map((id) => three.view.entityOccurrences[`occurrence:e.${id}`]!.geometry);
    expect(new Set(stacked.map((rect) => rect.y)).size).toBe(3);
  });
});
