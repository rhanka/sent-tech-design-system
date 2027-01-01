import { describe, expect, it } from "vitest";
import { createStudio, createStudioView, type StudioDataset } from "../../src/studio";

const taxonomy = {
  schema: "engram_ontology_class_hierarchies_v1",
  hierarchies: {
    main: {
      root_class_ids: ["class:Root"],
      classes_by_id: {
        "class:Root": {
          id: "class:Root", label: "Root", parent_id: null, child_ids: ["class:SubA", "class:SubB"],
          level: 0, member_node_types: ["TypeRoot"], member_hierarchies: ["ABP", "ORG"],
        },
        "class:SubA": {
          id: "class:SubA", label: "SubA", parent_id: "class:Root", child_ids: [],
          level: 1, member_node_types: ["Widget"],
        },
        "class:SubB": {
          id: "class:SubB", label: "SubB", parent_id: "class:Root", child_ids: [],
          level: 1, member_node_types: ["Gadget"],
        },
      },
    },
  },
};

const forests = {
  schema: "engram_scene_hierarchies_v1",
  hierarchies: {
    ABP: {
      root_ids: ["AM01"],
      nodes_by_id: {
        AM01: { label: "Alpha Process", child_ids: ["AM01.01"] },
        "AM01.01": { label: "Alpha Child", child_ids: ["AM01"] },
      },
      orphan_ids: ["ORPH"],
      dangling_arc_count: 2,
    },
    ORG: {
      root_ids: ["AM01"],
      nodes_by_id: {
        AM01: { label: "Org Alpha", child_ids: [] },
      },
    },
  },
};

const nodes = [
  { id: "r1", label: "RootOne", type: "TypeRoot", community_name: "C1", x: 0, y: 0 },
  { id: "w1", label: "Alpha Widget", type: "Widget", community_name: "C1", registry_record_id: "AM01", x: 10, y: 0 },
  { id: "w2", label: "Beta Widget", type: "Widget", community_name: "C2", registry_record_id: "AM01.01", x: 20, y: 0 },
  { id: "g1", label: "Gamma Gadget", type: "Gadget", community_name: "C1", x: 30, y: 0 },
  { id: "g2", label: "Delta Gadget", type: "Gadget", community_name: "C2", x: 40, y: 0 },
  { id: "alien1", label: "Alien One", type: "Alien", community_name: "C1", x: 50, y: 0 },
];
const graph = {
  nodes,
  links: [
    { source: "r1", target: "w1" }, { source: "w1", target: "w2" }, { source: "w2", target: "g1" },
    { source: "g1", target: "g2" }, { source: "g2", target: "alien1" },
  ],
};
const dataset: StudioDataset = {
  id: "demo", label: "Demo", revision: "1", graph, taxonomy, forests,
  profile: { shapes: { Widget: "box" }, variants: { Widget: { fill: "none", border: "bold" } } },
};

function walk(widget: any, out: any[] = []): any[] {
  if (!widget || typeof widget !== "object") return out;
  out.push(widget);
  for (const child of widget.children ?? []) walk(child, out);
  return out;
}
const all = (view: any) => walk(view.snapshot.left);
const stateButtons = (view: any, key: string) =>
  all(view).filter((w: any) => w.kind === "button" && w.visibilityKey === key);
function openSections(view: any, ...keys: string[]) {
  for (const key of keys) view.ui.sections[key] = true;
  view.ui.refresh();
}

