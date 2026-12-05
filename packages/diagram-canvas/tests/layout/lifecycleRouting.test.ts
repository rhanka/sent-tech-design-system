import { describe, expect, it } from "vitest";
import {
  allProfilesRegistry,
  createDocument,
  documentRef,
  entityRef,
  enumeration,
  relationRef,
  shippedExecutorBindings,
  STATE_PROFILE_ID,
  text,
  type AttributeValue,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { layoutMeasured } from "../../src/layout/measured.js";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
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

type StateSpec = readonly [id: string, kind: "initial" | "normal" | "final" | "composite"];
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
    entities: Object.fromEntries(states.map(([id, kind]) => [
      `entity:${id}`,
      { id: entityRef(id), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text(`State ${id}`), kind: enumeration(kind) } },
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
}

interface Checked {
  readonly direction: string;
  readonly crossings: readonly Crossing[];
  readonly slanted: readonly string[];
  /** Largest number of states placed in one rank. */
  readonly widestRank: number;
  readonly routes: number;
}

/** Lay the machine out and list every segment that enters a state box or leaves the grid. */
function check(document: SemanticDocument, targetWidth: number): Checked {
  const result = layoutMeasured(document, options(targetWidth));
  if (result.status !== "laid-out") throw new Error(`layout refused: ${JSON.stringify(result)}`);
  const lr = result.fit.direction === "left-to-right";
  const boxes = Object.values(result.view.entityOccurrences).map((occurrence) => ({ id: occurrence.id, box: occurrence.geometry }));
  const crossings: Crossing[] = [];
  const slanted: string[] = [];
  let routes = 0;
  for (const occurrence of Object.values(result.view.relationOccurrences)) {
    const route = occurrence.waypoints ?? [];
    expect(route.length, `${occurrence.id} has a route`).toBeGreaterThanOrEqual(2);
    routes += 1;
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
        if (enters) crossings.push({ relation: occurrence.id, segment: index, state: id });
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
  const count = 4 + pick(6);
  const ids = Array.from({ length: count }, (_, index) => `n${String(index)}`);
  const states: StateSpec[] = ids.map((id, index) => [id, index === 0 ? "initial" : index === count - 1 ? "final" : pick(6) === 0 ? "composite" : "normal"]);
  const label = (): Readonly<Record<string, AttributeValue>> =>
    pick(3) === 0 ? {} : { event: text(`event ${String(pick(90))}`), ...(pick(3) === 0 ? { guard: text("guard holds") } : {}) };
  const edges: EdgeSpec[] = [];
  // A spanning forward tree with fan-out, so ranks hold several states.
  for (let index = 1; index < count; index += 1) edges.push([ids[pick(index)]!, ids[index]!, label()]);
  // Extra forward transitions: joins and rank skips.
  for (let extra = pick(4); extra > 0; extra -= 1) {
    const from = pick(count - 1);
    edges.push([ids[from]!, ids[from + 1 + pick(count - from - 1)]!, label()]);
  }
  // Retries in any direction, including between states of one rank.
  for (let extra = 1 + pick(3); extra > 0; extra -= 1) {
    const from = pick(count);
    const to = pick(count);
    if (from !== to) edges.push([ids[from]!, ids[to]!, retry(`retry ${String(pick(90))}`)]);
  }
  // Self-transitions, sometimes two on one state.
  for (let extra = 1 + pick(3); extra > 0; extra -= 1) {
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
        expect(checked.crossings).toEqual([]);
      });
    }
  }

  it("holds on 60 seeded machines mixing forks, skips, retries and self-transitions, in both directions", () => {
    const failures: string[] = [];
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
});
