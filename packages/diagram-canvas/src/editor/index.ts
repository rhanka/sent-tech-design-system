export {
  cooperation,
  validateProject,
  legacy,
  box,
  ids,
  occurrenceIds,
  selectionFor,
  typeOf,
  nameOf,
  library,
  delivery,
  courier,
  dock,
  sides,
  ports,
  desk,
  allowsAssignment,
  assignmentIssue,
  type Point,
  type Dock,
  type Geometry,
  type PortSide,
  type OccurrenceRef,
  type Project,
} from "./project.js";
export {
  acquire,
  anchor,
  drawing,
  membership,
  routes,
  snapDefaults,
  snapMove,
  type Guides,
  type Snap,
} from "./geometry.js";
export { assignment, batch, type Gesture, type ProposalOp, type Batch } from "./commands.js";
export { palette, miniature, type Concept } from "./palette.js";
export * from "./session.js";

export type { BpmnWriteOptions, BpmnWriteResult, BpmnWriteWarning } from "../views/io/bpmn-write.js";
export async function newBpmnProject() {
  return (await import("../views/io/bpmn-write.js")).newBpmnProject();
}
export async function writeBpmn(
  project: import("../views/project.js").BpmnProject | import("./core/v2.js").EditorProjectV2,
  options?: import("../views/io/bpmn-write.js").BpmnWriteOptions,
) {
  if (!project.bpmnViews) throw new Error(
    options?.locale?.toLowerCase().startsWith("fr") ? "Ouvrez un projet BPMN à enregistrer." : "Open a BPMN project to save.");
  return (await import("../views/io/bpmn-write.js")).writeBpmn({ ...project, bpmnViews: project.bpmnViews }, options);
}
