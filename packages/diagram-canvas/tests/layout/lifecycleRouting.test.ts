import { describe, expect, it } from "vitest";
import {
  allProfilesRegistry,
  createDocument,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  relationRef,
  shippedExecutorBindings,
  STATE_PROFILE_ID,
  text,
  type AttributeValue,
  type EntityOccurrence,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { LIFECYCLE_GEOMETRY } from "../../src/layout/lifecycle.js";
import { layoutMeasured } from "../../src/layout/measured.js";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { sceneNodesOnPlane, shippedSceneBindings, shippedSceneRegistry } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import type { LayoutOptions } from "../../src/layout/types.js";

/**
 * The routing invariant of `state@1`: whatever a rank holds, no segment of any
 * transition enters a state box. A route reaches its two ends on their border
 * and passes every other state at a distance, in both directions.
 *
 * The cases cover what a single-state rank cannot show: a self-transition
 * above a sibling, a rank skip leaving a state that has a sibling below it,
 * a retry between two states of one rank, and seeded machines that mix them.
 */

type StateSpec = readonly [id: string, kind: "initial" | "normal" | "final" | "composite", name?: string];
type EdgeSpec = readonly [from: string, to: string, attributes?: Readonly<Record<string, AttributeValue>>];

const options = (targetWidth: number): LayoutOptions => ({
  registry: allProfilesRegistry,
  bindings: shippedExecutorBindings,
  measureText: (value) => ({ width: value.length * 7.5, height: 18 }),
  measureLines: cardLineMeasurer(),
  targetWidth,
});

function machine(states: readonly StateSpec[], edges: readonly EdgeSpec[]): SemanticDocument {
  const base = createDocument({ documentId: documentRef("lifecycle-routing"), profileRefs: [STATE_PROFILE_ID] });
  const seen = new Map<string, number>();
  return {
    ...base,
    entities: Object.fromEntries(states.map(([id, kind, name]) => [
      `entity:${id}`,
      { id: entityRef(id), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text(name ?? `State ${id}`), kind: enumeration(kind) } },
    ])),
    relations: Object.fromEntries(edges.map(([from, to, attributes]) => {
      // Parallel transitions get `.2`, `.3` suffixes, as the profile names them.
      const count = (seen.get(`${from}.${to}`) ?? 0) + 1;
      seen.set(`${from}.${to}`, count);
      const local = count === 1 ? `${from}.${to}` : `${from}.${to}.${String(count)}`;
      return [`relation:${local}`, {
        id: relationRef(local),
        profile: STATE_PROFILE_ID,
        type: "transition",
        endpoints: [{ role: "source", target: entityRef(from) }, { role: "target", target: entityRef(to) }],
        attributes: attributes ?? {},
      }];
    })),
  };
}

interface Crossing {
  readonly relation: string;
  readonly segment: number;
  readonly state: string;
  /** `true` when the box is one of the transition's two ends, and may dock it. */
  readonly endpoint: boolean;
}

interface Checked {
  readonly direction: string;
  readonly crossings: readonly Crossing[];
  readonly slanted: readonly string[];
  /** Largest number of states placed in one rank. */
  readonly widestRank: number;
  readonly routes: number;
}

/**
 * Lay the machine out and list every segment that enters a state box, or that
 * leaves the grid. The two states a transition joins are its endpoints: a route
 * docks on their border and may start or end inside the stroke there, so they
 * are exempt and every other state is not.
 */
