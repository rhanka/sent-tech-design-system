import { buildForestList } from "../../src/scene";
import { buildOntologyTree } from "../scene/profile";

export const amClassTree = {
  hierarchies: {
    am_class_tree: {
      root_class_ids: [
        "class:Process",
        "class:Tool",
        "class:Data",
        "class:Org",
        "class:Methods",
      ],
      classes_by_id: {
        "class:Process": {
          id: "class:Process",
          label: "Process",
          child_ids: ["class:ABP", "class:PROCESS_STD", "class:Unreconciled"],
        },
        "class:ABP": {
          id: "class:ABP",
          label: "ABP",
          member_node_types: ["ABPProcess"],
          member_hierarchies: ["abp_process_tree"],
        },
        "class:PROCESS_STD": {
          id: "class:PROCESS_STD",
          label: "PROCESS_STD",
          member_node_types: ["ProcessStdProcess"],
          member_hierarchies: ["process_std_process_tree"],
        },
        "class:Unreconciled": {
          id: "class:Unreconciled",
          label: "Unreconciled",
          member_node_types: ["Process"],
        },
        "class:Tool": { id: "class:Tool", label: "Tool", child_ids: ["class:Application"] },
        "class:Application": {
          id: "class:Application",
          label: "Application",
          member_node_types: ["DigitalApplicationTool"],
        },
        "class:Data": { id: "class:Data", label: "Data", child_ids: ["class:Data Objects"] },
        "class:Data Objects": {
          id: "class:Data Objects",
          label: "Data Objects",
          member_node_types: ["DataObject"],
        },
        "class:Org": {
          id: "class:Org",
          label: "Org",
          member_hierarchies: ["org_unit_tree"],
          member_node_types: ["OrganizationUnit"],
        },
        "class:Methods": {
          id: "class:Methods",
          label: "Methods",
          member_node_types: ["InstructionActivity", "Method"],
        },
      },
    },
  },
};

export const sidecar = {
  hierarchies: {
    abp_process_tree: {
      root_ids: ["DE"],
      dangling_arc_count: 0,
      orphan_ids: [],
      nodes_by_id: {
        DE: { parent_id: null, child_ids: ["DE.AI"], level: 0, label: "Develop" },
        "DE.AI": {
          parent_id: "DE",
          child_ids: ["DE.AI.01"],
          level: 1,
          label: "Architect and Integrate the Aircraft",
        },
        "DE.AI.01": { parent_id: "DE.AI", child_ids: [], level: 2, label: "Organize" },
      },
    },
    process_std_process_tree: {
      root_ids: ["AM01"],
      dangling_arc_count: 0,
      orphan_ids: [],
      nodes_by_id: {
        AM01: { parent_id: null, child_ids: ["AM0104"], level: 0, label: "Manage Safety" },
        AM0104: { parent_id: "AM01", child_ids: [], level: 1, label: "Report Occurrences" },
      },
    },
    org_unit_tree: {
      root_ids: ["AB"],
      dangling_arc_count: 0,
      orphan_ids: [],
      nodes_by_id: { AB: { parent_id: null, child_ids: [], level: 0, label: "client-org" } },
    },
  },
};

export const typeList = [
  { key: "DataObject", count: 11663 },
  { key: "Process", count: 5886 },
  { key: "OrganizationUnit", count: 4280 },
  { key: "Method", count: 3531 },
  { key: "ProcessStdProcess", count: 2285 },
  { key: "ABPProcess", count: 2040 },
  { key: "InstructionActivity", count: 1434 },
  { key: "DigitalApplicationTool", count: 78 },
];

export const forests = buildForestList(sidecar);

export const tree = buildOntologyTree(typeList, amClassTree, forests);

export const byLabel = (nodes, label) => nodes.find((n) => n.label === label);
