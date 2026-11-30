import { describe, expect, it } from "vitest";
import { projectArchimateM1Scene } from "../../src/presentation/diagramSceneModel.js";

const M1_INPUT = {
  entities: [
    { id: "entity:schedule-group", type: "grouping", name: "Scheduling" },
    { id: "entity:planner", type: "application-component", name: "Planner" },
    { id: "entity:calendar", type: "application-component", name: "Calendar" },
  ],
  grouping: { group: "entity:schedule-group", member: "entity:planner" },
  association: {
    relation: "relation:planner-calendar",
    source: "entity:planner",
    target: "entity:calendar",
  },
} as const;

describe("archimate first paint (M1.4b)", () => {
  it("paints both components in the grouping, with the association", () => {
    const scene = projectArchimateM1Scene({
      entities: [...M1_INPUT.entities],
      grouping: { ...M1_INPUT.grouping },
      association: { ...M1_INPUT.association },
    });
    expect(scene.diagnostics).toEqual([]);
    expect(scene.cards).toHaveLength(2);
    expect(scene.cards[0]).toMatchObject({
      entityId: "entity:planner",
      title: "Planner",
      icon: "archimate-application-component",
      group: "entity:schedule-group",
    });
    expect(scene.cards[1]).toMatchObject({ entityId: "entity:calendar", icon: "archimate-application-component" });
    for (const card of scene.cards) expect(card.iconFace).toBeTruthy();
    expect(scene.groupLabel).toBe("schedule-group");
    expect(scene.associationLabel).toBe("planner-calendar: planner → calendar");
  });

  it("reports an unknown symbol with its ref and emits no card", () => {
    const scene = projectArchimateM1Scene({
      entities: [...M1_INPUT.entities, { id: "entity:odd", type: "uml-class", name: "Odd" }],
      grouping: { ...M1_INPUT.grouping },
      association: { ...M1_INPUT.association },
    });
    expect(scene.diagnostics).toEqual([{ code: "unknown-symbol", ref: "uml-class" }]);
    expect(scene.cards).toHaveLength(2);
    expect(scene.cards.some((card) => card.entityId === "entity:odd")).toBe(false);
  });
});
