import { render, cleanup } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDocument,
  createProcessFlowExtension,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  PROCESS_PROFILE_ID,
  quantity,
  relationRef,
  shippedExecutorBindings,
  text,
  type SemanticDocument,
} from "../../../diagram-core/dist/index.js";
import { renderSceneSvg } from "../../../diagram-canvas/dist/presentation/renderSceneSvg.js";
import { cardLineMeasurer } from "../../../diagram-canvas/dist/presentation/diagramCardModel.js";
import DiagramSceneFigure from "./DiagramSceneFigure.svelte";
import type { DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";

afterEach(cleanup);

function lane(id: string, name: string, order: number) {
  return {
    id: entityRef(id),
    profile: PROCESS_PROFILE_ID,
    type: "lane",
    attributes: { name: text(name), order: quantity(order, "index") },
  } as const;
}

function step(id: string, name: string, subtitle: string, kind: "task" | "start" | "end" | "decision", category: string) {
  return {
    id: entityRef(id),
    profile: PROCESS_PROFILE_ID,
    type: "step",
    attributes: { name: text(name), subtitle: text(subtitle), kind: enumeration(kind), category: text(category) },
  } as const;
}

function inLane(laneId: string, stepId: string) {
  return {
    id: relationRef(`inlane-${laneId}-${stepId}`),
    profile: PROCESS_PROFILE_ID,
    type: "inLane",
    endpoints: [
      { role: "lane", target: entityRef(laneId) },
      { role: "step", target: entityRef(stepId) },
    ],
    attributes: {},
  } as const;
}

function transition(id: string, from: string, to: string, label: string, emphasis = false) {
  return {
    id: relationRef(id),
    profile: PROCESS_PROFILE_ID,
    type: "transition",
    endpoints: [
      { role: "source", target: entityRef(from) },
      { role: "target", target: entityRef(to) },
    ],
    attributes: {
      label: text(label),
      kind: enumeration("normal"),
      emphasis: enumeration(emphasis ? "emphasis" : "default"),
    },
  } as const;
}

function stageFixture(ids: { stages: string[]; steps: string[] }): SemanticDocument {
  const base = createDocument({ documentId: documentRef("svelte-process-stage"), profileRefs: [PROCESS_PROFILE_ID] });
  const categories = ["collect", "read", "decide", "share", "measure"] as const;
  const kinds = ["start", "task", "task", "decision", "task", "end"] as const;
  const perStage = ids.steps.length === 6 ? [2, 1, 1, 1, 1] : [4, 3, 3, 2, 2];
  const laneEntries: readonly (readonly [string, unknown])[] = ids.stages.map((stageId, stageIdx) => [
    `entity:${stageId}`,
    lane(stageId, `Stage ${stageIdx + 1}`, stageIdx),
  ]);
  const stepSlices = ids.stages.map((stageId, stageIdx) => {
    const start = perStage.slice(0, stageIdx).reduce((a, b) => a + b, 0);
    return { stageId, stageIdx, ids: ids.steps.slice(start, start + perStage[stageIdx]!) };
  });
  const entities: Record<string, SemanticDocument["entities"][string]> = {};
  const relations: Record<string, SemanticDocument["relations"][string]> = {};
  for (const [stageId, laneEntry] of laneEntries) entities[stageId] = laneEntry as SemanticDocument["entities"][string];
  let stepIdx = 0;
  for (const { stageId, stageIdx, ids: slice } of stepSlices) {
    for (const stepId of slice) {
      entities[`entity:${stepId}`] = step(
        stepId,
        `Step ${stepIdx + 1}`,
        `Subtitle ${stepIdx + 1}`,
        kinds[stepIdx % kinds.length] as "task" | "start" | "end" | "decision",
        categories[stageIdx]!,
      ) as SemanticDocument["entities"][string];
      const inlaneRel = inLane(stageId, stepId);
      relations[inlaneRel.id as string] = inlaneRel as unknown as SemanticDocument["relations"][string];
      if (stepIdx > 0) {
        const t = transition(`t${stepIdx}`, ids.steps[stepIdx - 1]!, stepId, `go ${stepIdx}`, stepIdx % 2 === 0);
        relations[t.id as string] = t as unknown as SemanticDocument["relations"][string];
      }
      stepIdx += 1;
    }
  }
  return {
    ...base,
    entities: entities as SemanticDocument["entities"],
    relations: relations as SemanticDocument["relations"],
    extensions: [createProcessFlowExtension({ direction: "LR", numbered: true })],
  };
}

const six = () => stageFixture({ stages: ["g1", "g2", "g3", "g4", "g5"], steps: ["a", "b", "c", "d", "e", "f"] });
const fourteen = () => stageFixture({ stages: ["h1", "h2", "h3", "h4", "h5"], steps: ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "s12", "s13", "s14"] });

describe("process stage lanes Svelte host", () => {
  it("renders stage lanes, centred cards, thin pill arrows and role legend for 6 and 14 steps", async () => {
    for (const doc of [six(), fourteen()]) {
      const mounted = render(DiagramSceneFigure, {
        legend: "top-right",
        legendMode: "expanded",
        document: doc,
        presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
        registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
        bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
        title: doc.documentId,
      });
      await tick();
      const root = mounted.container;
      expect(root.querySelector("[data-scene-refused]")).toBeNull();
      expect(root.querySelectorAll('[data-scene-kind="process"]')!.length).toBeGreaterThanOrEqual(11);
      expect(root.querySelectorAll(".st-diagramProcessBox")!.length).toBeGreaterThanOrEqual(6);
      expect(root.querySelectorAll('[data-scene-edge][data-connector-mode="r7"]')!.length).toBeGreaterThan(0);
      expect(root.querySelectorAll("[data-process-pill]")!.length).toBeGreaterThan(0);
      expect(root.querySelectorAll("[data-scene-legend]")).toHaveLength(1);
      expect(root.querySelector("[data-process-legend]")).not.toBeNull();
      expect(root.querySelectorAll("[data-process-role]")!.length).toBeGreaterThanOrEqual(5);
      expect(root.querySelector(".st-diagramCard-icon")).toBeNull();
      const svg = renderSceneSvg({
        legend: "top-right",
        legendMode: "expanded",
        document: doc,
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
        presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
        measureLines: cardLineMeasurer(),
        collapsed: [],
        targetWidth: 1280,
      });
      expect(svg.svg).toContain("data-process-legend");
      expect(svg.scene.processLegend?.entries.length).toBe(root.querySelectorAll("[data-process-role]").length);
    }
  });
});