describe("bulk grouping levels", () => {
  it("goes partial to all to none at a level and preserves the community axis", () => {
    const c = createStudio({ dataset });
    c.dispatch({ type: "visibility", key: "community:C1", value: "grouped" });
    c.dispatch({ type: "visibility", key: "ontology:class:SubA", value: "grouped" });
    c.dispatch({ type: "level", value: 1 });
    expect(c.model.state.options.groupBy.grouped).toEqual(
      expect.arrayContaining(["ontology:class:SubA", "ontology:class:SubB", "community:C1"]));
    c.dispatch({ type: "level", value: 1 });
    expect(c.model.state.options.groupBy.grouped).toEqual(["community:C1"]);
    c.destroy();
  });

  it("shows n/m on the rail level button while partial", () => {
    const view = createStudioView({ dataset });
    view.controller.dispatch({ type: "visibility", key: "ontology:class:SubA", value: "grouped" });
    const button = all(view).find((w: any) => w.kind === "button" && w.label === "Sub-domain 1/2");
    expect(button).toBeTruthy();
    expect(button.pressed).toBe(false);
    expect(button.title).toBe("Group all to Sub-domain (1 of 2 grouped)");
    view.controller.dispatch({ type: "level", value: 1 });
    const allButton = all(view).find((w: any) => w.kind === "button" && w.label === "Sub-domain");
    expect(allButton.pressed).toBe(true);
    view.destroy();
  });

  it("groups taxonomy member types at the type level, repeated all clears", () => {
    const c = createStudio({ dataset });
    c.dispatch({ type: "level", value: 2 });
    expect(c.model.state.options.groupBy.grouped).toEqual(
      expect.arrayContaining(["type:TypeRoot", "type:Widget", "type:Gadget"]));
    expect(c.model.state.options.groupBy.grouped).not.toContain("type:Alien");
    c.dispatch({ type: "level", value: 2 });
    expect(c.model.state.options.groupBy.grouped).toEqual([]);
    c.destroy();
  });

  it("clearCommunities and level -1 clear only their own scope", () => {
    const c = createStudio({ dataset });
    c.dispatch({ type: "level", value: 1 });
    c.dispatch({ type: "visibility", key: "community:C2", value: "grouped" });
    c.dispatch({ type: "clearCommunities" });
    expect(c.model.state.options.groupBy.grouped.some(k => k.startsWith("community:"))).toBe(false);
    expect(c.model.state.options.groupBy.grouped.some(k => k.startsWith("ontology:"))).toBe(true);
    c.dispatch({ type: "level", value: -1 });
    expect(c.model.state.options.groupBy.grouped).toEqual([]);
    c.destroy();
  });

  it("groups every live community unless every one is already grouped", () => {
    const c = createStudio({ dataset });
    c.dispatch({ type: "visibility", key: "community:C1", value: "grouped" });
    c.dispatch({ type: "communities" });
    expect(c.model.state.options.groupBy.grouped).toEqual(
      expect.arrayContaining(["community:C1", "community:C2"]));
    c.dispatch({ type: "communities" });
    expect(c.model.state.options.groupBy.grouped).toEqual([]);
    c.destroy();
  });

  it("disables inactive ungroup and reset buttons", () => {
    const view = createStudioView({ dataset });
    const find = (label: string, title?: string) => all(view).find(
      (w: any) => w.kind === "button" && w.label === label && (!title || w.title === title));
    expect(find("Ungroup all", "Ungroup all ontology")?.disabled).toBe(true);
    expect(find("Ungroup all", "Ungroup all communities")?.disabled).toBe(true);
    expect(find("Reset visibility")?.disabled).toBe(true);
    view.controller.dispatch({ type: "visibility", key: "community:C1", value: "grouped" });
    expect(find("Ungroup all", "Ungroup all communities")?.disabled).toBe(false);
    expect(find("Reset visibility")?.disabled).toBe(false);
    view.destroy();
  });
});

