import { describe, expect, it } from "vitest";
import { injectOntologyClassNodes, computeDegrees } from "../../src/scene";
import { buildScene, computeGodClass } from "../scene/profile";
import { baseGraph, classHierarchies } from "./classNodes-fixture1";

describe("injectOntologyClassNodes — leaf mode (default)", () => {
  it("adds leaf class nodes + has_instance edges to PRESENT members only", () => {
    const graph = baseGraph();
    const out = injectOntologyClassNodes(graph, classHierarchies());
    expect(out).not.toBe(graph);
    expect(out.nodes).toHaveLength(3 + 2);
    const ids = out.nodes.map((n) => n.id);
    expect(ids).toContain("class:Character");
    expect(ids).toContain("class:Location");
    expect(ids).not.toContain("class:Agent");
    const classNode = out.nodes.find((n) => n.id === "class:Character");
    expect(classNode).toMatchObject({
      id: "class:Character",
      label: "Character",
      type: "OntologyClass",
      ontology_node_kind: "class",
      ontology_class_id: "Character",
      level: 1,
    });
    const memberEdges = out.links.filter((e) => e.relation === "has_instance");
    expect(memberEdges).toHaveLength(3);
    for (const e of memberEdges) {
      expect(e.structural).toBe(true);
      expect(e.ontology_edge_kind).toBe("membership");
    }
    const charMembers = memberEdges
      .filter((e) => e.source === "class:Character")
      .map((e) => e.target)
      .sort();
    expect(charMembers).toEqual(["char_holmes", "char_watson"]);
    expect(memberEdges.some((e) => e.target === "char_ghost")).toBe(false);
    expect(out.links.some((e) => e.relation === "subclass_of")).toBe(false);
  });
  it("never mutates the input graph", () => {
    const graph = baseGraph();
    injectOntologyClassNodes(graph, classHierarchies());
    expect(graph.nodes).toHaveLength(3);
    expect(graph.links).toHaveLength(3);
  });
});

describe("injectOntologyClassNodes — all mode", () => {
  it("injects EVERY class + subclass_of edges between them", () => {
    const graph = baseGraph();
    const out = injectOntologyClassNodes(graph, classHierarchies(), { levels: "all" });
    const ids = out.nodes.map((n) => n.id);
    expect(ids).toContain("class:Agent");
    expect(ids).toContain("class:Character");
    expect(ids).toContain("class:Location");
    const subclassEdges = out.links.filter((e) => e.relation === "subclass_of");
    expect(subclassEdges).toHaveLength(1);
    expect(subclassEdges[0]).toMatchObject({
      source: "class:Agent",
      target: "class:Character",
      structural: true,
      ontology_edge_kind: "subclass",
    });
    const memberEdges = out.links.filter((e) => e.relation === "has_instance");
    expect(memberEdges).toHaveLength(3);
  });
});

describe("injectOntologyClassNodes — absent / empty artifact", () => {
  it("returns the graph UNCHANGED for null / empty hierarchies", () => {
    const graph = baseGraph();
    expect(injectOntologyClassNodes(graph, null)).toBe(graph);
    expect(injectOntologyClassNodes(graph, {})).toBe(graph);
    expect(injectOntologyClassNodes(graph, { hierarchies: {} })).toBe(graph);
  });
});

describe("injectOntologyClassNodes — idempotency / dedup", () => {
  it("re-injecting over an already-injected graph is a no-op", () => {
    const graph = baseGraph();
    const once = injectOntologyClassNodes(graph, classHierarchies());
    const twice = injectOntologyClassNodes(once, classHierarchies());
    expect(twice.nodes).toHaveLength(once.nodes.length);
    expect(twice.links).toHaveLength(once.links.length);
    expect(twice).toBe(once);
  });
});

describe("synthetic structural edges do not change the god-class election", () => {
  it("god-class + degrees are identical with and without injected class nodes", () => {
    const graph = baseGraph();
    const injected = injectOntologyClassNodes(graph, classHierarchies());
    const baseDeg = computeDegrees(graph.nodes, graph.links);
    const injDeg = computeDegrees(injected.nodes, injected.links);
    for (const node of graph.nodes) {
      expect(injDeg.get(node.id)).toBe(baseDeg.get(node.id));
    }
    expect(injDeg.get("class:Character")).toBe(0);
    expect(injDeg.get("class:Location")).toBe(0);
    const baseMax = Math.max(...baseDeg.values());
    const injMax = Math.max(...injDeg.values());
    expect(computeGodClass(injected.nodes, injDeg, injMax)).toBe(
      computeGodClass(graph.nodes, baseDeg, baseMax),
    );
    expect(computeGodClass(injected.nodes, injDeg, injMax)).toBe("Character");
  });
  it("buildScene renders class nodes as roundedbox without disturbing entity boxes", () => {
    const graph = baseGraph();
    const injected = injectOntologyClassNodes(graph, classHierarchies());
    const baseScene = buildScene(graph, { showWeakLinks: true });
    const injScene = buildScene(injected, { showWeakLinks: true });
    const baseHolmes = baseScene.nodes.find((n) => n.id === "char_holmes");
    const injHolmes = injScene.nodes.find((n) => n.id === "char_holmes");
    expect(injHolmes.shape).toBe(baseHolmes.shape);
    const classNode = injScene.nodes.find((n) => n.id === "class:Character");
    expect(classNode.shape).toBe("roundedbox");
    expect(classNode.type).toBe("OntologyClass");
    expect(classNode.ontology_node_kind).toBe("class");
    expect(classNode.ontology_class_id).toBe("Character");
    const memberEdge = injScene.edges.find(
      (e) => e.relation === "has_instance" && e.source === "class:Character",
    );
    expect(memberEdge.dash).toBe("dotted");
    expect(memberEdge.structural).toBe(true);
    expect(memberEdge.ontology_edge_kind).toBe("membership");
  });
});