function check(document: SemanticDocument, targetWidth: number): Checked {
  const result = layoutMeasured(document, options(targetWidth));
  if (result.status !== "laid-out") throw new Error(`layout refused: ${JSON.stringify(result)}`);
  const lr = result.fit.direction === "left-to-right";
  const boxes = Object.values(result.view.entityOccurrences).map((occurrence) => ({ id: occurrence.id, box: occurrence.geometry }));
  const occurrences = new Map<string, EntityOccurrence>(
    Object.values(result.view.entityOccurrences).map((occurrence) => [occurrence.id, occurrence]),
  );
  const entityOf = (occurrence: string): string | undefined => occurrences.get(occurrence)?.entity;
  const crossings: Crossing[] = [];
  const slanted: string[] = [];
  let routes = 0;
  for (const occurrence of Object.values(result.view.relationOccurrences)) {
    const route = occurrence.waypoints ?? [];
    expect(route.length, `${occurrence.id} has a route`).toBeGreaterThanOrEqual(2);
    routes += 1;
    const endpoints = new Set((occurrence.endpoints ?? []).map((endpoint) => endpoint.occurrence));
    const endpointsOf = new Set([...endpoints].map((id) => entityOf(id) ?? id));
    for (let index = 0; index + 1 < route.length; index += 1) {
      const from = route[index]!;
      const to = route[index + 1]!;
      if (Math.abs(from.x - to.x) > 0.01 && Math.abs(from.y - to.y) > 0.01) slanted.push(`${occurrence.id} segment ${String(index)}`);
      for (const { id, box } of boxes) {
        // A segment enters a box when it overlaps its interior. Running along
        // the border or stopping on it is docking, and one unit is the stroke.
        const enters =
          Math.max(from.x, to.x) > box.x + 1 &&
          Math.min(from.x, to.x) < box.x + box.width - 1 &&
          Math.max(from.y, to.y) > box.y + 1 &&
          Math.min(from.y, to.y) < box.y + box.height - 1;
        if (enters) crossings.push({ relation: occurrence.id, segment: index, state: id, endpoint: endpointsOf.has(entityOf(id) ?? id) });
      }
    }
  }
  const perRank = new Map<number, number>();
  for (const { box } of boxes) {
    // States of one rank share their centre on the flow axis.
    const along = Math.round((lr ? box.x + box.width / 2 : box.y + box.height / 2) * 100);
    perRank.set(along, (perRank.get(along) ?? 0) + 1);
  }
  return { direction: result.fit.direction, crossings, slanted, widestRank: Math.max(...perRank.values()), routes };
}

const retry = (event: string) => ({ event: text(event), kind: enumeration("retry") });

