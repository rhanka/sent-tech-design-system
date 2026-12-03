import { describe, expect, it } from "vitest";
import {
  allProfilesRegistry,
  createDocument,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  relationRef,
  serialiseView,
  shippedExecutorBindings,
  STATE_PROFILE_ID,
  text,
  validateDocument,
  validateView,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { layoutMeasured } from "../../src/layout/measured.js";
import { LIFECYCLE_GEOMETRY } from "../../src/layout/lifecycle.js";

import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { renderStateTable } from "../../src/presentation/lifecycle.js";
import { shippedSceneBindings, shippedSceneRegistry, type ScenePresentation } from "../../src/presentation/diagramSceneModel.js";
import type { LayoutOptions } from "../../src/layout/types.js";

const emptyPresentation: ScenePresentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: [],
};

const render = (document: SemanticDocument, targetWidth = 640) =>
  renderSceneSvg(
    {
      document,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      presentation: emptyPresentation,
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth,
    },
    { title: "Lifecycle" },
  );

const baseOptions = (targetWidth = 640): LayoutOptions => ({
  registry: allProfilesRegistry,
  bindings: shippedExecutorBindings,
  measureText: (value) => ({ width: value.length * 7.5, height: 18 }),
  measureLines: cardLineMeasurer(),
  targetWidth,
});

type StateSpec = readonly [id: string, name: string, kind: string];

const STATES: readonly StateSpec[] = [
  ["start", "New", "initial"],
  ["queued", "Queued", "normal"],
  ["active", "Active", "normal"],
  ["failing", "Failing", "composite"],
  ["done", "Closed", "final"],
];

type EdgeSpec = readonly [from: string, to: string, attributes: Record<string, unknown>];

/** A five-state machine: initial → queued → active → done, retry through a composite region. */
function machineDocument(edges?: readonly EdgeSpec[]): SemanticDocument {
  const base = createDocument({ documentId: documentRef("lifecycle-layout"), profileRefs: [STATE_PROFILE_ID] });
  const declared: readonly EdgeSpec[] = edges ?? [
    ["start", "queued", {}],
    ["queued", "active", { event: text("claim") }],
    ["active", "done", { event: text("close"), guard: text("all checks pass") }],
    ["active", "failing", { event: text("error"), kind: enumeration("error") }],
    ["failing", "active", { event: text("retry"), kind: enumeration("retry") }],
  ];
  const entities = Object.fromEntries(
    STATES.map(([id, name, kind]) => [
      `entity:${id}`,
      { id: entityRef(id), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text(name), kind: enumeration(kind) } },
    ]),
  );
  const relations = Object.fromEntries(
    declared.map(([from, to, attributes]) => [
      `relation:${from}.${to}`,
      {
        id: relationRef(`${from}.${to}`),
        profile: STATE_PROFILE_ID,
        type: "transition",
        endpoints: [
          { role: "source", target: entityRef(from) },
          { role: "target", target: entityRef(to) },
        ],
        attributes,
      },
    ]),
  );
  return { ...base, entities, relations };
}

const layoutOf = (document: SemanticDocument, targetWidth = 640) => {
  const result = layoutMeasured(document, baseOptions(targetWidth));
  expect(result.status).toBe("laid-out");
  if (result.status !== "laid-out") throw new Error("refused");
  return result;
};