describe("absorbed descendants and leaf adornments", () => {
  it("disables state buttons under a grouped parent with the parent title", () => {
    const view = createStudioView({ dataset });
    view.controller.dispatch({ type: "visibility", key: "ontology:class:Root", value: "grouped" });
    openSections(view, "ontology:class:Root", "ontology:class:SubA", "forest:class:Root:ABP");
    const sub = stateButtons(view, "ontology:class:SubA")[0];
    expect(sub.disabled).toBe(true);
    expect(sub.title).toContain("Root");
    const leaf = stateButtons(view, "type:Widget")[0];
    expect(leaf.disabled).toBe(true);
    expect(leaf.title).toContain("Root");
    const forestNode = stateButtons(view, "hierarchy:ABP:AM01")[0];
    expect(forestNode.disabled).toBe(true);
    const root = stateButtons(view, "ontology:class:Root")[0];
    expect(root.disabled).toBeFalsy();
    view.destroy();
  });

  it("exposes reveal, dismiss and choose on the state button and its branch", () => {
    const view = createStudioView({ dataset });
    openSections(view, "ontology:class:Root", "ontology:class:SubA");
    const button = stateButtons(view, "type:Widget")[0];
    expect(button.visibilityKey).toBe("type:Widget");
    expect(button.mode).toBe("normal");
    expect(button.dim).toBe(false);
    button.reveal();
    button.reveal();
    expect(view.ui.menu).toBe("type:Widget");
    button.dismiss();
    button.dismiss();
    expect(view.ui.menu).toBeNull();
    button.choose("grouped");
    expect(view.controller.model.state.options.groupBy.grouped).toContain("type:Widget");
    const branch = all(view).find((w: any) => w.kind === "branch" && w.visibilityKey === "type:Widget");
    expect(branch).toBeTruthy();
    expect(branch.mode).toBe("grouped");
    expect(typeof branch.choose).toBe("function");
    view.destroy();
  });

  it("dims rows under an active solo except the soloed row itself", () => {
    const view = createStudioView({ dataset });
    openSections(view, "ontology:class:Root", "ontology:class:SubA", "ontology:class:SubB");
    view.controller.dispatch({ type: "visibility", key: "type:Widget", value: "solo" });
    const soloed = stateButtons(view, "type:Widget")[0];
    expect(soloed.mode).toBe("solo");
    expect(soloed.dim).toBe(false);
    const other = stateButtons(view, "type:Gadget")[0];
    expect(other.dim).toBe(true);
    const branch = all(view).find((w: any) => w.kind === "branch" && w.visibilityKey === "type:Gadget");
    expect(branch.dim).toBe(true);
    view.destroy();
  });

  it("puts variant and isBox on leaf buttons from the profile", () => {
    const view = createStudioView({ dataset });
    openSections(view, "ontology:class:Root", "ontology:class:SubA");
    const leafButton = all(view).find(
      (w: any) => w.kind === "button" && w.label === "Widget" && !w.visibilityKey);
    expect(leafButton.variant).toEqual({ fill: "none", border: "bold" });
    expect(leafButton.isBox).toBe(true);
    view.destroy();
  });
});

describe("synthetic fold nodes", () => {
  it("clicking or opening a class fold toggles the group, never selects it", () => {
    const c = createStudio({ dataset });
    c.dispatch({ type: "visibility", key: "ontology:class:Root", value: "grouped" });
    const fold = c.model.graphView.scene.nodes.find((n: any) => n.ontology_node_kind === "class");
    expect(fold).toBeTruthy();
    c.dispatch({ type: "entity", value: fold.id });
    expect(c.model.state.options.groupBy.grouped).not.toContain("ontology:class:Root");
    expect(c.model.state.selection.entities).not.toContain(fold.id);
    c.dispatch({ type: "visibility", key: "ontology:class:Root", value: "grouped" });
    c.dispatch({ type: "open", value: fold.id });
    expect(c.model.state.options.groupBy.grouped).not.toContain("ontology:class:Root");
    expect(c.model.state.focusId).not.toBe(fold.id);
    expect(c.model.state.selection.entities).not.toContain(fold.id);
    c.destroy();
  });

  it("clicking a community fold toggles its community group", () => {
    const c = createStudio({ dataset });
    c.dispatch({ type: "visibility", key: "community:C1", value: "grouped" });
    const fold = c.model.graphView.scene.nodes.find((n: any) => n.community_node_kind === "community");
    expect(fold).toBeTruthy();
    expect(fold.community_key).toBe("C1");
    c.dispatch({ type: "entity", value: fold.id });
    expect(c.model.state.options.groupBy.grouped).not.toContain("community:C1");
    expect(c.model.state.selection.entities).not.toContain(fold.id);
    c.destroy();
  });
});

