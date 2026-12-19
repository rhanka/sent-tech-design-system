import { describe, expect, it } from "vitest";
import { buildForestList, selectTaxonomyHierarchy } from "../../src/scene";
import { buildOntologyTree } from "../scene/profile";
import { amClassTree, sidecar, typeList, forests, tree, byLabel } from "./ontologyTree-fixture1";

describe("buildOntologyTree — ONE ontology with the process forests nested", () => {
  it("orders the first level Process / Tool / Data / Org first", () => {
    expect(tree.map((n) => n.label).slice(0, 4)).toEqual([
      "Process",
      "Tool",
      "Data",
      "Org",
    ]);
  });
  it("ABP and PROCESS_STD expand into their REAL multi-level tree, not a node-type dead end", () => {
    const process = byLabel(tree, "Process");
    const abp = byLabel(process.subs, "ABP");
    const process_std = byLabel(process.subs, "PROCESS_STD");
    expect(abp.forests.map((f) => f.key)).toEqual(["abp_process_tree"]);
    expect(process_std.forests.map((f) => f.key)).toEqual(["process_std_process_tree"]);
    const abpNodes = abp.forests[0].hierarchy.nodes_by_id;
    expect(abp.forests[0].rootIds).toEqual(["DE"]);
    expect(abpNodes["DE"].child_ids).toEqual(["DE.AI"]);
    expect(abpNodes["DE.AI"].child_ids).toEqual(["DE.AI.01"]);
    expect(abpNodes["DE.AI.01"].level).toBe(2);
    const processStdNodes = process_std.forests[0].hierarchy.nodes_by_id;
    expect(process_std.forests[0].rootIds).toEqual(["AM01"]);
    expect(processStdNodes["AM01"].child_ids).toEqual(["AM0104"]);
  });
  it("puts the generic Process entities under Process/Unreconciled — NEVER under Methods", () => {
    const process = byLabel(tree, "Process");
    const unreconciled = byLabel(process.subs, "Unreconciled");
    expect(unreconciled.types).toEqual([{ key: "Process", count: 5886 }]);
    const methods = byLabel(tree, "Methods");
    const methodTypes = methods.types.map((t) => t.key);
    expect(methodTypes).not.toContain("Process");
    expect(methodTypes.sort()).toEqual(["InstructionActivity", "Method"]);
    expect(methods.subs).toEqual([]);
    expect(methods.count).toBe(1434 + 3531);
    const labels = [];
    const walk = (n) => {
      labels.push(n.label);
      n.subs.forEach(walk);
    };
    tree.forEach(walk);
    expect(labels).not.toContain("Process Catalog");
    expect(labels).not.toContain("Methods & Activities");
  });
  it("counts a class from its own types plus its descendants", () => {
    const process = byLabel(tree, "Process");
    expect(process.count).toBe(2040 + 2285 + 5886);
    expect(byLabel(process.subs, "ABP").count).toBe(2040);
  });
  it("a class may carry a forest AND its own types (Org)", () => {
    const org = byLabel(tree, "Org");
    expect(org.forests.map((f) => f.key)).toEqual(["org_unit_tree"]);
    expect(org.types).toEqual([{ key: "OrganizationUnit", count: 4280 }]);
  });
  it("leaves NO 'Other' bucket when the taxonomy covers every live type", () => {
    expect(tree.map((n) => n.label)).not.toContain("Other");
  });
  it("keeps an unclaimed forest inside the SAME tree (never a second accordion)", () => {
    const noOrgBinding = structuredClone(amClassTree);
    delete noOrgBinding.hierarchies.am_class_tree.classes_by_id["class:Org"]
      .member_hierarchies;
    const t = buildOntologyTree(typeList, noOrgBinding, forests);
    const orphanRoot = t.find((n) => n.id === "__hierarchy__:org_unit_tree");
    expect(orphanRoot).toBeTruthy();
    expect(orphanRoot.forests[0].key).toBe("org_unit_tree");
  });
  it("still refuses a non-taxonomy hierarchy (the 'Other 47575' regression)", () => {
    const bogus = {
      hierarchies: {
        abp_process_tree: {
          root_class_ids: ["class:DE"],
          classes_by_id: { "class:DE": { id: "class:DE", label: "DE", child_ids: [] } },
        },
      },
    };
    expect(selectTaxonomyHierarchy(bogus.hierarchies, new Map(), 47762)).toBeNull();
    expect(buildOntologyTree(typeList, bogus, [])).toBeNull();
    expect(buildOntologyTree(typeList, null, [])).toBeNull();
  });
});

describe("F6 — artifacts are gated on their declared schema first", () => {
  it("refuses a class-shaped taxonomy that declares the SIDECAR schema", () => {
    const misdeclared = { ...amClassTree, schema: "graphify_scene_hierarchies_v1" };
    expect(buildOntologyTree(typeList, misdeclared, forests)).toBeNull();
  });
  it("still accepts the taxonomy when it declares the RIGHT schema", () => {
    const declared = {
      ...amClassTree,
      schema: "graphify_ontology_class_hierarchies_v1",
    };
    expect(buildOntologyTree(typeList, declared, forests)).toBeTruthy();
  });
  it("buildForestList refuses a document declaring the class-hierarchies schema", () => {
    const misdeclared = { ...sidecar, schema: "graphify_ontology_class_hierarchies_v1" };
    expect(buildForestList(misdeclared)).toEqual([]);
  });
  it("buildForestList keeps a correctly-declared sidecar", () => {
    const declared = { ...sidecar, schema: "graphify_scene_hierarchies_v1" };
    expect(buildForestList(declared).map((f) => f.key)).toEqual([
      "abp_process_tree",
      "process_std_process_tree",
      "org_unit_tree",
    ]);
  });
  it("buildForestList drops entries that are not forest objects", () => {
    const malformed = {
      hierarchies: {
        good: { root_ids: ["A"], nodes_by_id: { A: { child_ids: [] } } },
        nulled: null,
        stringly: "abp_process_tree",
        listed: [],
      },
    };
    expect(buildForestList(malformed).map((f) => f.key)).toEqual(["good"]);
  });
});