describe("layout/lifecycle.ts — state@1 geometry", () => {
  it("lays the machine out left-to-right inside the 640 px Focus column with a valid view", () => {
    const document = machineDocument();
    expect(validateDocument(document, { registry: allProfilesRegistry, bindings: shippedExecutorBindings })).toEqual([]);
    const result = layoutOf(document);
    expect(result.fit.direction).toBe("left-to-right");
    expect(result.fit.zoom).toBe(1);
    expect(result.fit.pans).toBe(false);
    expect(validateView(result.view, document, { registry: allProfilesRegistry, bindings: shippedExecutorBindings })).toEqual([]);
  });

  it("keeps the initial disc at 16 px and the final bullseye at 20 px in world units", () => {
    const result = layoutOf(machineDocument());
    const initial = result.view.entityOccurrences["occurrence:e.start"]!.geometry;
    const final = result.view.entityOccurrences["occurrence:e.done"]!.geometry;
    expect(initial.width).toBe(LIFECYCLE_GEOMETRY.initialSize);
    expect(initial.height).toBe(LIFECYCLE_GEOMETRY.initialSize);
    expect(final.width).toBe(LIFECYCLE_GEOMETRY.finalOuterSize);
    expect(final.height).toBe(LIFECYCLE_GEOMETRY.finalOuterSize);
    expect(LIFECYCLE_GEOMETRY.initialSize).toBe(16);
    expect(LIFECYCLE_GEOMETRY.finalOuterSize).toBe(20);
  });

  it("ranks the forward path strictly left to right from the initial state", () => {
    const result = layoutOf(machineDocument());
    const box = (id: string) => result.view.entityOccurrences[`occurrence:e.${id}`]!.geometry;
    expect(box("queued").x).toBeGreaterThan(box("start").x);
    expect(box("active").x).toBeGreaterThan(box("queued").x);
    expect(box("done").x).toBeGreaterThan(box("active").x);
    // The initial disc is vertically centred on its successor's row.
    expect(box("start").y + box("start").height / 2).toBeCloseTo(box("queued").y + box("queued").height / 2, 6);
  });

  it("gives the retry transition a 4-point corridor route above the forward path, dashed", () => {
    const result = layoutOf(machineDocument());
    const occurrence = result.view.relationOccurrences["occurrence:r.failing.active"]!;
    const route = occurrence.waypoints!;
    expect(route).toHaveLength(4);
    expect(occurrence.strokeStyle).toBe("dashed");
    const active = result.view.entityOccurrences["occurrence:e.active"]!.geometry;
    const corridorY = Math.min(...route.map((point) => point.y));
    expect(corridorY).toBeLessThan(active.y);
    // The two forward detours are strictly horizontal: no diagonal retry arrow.
    expect(route[1]!.y).toBe(route[2]!.y);
  });

  it("draws a self-transition as an arc on the free side of its own state, never through the box", () => {
    const document = machineDocument([
      ["start", "active", {}],
      ["active", "active", { event: text("heartbeat") }],
      ["active", "done", { event: text("close") }],
    ]);
    const result = layoutOf(document);
    const route = result.view.relationOccurrences["occurrence:r.active.active"]!.waypoints!;
    expect(route.length).toBeGreaterThanOrEqual(4);
    const box = result.view.entityOccurrences["occurrence:e.active"]!.geometry;
    const lowest = Math.max(...route.map((point) => point.y));
    expect(lowest).toBeGreaterThan(box.y + box.height);
    expect(route[0]!.x).toBeGreaterThan(route[route.length - 1]!.x);
  });

  it("keeps every corridor and self-loop route clear of the state boxes it does not join", () => {
    const document = machineDocument([
      ["start", "queued", {}],
      ["queued", "active", {}],
      ["active", "done", { event: text("close") }],
      ["active", "queued", { event: text("hold"), kind: enumeration("retry") }],
      ["active", "active", { event: text("heartbeat") }],
    ]);
    const result = layoutOf(document);
    const boxes = Object.values(result.view.entityOccurrences).map((occurrence) => occurrence.geometry);
    for (const occurrence of Object.values(result.view.relationOccurrences)) {
      const route = occurrence.waypoints!;
      for (let index = 0; index + 1 < route.length; index += 1) {
        const from = route[index]!;
        const to = route[index + 1]!;
        for (const box of boxes) {
          const minX = Math.min(from.x, to.x);
          const maxX = Math.max(from.x, to.x);
          const minY = Math.min(from.y, to.y);
          const maxY = Math.max(from.y, to.y);
          const overlaps = maxX > box.x + 1 && minX < box.x + box.width - 1 && maxY > box.y + 1 && minY < box.y + box.height - 1;
          expect(overlaps).toBe(false);
        }
      }
    }
  });

  it("is deterministic: two runs serialise the same view bytes", () => {
    const document = machineDocument();
    expect(serialiseView(layoutOf(document).view)).toBe(serialiseView(layoutOf(document).view));
  });

  it("switches to top-to-bottom once the machine is wider than the target column", () => {
    const states: readonly StateSpec[] = Array.from({ length: 9 }, (_, index) => [
      `s${index}`,
      `S${index}`,
      index === 0 ? "initial" : index === 8 ? "final" : "normal",
    ] as const);
    const base = createDocument({ documentId: documentRef("lifecycle-long"), profileRefs: [STATE_PROFILE_ID] });
    const document: SemanticDocument = {
      ...base,
      entities: Object.fromEntries(states.map(([id, name, kind]) => [
        `entity:${id}`,
        { id: entityRef(id), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text(name), kind: enumeration(kind) } },
      ])),
      relations: Object.fromEntries(states.slice(0, -1).map(([from], index) => {
        const to = states[index + 1]![0];
        return [`relation:${from}.${to}`, {
          id: relationRef(`${from}.${to}`), profile: STATE_PROFILE_ID, type: "transition",
          endpoints: [{ role: "source", target: entityRef(from) }, { role: "target", target: entityRef(to) }],
          attributes: {},
        }];
      })),
    };
    // Rule P-R1: LR while the machine fits the target column, TB otherwise.
    const wide = layoutOf(document, 1440);
    expect(wide.fit.direction).toBe("left-to-right");
    expect(wide.fit.width).toBeLessThanOrEqual(1440);
    expect(layoutOf(document, 640).fit.direction).toBe("top-to-bottom");
    expect(layoutOf(document, 640).fit.width).toBeLessThanOrEqual(640);
    expect(layoutOf(document, 320).fit.direction).toBe("top-to-bottom");
  });
});