describe("mixed selection and the open source", () => {
  it("keeps the source while inspecting another selected entity and closes on owner removal or view change", () => {
    const c = createStudio({ dataset });
    c.dispatch({ type: "entities", value: ["w1", "w2"] });
    const source = { owner: "w2", id: "passage-1", scope: "entity" as const };
    c.dispatch({ type: "source", value: source });
    c.dispatch({ type: "focus", value: "w1" });
    expect(c.model.state.focusId).toBe("w1");
    expect(c.model.state.source).toEqual(source);
    c.dispatch({ type: "entity", value: "w2" });
    expect(c.model.state.source).toBeNull();
    c.dispatch({ type: "source", value: { owner: "w1", id: "passage-2", scope: "entity" } });
    c.dispatch({ type: "view", value: "answer" });
    expect(c.model.state.source).toBeNull();
    c.destroy();
  });
});

describe("forests", () => {
  it("keeps two forests separate with repeated raw ids, code + label titles and orphan notes", () => {
    const view = createStudioView({ dataset });
    openSections(view, "ontology:class:Root", "forest:class:Root:ABP", "forest:class:Root:ORG");
    const sections = all(view).filter((w: any) => w.kind === "section");
    expect(sections.some((w: any) => w.label === "ABP · 2")).toBe(true);
    expect(sections.some((w: any) => w.label === "ORG · 1")).toBe(true);
    expect(all(view).some((w: any) => w.label === "1 orphan · 2 unjoined arcs")).toBe(true);
    const orgButton = all(view).find(
      (w: any) => w.kind === "button" && w.title === "AM01 Org Alpha" && !w.visibilityKey);
    expect(orgButton).toBeTruthy();
    orgButton.run();
    expect(view.controller.model.state.selection.entities).toContain("w1");
    view.destroy();
  });

  it("row titles carry the process code plus the sidecar label", () => {
    const view = createStudioView({ dataset });
    openSections(view, "ontology:class:Root", "forest:class:Root:ABP");
    const button = all(view).find(
      (w: any) => w.kind === "button" && w.title === "AM01 Alpha Process");
    expect(button).toBeTruthy();
    expect(stateButtons(view, "hierarchy:ABP:AM01").length).toBeGreaterThan(0);
    view.destroy();
  });
});

describe("entity search grouping", () => {
  it("groups filtered results by type and opens the matching groups", () => {
    const view = createStudioView({ dataset });
    view.controller.dispatch({ type: "query", value: "widget" });
    const group = all(view).find((w: any) => w.kind === "section" && w.label === "Widget · 2");
    expect(group).toBeTruthy();
    expect(group.expanded).toBe(true);
    expect(group.children.filter((w: any) => w.kind === "button").map((w: any) => w.label))
      .toEqual(["Alpha Widget", "Beta Widget"]);
    expect(all(view).some((w: any) => w.label === "2 of 6 nodes")).toBe(true);
    expect(all(view).some((w: any) => w.label === "2 groups")).toBe(true);
    view.destroy();
  });

  it("shows an explicit no-match state in English and French", () => {
    const en = createStudioView({ dataset });
    en.controller.dispatch({ type: "query", value: "zzz" });
    expect(all(en).some((w: any) => w.label === "No matching entities.")).toBe(true);
    expect(all(en).some((w: any) => w.label === "0 of 6 nodes")).toBe(true);
    en.destroy();
    const fr = createStudioView({ dataset, locale: "fr" });
    fr.controller.dispatch({ type: "query", value: "zzz" });
    expect(all(fr).some((w: any) => w.label === "Aucune entité correspondante.")).toBe(true);
    fr.destroy();
  });

  it("keeps Show more working inside a type group", () => {
    const many = {
      id: "demo", label: "Demo", revision: "1",
      graph: {
        nodes: Array.from({ length: 55 }, (_, i) => ({
          id: `n${i}`, label: `Item ${String(i).padStart(2, "0")}`, type: "Widget", x: i, y: 0,
        })),
        links: [],
      },
    } as StudioDataset;
    const view = createStudioView({ dataset: many });
    openSections(view, "entities", "entity-type:Widget");
    const items = () => all(view).filter(
      (w: any) => w.kind === "button" && w.title?.startsWith("Item "));
    expect(items()).toHaveLength(50);
    const more = all(view).find((w: any) => w.kind === "button" && w.label === "Show more");
    expect(more).toBeTruthy();
    more.run();
    expect(items()).toHaveLength(55);
    view.destroy();
  });
});

