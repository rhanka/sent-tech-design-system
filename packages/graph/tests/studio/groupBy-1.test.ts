import { describe, expect, it } from "vitest";
import { buildScene } from "../scene/profile";
import { createDefaultViewerState, toggleGroupOntology, toggleGroupType, toggleGroupCommunity } from "../../src/studio";
import { sampleGraph, sampleHierarchies, groupedGraphFor } from "./groupBy-fixture1";

describe("B2 §2 — ONTOLOGY per-item grouping regroups the graph (the fixed bug)", () => {
  it("checking a DOMAIN folds its whole subtree into the domain class node", () => {
    const graph = sampleGraph();
    const ch = sampleHierarchies();
    let state = createDefaultViewerState();
    state = toggleGroupOntology(state, "class:People");
    const out = groupedGraphFor(graph, ch, state.options.groupBy.grouped);
    const ids = out.nodes.map((n) => n.id);
    for (const member of ["holmes", "watson", "moriarty", "yard"]) {
      expect(ids, `${member} must fold under class:People`).not.toContain(member);
    }
    const peopleNode = out.nodes.find((n) => n.id === "class:People");
    expect(peopleNode, "class:People fold node must be present").toBeTruthy();
    expect(peopleNode.collapsed).toBe(true);
    expect(peopleNode.hidden_node_count).toBe(6);
    expect(ids).toContain("baker");
    expect(ids).toContain("moor");
    expect(out.nodes.length).toBeLessThan(graph.nodes.length);
  });
  it("checking a SUB-DOMAIN leaf class folds only its members", () => {
    const graph = sampleGraph();
    const ch = sampleHierarchies();
    let state = createDefaultViewerState();
    state = toggleGroupOntology(state, "class:Person");
    const out = groupedGraphFor(graph, ch, state.options.groupBy.grouped);
    const ids = out.nodes.map((n) => n.id);
    for (const member of ["holmes", "watson", "moriarty"]) {
      expect(ids).not.toContain(member);
    }
    expect(ids).toContain("yard");
    expect(ids).toContain("baker");
    const personNode = out.nodes.find((n) => n.id === "class:Person");
    expect(personNode.hidden_node_count).toBe(3);
  });
  it("the collapsed graph builds a scene carrying the class fold node", () => {
    const graph = sampleGraph();
    const out = groupedGraphFor(graph, sampleHierarchies(), ["ontology:class:People"]);
    const scene = buildScene(out, { showWeakLinks: true });
    expect(scene.nodes.some((n) => n.ontology_node_kind === "class")).toBe(true);
  });
});

describe("B2 §2 — TYPE (leaf) grouping folds entities into their type", () => {
  it("checking a Type folds every entity of that `type` into a type node", () => {
    const graph = sampleGraph();
    let state = createDefaultViewerState();
    state = toggleGroupType(state, "Character");
    const out = groupedGraphFor(graph, sampleHierarchies(), state.options.groupBy.grouped);
    const ids = out.nodes.map((n) => n.id);
    for (const member of ["holmes", "watson", "moriarty"]) {
      expect(ids).not.toContain(member);
    }
    const typeNode = out.nodes.find((n) => n.type_node_kind === "type");
    expect(typeNode, "a Type fold node must be present").toBeTruthy();
    expect(typeNode.type_name).toBe("Character");
    expect(typeNode.collapsed).toBe(true);
    expect(typeNode.hidden_node_count).toBe(3);
    for (const kept of ["yard", "baker", "moor"]) expect(ids).toContain(kept);
    const scene = buildScene(out, { showWeakLinks: true });
    expect(scene.nodes.some((n) => n.type_node_kind === "type")).toBe(true);
  });
  it("mixing ontology + community + type folds all three at once", () => {
    const graph = sampleGraph();
    let state = createDefaultViewerState();
    state = toggleGroupType(state, "Location");
    state = toggleGroupOntology(state, "class:Organization");
    state = toggleGroupCommunity(state, "Hound");
    const out = groupedGraphFor(graph, sampleHierarchies(), state.options.groupBy.grouped);
    const kinds = out.nodes
      .map((n) => n.type_node_kind || n.community_node_kind || n.ontology_node_kind)
      .filter(Boolean)
      .sort();
    expect(kinds).toContain("type");
    expect(kinds).toContain("community");
    expect(kinds).toContain("class");
  });
});