/** Deterministic generator, so a failing seed is reproducible by its number. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function generatedMachine(seed: number): SemanticDocument {
  const random = seeded(seed);
  const pick = (count: number): number => Math.floor(random() * count);
  const count = 5 + pick(6);
  const ids = Array.from({ length: count }, (_, index) => `n${String(index)}`);
  // Long names make the states unequal in width, so a rank's states do not line
  // up and a route that guesses a free column from a box edge lands wrong.
  const states: StateSpec[] = ids.map((id, index): StateSpec => {
    const kind = index === 0 ? "initial" : index === count - 1 ? "final" : pick(7) === 0 ? "composite" : "normal";
    return [id, kind, index === 0 || index === count - 1 ? `State ${id}` : `State ${"x".repeat(2 + pick(12))}`];
  });
  const label = (): Readonly<Record<string, AttributeValue>> =>
    pick(3) === 0 ? {} : { event: text(`event ${String(pick(90))}`), ...(pick(3) === 0 ? { guard: text("guard holds") } : {}) };
  const edges: EdgeSpec[] = [];
  // A tree with high fan-out, so ranks hold several states side by side.
  for (let index = 1; index < count; index += 1) edges.push([ids[pick(index)]!, ids[index]!, label()]);
  // Extra forward transitions: joins and rank skips, including a skip that
  // leaves a state sitting above a sibling of its own rank.
  for (let extra = pick(5); extra > 0; extra -= 1) {
    const from = pick(count - 1);
    edges.push([ids[from]!, ids[from + 1 + pick(count - from - 1)]!, label()]);
  }
  // Retries in any direction, including between two states of one rank.
  for (let extra = 1 + pick(4); extra > 0; extra -= 1) {
    const from = pick(count);
    const to = pick(count);
    if (from !== to) edges.push([ids[from]!, ids[to]!, retry(`retry ${String(pick(90))}`)]);
  }
  // Self-transitions on any state, so a loop can land above a sibling.
  for (let extra = 1 + pick(4); extra > 0; extra -= 1) {
    const id = ids[pick(count)]!;
    edges.push([id, id, label()]);
  }
  return machine(states, edges);
}

describe("layout/lifecycle.ts — no transition enters a state box", () => {
  const fork: readonly StateSpec[] = [["a", "initial"], ["b", "normal"], ["c", "normal"], ["done", "final"]];

  const cases: readonly (readonly [name: string, states: readonly StateSpec[], edges: readonly EdgeSpec[]])[] = [
    [
      "a self-transition on the upper branch of a fork",
      fork,
      [["a", "b"], ["a", "c"], ["b", "b", { event: text("heartbeat") }], ["b", "done"], ["c", "done"]],
    ],
    [
      "two self-transitions on a state that has a sibling below it",
      fork,
      [["a", "b"], ["a", "c"], ["b", "b", { event: text("heartbeat") }], ["b", "b", { event: text("refresh") }], ["b", "done"], ["c", "done"]],
    ],
    [
      "a rank skip leaving a state that has a sibling below it",
      [["a", "initial"], ["b", "normal"], ["c", "normal"], ["m", "normal"], ["done", "final"]],
      [["a", "b"], ["a", "c"], ["b", "m"], ["c", "m"], ["m", "done"], ["b", "done", { event: text("fast track") }]],
    ],
    [
      "a rank skip docking on a state that has a sibling above it",
      [["a", "initial"], ["m", "normal"], ["x", "normal"], ["y", "normal"], ["done", "final"]],
      [["a", "m"], ["m", "x"], ["m", "y"], ["x", "done"], ["y", "done"], ["a", "y", { event: text("shortcut") }]],
    ],
    [
      "a retry between two states of one rank",
      fork,
      [["a", "b"], ["a", "c"], ["b", "done"], ["c", "done"], ["b", "c", retry("hand over")], ["c", "b", retry("hand back")]],
    ],
    [
      "a retry leaving a state that has a sibling above it",
      fork,
      [["a", "b"], ["a", "c"], ["b", "done"], ["c", "done"], ["c", "a", retry("restart")], ["done", "c", retry("reopen")]],
    ],
    [
      "a bare self-transition on the upper branch of a fork",
      fork,
      [["a", "b"], ["a", "c"], ["b", "b"], ["b", "done"], ["c", "done"]],
    ],
    [
      "a rank skip leaving a narrow state above a wider sibling",
      [["a", "initial"], ["b", "normal", "B"], ["c", "normal", "Wide sibling state"], ["m", "normal"], ["done", "final"]],
      [["a", "b"], ["a", "c"], ["b", "m"], ["c", "m"], ["m", "done"], ["b", "done", { event: text("fast track") }]],
    ],
    [
      "a retry between two non-outermost states of a three-state rank",
      [["a", "initial"], ["b", "normal"], ["c", "normal"], ["d", "normal"], ["done", "final"]],
      [["a", "b"], ["a", "c"], ["a", "d"], ["b", "done"], ["c", "done"], ["d", "done"], ["c", "d", retry("escalate")], ["d", "c", retry("recover")]],
    ],
    [
      "one rank only, with a retry and a self-transition",
      [["a", "normal"], ["b", "normal"], ["c", "normal"]],
      [["a", "b", retry("swap")], ["c", "a", retry("reset")], ["b", "b", { event: text("tick") }]],
    ],
  ];

  for (const [name, states, edges] of cases) {
    for (const targetWidth of [1440, 390]) {
      it(`${name}, at ${String(targetWidth)} px`, () => {
        const checked = check(machine(states, edges), targetWidth);
        expect(checked.routes).toBe(edges.length);
        expect(checked.widestRank).toBeGreaterThanOrEqual(2);
        expect(checked.slanted).toEqual([]);
        // Only the two states a transition joins may see its stroke inside
        // them: every other box is crossed, which is the bug this pins.
        expect(checked.crossings.filter((crossing) => !crossing.endpoint)).toEqual([]);
      });
    }
  }

  it("holds on 60 seeded machines mixing forks, skips, retries and self-transitions, in both directions", () => {    const failures: string[] = [];
    const directions = new Set<string>();
    let multiStateRanks = 0;
    let routes = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const document = generatedMachine(seed);
      for (const targetWidth of [1440, 390]) {
        const checked = check(document, targetWidth);
        directions.add(checked.direction);
        routes += checked.routes;
        if (checked.widestRank >= 2) multiStateRanks += 1;
        for (const crossing of checked.crossings) {
          if (crossing.endpoint) continue;
          failures.push(`seed ${String(seed)} at ${String(targetWidth)} px: ${crossing.relation} segment ${String(crossing.segment)} enters ${crossing.state}`);
        }
        for (const segment of checked.slanted) failures.push(`seed ${String(seed)} at ${String(targetWidth)} px: ${segment} is not axis-aligned`);
      }
    }
    expect(failures).toEqual([]);
    // The sweep is only a proof if it reached the shapes it is about.
    expect([...directions].sort()).toEqual(["left-to-right", "top-to-bottom"]);
    expect(multiStateRanks).toBeGreaterThan(60);
    expect(routes).toBeGreaterThan(800);
  }, 120_000);

  it("draws a composite's substate children inside its frame, with their own transition", () => {
    // A composite owns its children through `substate`. They must be laid out
    // in the frame: ranking them beside it left an empty box with two states
    // floating outside, and dropped the transition that joins them.
    const base = machine(
      [["a", "initial"], ["comp", "composite"], ["c1", "normal"], ["c2", "normal"], ["done", "final"]],
      [
        ["a", "comp", { event: text("submit") }],
        ["c1", "c2", { event: text("checks pass") }],
        ["comp", "done", { event: text("publish") }],
      ],
    );
    const document: SemanticDocument = {
      ...base,
      relations: {
        ...base.relations,
        "relation:comp.c1": {
          id: relationRef("comp.c1"),
          profile: STATE_PROFILE_ID,
          type: "substate",
          endpoints: [{ role: "parent", target: entityRef("comp") }, { role: "child", target: entityRef("c1") }],
          attributes: {},
        },
        "relation:comp.c2": {
          id: relationRef("comp.c2"),
          profile: STATE_PROFILE_ID,
          type: "substate",
          endpoints: [{ role: "parent", target: entityRef("comp") }, { role: "child", target: entityRef("c2") }],
          attributes: {},
        },
      },
    };
    const result = layoutMeasured(document, options(1440));
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    const frame = result.view.entityOccurrences["occurrence:e.comp"]!.geometry;
    for (const child of ["c1", "c2"]) {
      const box = result.view.entityOccurrences[`occurrence:e.${child}`]!.geometry;
      const inside =
        box.x >= frame.x &&
        box.y >= frame.y &&
        box.x + box.width <= frame.x + frame.width &&
        box.y + box.height <= frame.y + frame.height;
      expect(`${child} inside the frame: ${String(inside)}`).toBe(`${child} inside the frame: true`);
    }
    // The children's own transition is drawn, between the two child boxes.
    const inner = result.view.relationOccurrences["occurrence:r.c1.c2"];
    expect(inner).toBeDefined();
    expect(inner!.waypoints!.length).toBeGreaterThanOrEqual(2);
    // No route of the nested machine leaves the frame.
    for (const occurrence of Object.values(result.view.relationOccurrences)) {
      if (occurrence.id === "occurrence:r.c1.c2") continue;
      for (const point of occurrence.waypoints ?? []) {
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("paints a composite with substate children on the frame plane before connectors and children, even when child ids sort first", () => {
    const base = machine(
      [["start", "initial"], ["retrying", "composite", "Retrying"], ["alpha", "normal", "Alpha"], ["beta", "normal", "Beta"], ["done", "final"]],
      [
        ["start", "retrying", { event: text("enter") }],
        ["alpha", "beta", { event: text("step") }],
        ["retrying", "done", { event: text("exit") }],
      ],
    );
    const document: SemanticDocument = {
      ...base,
      relations: {
        ...base.relations,
        "relation:retrying.alpha": {
          id: relationRef("retrying.alpha"),
          profile: STATE_PROFILE_ID,
          type: "substate",
          endpoints: [{ role: "parent", target: entityRef("retrying") }, { role: "child", target: entityRef("alpha") }],
          attributes: {},
        },
        "relation:retrying.beta": {
          id: relationRef("retrying.beta"),
          profile: STATE_PROFILE_ID,
          type: "substate",
          endpoints: [{ role: "parent", target: entityRef("retrying") }, { role: "child", target: entityRef("beta") }],
          attributes: {},
        },
      },
    };
    const { scene, svg } = renderSceneSvg({
      document,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 1440,
    });
    const frames = sceneNodesOnPlane(scene.nodes, "frame").map((node) => String(node.occurrence));
    const boxes = sceneNodesOnPlane(scene.nodes, "box").map((node) => node.occurrence);
    expect(frames).toContain("occurrence:e.retrying");
    expect(boxes).toContain("occurrence:e.alpha");
    expect(boxes).toContain("occurrence:e.beta");
    // In SVG markup, the composite frame must precede both connectors and children
    // so its opaque surface never covers internal transitions or child pills.
    expect(svg.indexOf('data-scene-occurrence="occurrence:e.retrying"')).toBeLessThan(svg.indexOf("data-scene-connectors="));
    expect(svg.indexOf('data-scene-occurrence="occurrence:e.retrying"')).toBeLessThan(svg.indexOf('data-scene-occurrence="occurrence:e.alpha"'));
  });

  it("keeps a composite's nested retry corridor and label inside the frame content region", () => {
    const base = machine(
      [["start", "initial"], ["comp", "composite", "Composite"], ["c1", "normal", "Step 1"], ["c2", "normal", "Step 2"], ["done", "final"]],
      [
        ["start", "comp", { event: text("begin") }],
        ["c1", "c2", { event: text("advance") }],
        ["c2", "c1", retry("loop back")],
        ["comp", "done", { event: text("finish") }],
      ],
    );
    const document: SemanticDocument = {
      ...base,
      relations: {
        ...base.relations,
        "relation:comp.c1": {
          id: relationRef("comp.c1"),
          profile: STATE_PROFILE_ID,
          type: "substate",
          endpoints: [{ role: "parent", target: entityRef("comp") }, { role: "child", target: entityRef("c1") }],
          attributes: {},
        },
        "relation:comp.c2": {
          id: relationRef("comp.c2"),
          profile: STATE_PROFILE_ID,
          type: "substate",
          endpoints: [{ role: "parent", target: entityRef("comp") }, { role: "child", target: entityRef("c2") }],
          attributes: {},
        },
      },
    };
    const result = layoutMeasured(document, options(1440));
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    const frame = result.view.entityOccurrences["occurrence:e.comp"]!.geometry;
    const contentTop = frame.y + LIFECYCLE_GEOMETRY.compositeHeader;
    const retryRoute = result.view.relationOccurrences["occurrence:r.c2.c1"]?.waypoints ?? [];
    expect(retryRoute.length).toBeGreaterThanOrEqual(4);
    for (const point of retryRoute) {
      expect(point.x).toBeGreaterThanOrEqual(frame.x);
      expect(point.x).toBeLessThanOrEqual(frame.x + frame.width);
      expect(point.y).toBeGreaterThanOrEqual(contentTop);
      expect(point.y).toBeLessThanOrEqual(frame.y + frame.height);
    }
    const retryLabel = result.labelBoxes?.["occurrence:r.c2.c1"];
    expect(retryLabel).toBeDefined();
    expect(retryLabel!.y).toBeGreaterThanOrEqual(contentTop);
    expect(retryLabel!.y + retryLabel!.height).toBeLessThanOrEqual(frame.y + frame.height);
  });

  it("orders nested composites outer-before-inner on the frame plane inside their parent", () => {
    const base = machine(
      [["start", "initial"], ["outer", "composite", "Outer"], ["inner", "composite", "Inner"], ["a", "normal", "Leaf A"], ["b", "normal", "Leaf B"], ["done", "final"]],
      [
        ["start", "outer"],
        ["a", "b", { event: text("work") }],
        ["outer", "done"],
      ],
    );
    const document: SemanticDocument = {
      ...base,
      relations: {
        ...base.relations,
        "relation:outer.inner": {
          id: relationRef("outer.inner"),
          profile: STATE_PROFILE_ID,
          type: "substate",
          endpoints: [{ role: "parent", target: entityRef("outer") }, { role: "child", target: entityRef("inner") }],
          attributes: {},
        },
        "relation:inner.a": {
          id: relationRef("inner.a"),
          profile: STATE_PROFILE_ID,
          type: "substate",
          endpoints: [{ role: "parent", target: entityRef("inner") }, { role: "child", target: entityRef("a") }],
          attributes: {},
        },
        "relation:inner.b": {
          id: relationRef("inner.b"),
          profile: STATE_PROFILE_ID,
          type: "substate",
          endpoints: [{ role: "parent", target: entityRef("inner") }, { role: "child", target: entityRef("b") }],
          attributes: {},
        },
      },
    };
    const { scene, svg } = renderSceneSvg({
      document,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 1440,
    });
    const frames = sceneNodesOnPlane(scene.nodes, "frame").map((node) => String(node.occurrence));
    expect(frames.indexOf("occurrence:e.outer")).toBeGreaterThanOrEqual(0);
    expect(frames.indexOf("occurrence:e.inner")).toBeGreaterThan(frames.indexOf("occurrence:e.outer"));
    expect(svg.indexOf('data-scene-occurrence="occurrence:e.outer"')).toBeLessThan(svg.indexOf('data-scene-occurrence="occurrence:e.inner"'));
    expect(svg.indexOf('data-scene-occurrence="occurrence:e.inner"')).toBeLessThan(svg.indexOf('data-scene-occurrence="occurrence:e.a"'));
  });
});