describe("window counts and timed reset", () => {
  it("reports the loaded denominator for matches and the corpus total only for the window summary", () => {
    const windowGraph = {
      nodes: [
        { id: "a", label: "Alpha", type: "Widget", x: 0, y: 0 },
        { id: "b", label: "Beta", type: "Widget", x: 10, y: 0 },
      ],
      links: [{ source: "a", target: "b" }],
    };
    const view = createStudioView({
      dataset: { id: "demo", label: "Demo", revision: "w", scene: { ...windowGraph, stats: { windowed: true } }, corpusNodeCount: 500 },
    });
    view.controller.dispatch({ type: "query", value: "alpha" });
    const muted = all(view).filter((w: any) => w.kind === "muted").map((w: any) => w.label);
    expect(muted).toContain("Bounded slice · 2 of 500 nodes · 1 link");
    expect(muted).toContain("1 of 2 nodes");
    view.destroy();
  });

  it("uses the singular for a single community group", () => {
    const one = createStudioView({
      dataset: {
        id: "demo", label: "Demo", revision: "1",
        graph: { nodes: [
          { id: "a", label: "A", type: "Widget", community_name: "C1", x: 0, y: 0 },
          { id: "b", label: "B", type: "Widget", community_name: "C1", x: 10, y: 0 },
        ], links: [{ source: "a", target: "b" }] },
      } as StudioDataset,
    });
    const muted = all(one).filter((w: any) => w.kind === "muted").map((w: any) => w.label);
    expect(muted).toContain("1 group");
    one.destroy();
    const fr = createStudioView({
      dataset: {
        id: "demo", label: "Demo", revision: "1",
        graph: { nodes: [
          { id: "a", label: "A", type: "Widget", community_name: "C1", x: 0, y: 0 },
          { id: "b", label: "B", type: "Widget", community_name: "C1", x: 10, y: 0 },
        ], links: [{ source: "a", target: "b" }] },
      } as StudioDataset,
      locale: "fr",
    });
    expect(all(fr).filter((w: any) => w.kind === "muted").map((w: any) => w.label)).toContain("1 groupe");
    fr.destroy();
  });

  it("shows ISO bounds and explicit all-dates state, Off disabled when no cursor", () => {
    const timed = {
      id: "demo", label: "Demo", revision: "1",
      graph: {
        nodes: [
          { id: "a", label: "A", type: "Widget", x: 0, y: 0, t: 0, t_end: 86400000 },
          { id: "b", label: "B", type: "Widget", x: 10, y: 0, t: 86400000, t_end: 172800000 },
        ],
        links: [{ source: "a", target: "b" }],
      },
    } as StudioDataset;
    const view = createStudioView({ dataset: timed });
    const scrub = walk(view.snapshot.part ?? view.snapshot.left);
    const widgets = walk(view.snapshot.left);
    expect(widgets.some((w: any) => w.label === "1970-01-01")).toBe(true);
    expect(widgets.some((w: any) => w.label === "1970-01-03")).toBe(true);
    expect(scrub.length).toBeGreaterThan(0);
    const off = () => widgets.find((w: any) => w.kind === "button" && w.label === "Off");
    expect(widgets.some((w: any) => w.label === "All dates")).toBe(true);
    expect(off()?.disabled).toBe(true);
    view.controller.dispatch({ type: "time", value: 86400000 });
    const after = walk(view.snapshot.left);
    const offAfter = after.find((w: any) => w.kind === "button" && w.label === "Off");
    expect(offAfter?.disabled).toBe(false);
    offAfter.run();
    expect(view.controller.model.state.options.timeCursor).toBeNull();
    const reset = walk(view.snapshot.left);
    expect(reset.find((w: any) => w.kind === "button" && w.label === "Off")?.disabled).toBe(true);
    expect(reset.some((w: any) => w.label === "All dates")).toBe(true);
    view.destroy();
  });
});