describe("presentation/lifecycle.ts — state@1 SVG", () => {
  it("renders the three primitives, the composite frame and the guarded label in the scene SVG", () => {
    const document = machineDocument();
    const { svg } = render(document);
    expect(svg).toContain('data-state-variant="initial"');
    expect(svg).toContain('data-state-variant="final"');
    expect(svg).toContain('data-state-variant="composite"');
    expect(svg).toContain('data-state-variant="normal"');
    // Guards render as `event [guard] / action`, never as free text.
    expect(svg).toContain("close [all checks pass]");
  });

  it("exposes one state scene node per state with its measured box", () => {
    const document = machineDocument();
    const { scene } = render(document);
    const stateNodes = scene.nodes.filter((node) => node.kind === "state");
    expect(stateNodes.map((node) => node.stateBox?.variant).sort()).toEqual(["composite", "final", "initial", "normal", "normal"]);
  });

  it("renders an accessible transition table with From / Event / Action / To columns", () => {
    const html = renderStateTable(machineDocument());
    expect(html).toContain("From state");
    expect(html).toContain("Event / Guard");
    expect(html).toContain("Action");
    expect(html).toContain("To state");
    expect(html).toContain("all checks pass");
  });

  it("paints every state primitive from semantic tokens, so one golden serves light and dark", () => {
    const document = machineDocument();
    const { svg } = render(document);
    // Light and dark themes differ only in the resolved token values, so the
    // state markup must reference the tokens and never a literal colour: that
    // is what lets the same bytes render correctly under both themes. Each
    // token carries a light fallback, so a host without the theme still paints.
    const painted = [...svg.matchAll(/(?:^|[\s"])(?:fill|stroke)="([^"]+)"/g)]
      .map((match) => match[1]!)
      .filter((value) => value !== "none");
    expect(painted.length).toBeGreaterThan(0);
    for (const value of painted) {
      // Semantic tokens paint the state primitives; component tokens paint the
      // connector styles. Both are theme-driven, neither is a literal colour.
      expect(value).toMatch(/^var\(--st-/);
    }
    for (const token of [
      "var(--st-semantic-text-primary, #172033)",
      "var(--st-semantic-surface-raised, #ffffff)",
      "var(--st-semantic-border-strong, #64748b)",
      "var(--st-semantic-border-subtle, #cbd5e1)",
    ]) {
      expect(svg).toContain(token);
    }
    // Deterministic bytes: the dark theme reuses this exact markup.
    expect(render(document).svg).toBe(svg);
  });
});
