import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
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
  type AttributeValue,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { layoutMeasured } from "../../src/layout/measured.js";
import { LIFECYCLE_GEOMETRY } from "../../src/layout/lifecycle.js";
import { lifecycleSvg } from "./lifecycleSvg.js";
import { resolveThemeTokens, TOKEN_SOURCES } from "./lifecycleReferences.js";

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

type EdgeSpec = readonly [from: string, to: string, attributes: Readonly<Record<string, AttributeValue>>];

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

  it("gives the retry transition a corridor route above the forward path, dashed", () => {
    const result = layoutOf(machineDocument());
    const occurrence = result.view.relationOccurrences["occurrence:r.failing.active"]!;
    const route = occurrence.waypoints!;
    // The composite shares its rank with the final state above it, so the
    // retry leaves sideways through the gap (three points) and docks on the
    // free top border of its target (two points).
    expect(route).toHaveLength(5);
    expect(occurrence.strokeStyle).toBe("dashed");
    const active = result.view.entityOccurrences["occurrence:e.active"]!.geometry;
    const corridorY = Math.min(...route.map((point) => point.y));
    expect(corridorY).toBeLessThan(active.y);
    // The corridor run is strictly horizontal, and every other segment is
    // vertical or horizontal: no diagonal retry arrow.
    expect(route[2]!.y).toBe(corridorY);
    expect(route[3]!.y).toBe(corridorY);
    for (let index = 0; index + 1 < route.length; index += 1) {
      expect(route[index]!.x === route[index + 1]!.x || route[index]!.y === route[index + 1]!.y).toBe(true);
    }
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

  it("labels a transition that skips a rank with its guard, on the connector it draws", () => {
    // A -> B -> C plus a guarded shortcut A -> C: the shortcut skips rank B, so
    // it has no shared gap to stack its label in. It must still be labelled.
    const document = machineDocument([
      ["start", "queued", {}],
      ["queued", "active", { event: text("claim") }],
      ["start", "active", { event: text("fast track"), guard: text("auto approve") }],
    ]);
    const result = layoutOf(document);
    const shortcut = result.view.relationOccurrences["occurrence:r.start.active"]!;
    expect(shortcut.waypoints!.length).toBeGreaterThan(2);
    const label = result.labelBoxes!["occurrence:r.start.active"];
    expect(label).toBeDefined();
    // The label is a real box, clear of the states it sits between.
    expect(label!.width).toBeGreaterThan(0);
    expect(label!.height).toBeGreaterThan(0);
    const { svg } = render(document);
    expect(svg).toContain("fast track [auto approve]");
  });

  it("routes a transition that skips a rank clear of the states it passes", () => {
    // Three normal states of equal size: a straight A -> C chord would cut
    // through B, so the shortcut detours below every state it crosses.
    const document = machineDocument([
      ["start", "queued", {}],
      ["queued", "active", {}],
      ["start", "active", { event: text("skip") }],
    ]);
    const result = layoutOf(document, 1440);
    expect(result.fit.direction).toBe("left-to-right");
    const boxes = Object.values(result.view.entityOccurrences).map((occurrence) => occurrence.geometry);
    const route = result.view.relationOccurrences["occurrence:r.start.active"]!.waypoints!;
    expect(route.length).toBeGreaterThanOrEqual(4);
    for (let index = 0; index + 1 < route.length; index += 1) {
      const from = route[index]!;
      const to = route[index + 1]!;
      for (const box of boxes) {
        const overlaps =
          Math.max(from.x, to.x) > box.x + 1 &&
          Math.min(from.x, to.x) < box.x + box.width - 1 &&
          Math.max(from.y, to.y) > box.y + 1 &&
          Math.min(from.y, to.y) < box.y + box.height - 1;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("disjoins two parallel transition labels in one gap at 390 px", () => {
    // Stacked (top-to-bottom) at phone width, two transition labels entering
    // the same gap must not overlap: this is where they used to share an
    // ordinate and march sideways into each other.
    const states: readonly StateSpec[] = Array.from({ length: 6 }, (_, index) => [
      `s${index}`,
      `State ${index}`,
      index === 0 ? "initial" : index === 5 ? "final" : "normal",
    ] as const);
    // Two parallel transitions carry a long guard: their labels are the widest
    // of the column, so they are the ones that used to collide.
    const guarded = { event: text("resume the interrupted publication run"), guard: text("the previous attempt timed out") };
    const base = createDocument({ documentId: documentRef("lifecycle-phone-labels"), profileRefs: [STATE_PROFILE_ID] });
    const document: SemanticDocument = {
      ...base,
      entities: Object.fromEntries(states.map(([id, name, kind]) => [
        `entity:${id}`,
        { id: entityRef(id), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text(name), kind: enumeration(kind) } },
      ])),
      relations: Object.fromEntries([
        ["s0", "s1"], ["s1", "s2"], ["s1", "s3"], ["s2", "s4"], ["s3", "s4"], ["s4", "s5"],
      ].map(([from, to]) => [
        `relation:${from}.${to}`,
        {
          id: relationRef(`${from}.${to}`), profile: STATE_PROFILE_ID, type: "transition",
          endpoints: [
            { role: "source", target: entityRef(from!) },
            { role: "target", target: entityRef(to!) },
          ],
          attributes: from === "s1" ? guarded : { event: text("step") },
        },
      ])),
    };
    const result = layoutOf(document, 390);
    expect(result.fit.direction).toBe("top-to-bottom");
    const boxes = Object.entries(result.labelBoxes!).map(([id, box]) => ({ id, box: box! }));
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]!.box;
        const b = boxes[j]!.box;
        const overlaps =
          Math.max(a.x, b.x) < Math.min(a.x + a.width, b.x + b.width) &&
          Math.max(a.y, b.y) < Math.min(a.y + a.height, b.y + b.height);
        expect(`${boxes[i]!.id} vs ${boxes[j]!.id}: ${String(overlaps)}`).toBe(`${boxes[i]!.id} vs ${boxes[j]!.id}: false`);
      }
    }
  });

  it("routes and labels a rank-skipping transition beside the states it passes in TB", () => {
    // Eight states stack at 390 px, so a shortcut from the second to the sixth
    // runs down a vertical lane past three states. That lane, and the guard it
    // carries, must stay clear of every box it passes.
    const states: readonly StateSpec[] = Array.from({ length: 8 }, (_, index) => [
      `s${index}`,
      `State ${index}`,
      index === 0 ? "initial" : index === 7 ? "final" : "normal",
    ] as const);
    const base = createDocument({ documentId: documentRef("lifecycle-skip-tb"), profileRefs: [STATE_PROFILE_ID] });
    const document: SemanticDocument = {
      ...base,
      entities: Object.fromEntries(states.map(([id, name, kind]) => [
        `entity:${id}`,
        { id: entityRef(id), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text(name), kind: enumeration(kind) } },
      ])),
      relations: Object.fromEntries([
        ...states.slice(0, -1).map(([from], index) => [from, states[index + 1]![0], {}] as const),
        ["s1", "s5", { event: text("fast track"), guard: text("auto approve") }] as const,
      ].map(([from, to, attributes]) => [
        `relation:${from}.${to}`,
        {
          id: relationRef(`${from}.${to}`), profile: STATE_PROFILE_ID, type: "transition",
          endpoints: [{ role: "source", target: entityRef(from) }, { role: "target", target: entityRef(to) }],
          attributes,
        },
      ])),
    };
    const result = layoutOf(document, 390);
    expect(result.fit.direction).toBe("top-to-bottom");
    const route = result.view.relationOccurrences["occurrence:r.s1.s5"]!.waypoints!;
    // Exit, gap after the source, lane, lane, gap before the target, dock.
    expect(route).toHaveLength(6);
    const lane = route[2]!.x;
    expect(route[3]!.x).toBe(lane);
    const passed = ["s2", "s3", "s4"].map((id) => result.view.entityOccurrences[`occurrence:e.${id}`]!.geometry);
    for (const box of passed) {
      // Every passed state sits entirely on the state side of the vertical lane.
      expect(lane).toBeGreaterThan(box.x + box.width);
    }
    for (let index = 0; index + 1 < route.length; index += 1) {
      const from = route[index]!;
      const to = route[index + 1]!;
      for (const box of passed) {
        const overlaps =
          Math.max(from.x, to.x) > box.x + 1 &&
          Math.min(from.x, to.x) < box.x + box.width - 1 &&
          Math.max(from.y, to.y) > box.y + 1 &&
          Math.min(from.y, to.y) < box.y + box.height - 1;
        expect(overlaps).toBe(false);
      }
    }
    const label = result.labelBoxes!["occurrence:r.s1.s5"];
    expect(label).toBeDefined();
    // The guard is painted on the lane it belongs to, outside the state column
    // and across the ranks the transition passes.
    expect(label!.x).toBeGreaterThanOrEqual(lane);
    for (const box of passed) expect(label!.x).toBeGreaterThan(box.x + box.width);
    expect(label!.y).toBeLessThan(passed[2]!.y + passed[2]!.height);
    expect(label!.y + label!.height).toBeGreaterThan(passed[0]!.y);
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
  });

  // A golden comparing two renders of the same run cannot fail: a
  // deterministic regression moves both sides together. The approved
  // references are committed markup, one per mode, so a geometry or paint
  // change has to be accepted on disk.
  it("matches the approved light reference, so the committed geometry is checked", () => {
    const approved = JSON.parse(
      readFileSync(new URL("./__references__/lifecycle-light.json", import.meta.url), "utf8"),
    ) as { readonly mode: string; readonly svg: string };
    expect(approved.mode).toBe("light");
    expect(resolveThemeTokens(lifecycleSvg(machineDocument()), "light")).toBe(approved.svg);
  });

  it("matches the approved dark reference, so the dark fork is checked too", () => {
    const approved = JSON.parse(
      readFileSync(new URL("./__references__/lifecycle-dark.json", import.meta.url), "utf8"),
    ) as { readonly mode: string; readonly svg: string };
    expect(approved.mode).toBe("dark");
    expect(resolveThemeTokens(lifecycleSvg(machineDocument()), "dark")).toBe(approved.svg);
    // The two references are a real fork, not one file copied twice.
    expect(approved.svg).not.toBe(
      (JSON.parse(readFileSync(new URL("./__references__/lifecycle-light.json", import.meta.url), "utf8")) as { svg: string }).svg,
    );
  });

  it("resolves the reference tokens from the committed token sources", () => {
    // The reference module copies these values because the tokens package is
    // outside this package's rootDir. A token skin change must fail here
    // rather than leave the approved references painting last month's colours.
    const source = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");
    const foundation = source("../../../tokens/src/foundation.ts");
    const light = source("../../../tokens/src/semantic.ts");
    const dark = source("../../../tokens/src/semantic.dark.ts");
    for (const [name, value] of Object.entries(TOKEN_SOURCES)) {
      const file = name.startsWith("semanticDark.")
        ? dark
        : name.startsWith("semantic.")
          ? light
          : foundation;
      expect(file, `${name} is not ${value} in its token source`).toContain(`"${value}"`);
    }
  });
});
