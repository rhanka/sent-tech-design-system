import { desk, legacy, nameOf, occurrenceIds, type Project } from "@sentropic/diagram-canvas/editor";
import { shippedSceneBindings, shippedSceneRegistry } from "@sentropic/diagram-canvas/diagramSceneModel";
import type { DiagramSceneFigureProps } from "../DiagramSceneFigure.svelte";

type Document = Project["document"];
type View = Project["view"];

const PROFILE = "archimate@2";
const DESK = "occurrence:dispatch-desk";

/**
 * The visual desk of the original drawing holds cards, so the reader shows it
 * as an ArchiMate grouping that folds. Only this copy gains the grouping: the
 * project never records desk membership as a relationship.
 */
function withDesk({ document, view, constraints }: Project): { document: Document; view: View } {
  const entity = "entity:dispatch-desk";
  const group = "group:dispatch-desk";
  const relations: Record<string, unknown> = { ...document.relations };
  const relationOccurrences: Record<string, unknown> = { ...view.relationOccurrences };
  const entityOccurrences: Record<string, unknown> = {
    ...view.entityOccurrences,
    [DESK]: { id: DESK, entity, geometry: desk },
  };
  for (const member of constraints.members) {
    const node = view.entityOccurrences[member]!;
    const key = member.slice("occurrence:".length);
    const relation = `relation:desk.${key}`;
    const occurrence = `occurrence:desk.${key}`;
    entityOccurrences[member] = { ...node, group };
    relations[relation] = {
      id: relation, profile: PROFILE, type: "groupingContainment", attributes: {},
      endpoints: [{ role: "parent", target: entity }, { role: "child", target: node.entity }],
    };
    relationOccurrences[occurrence] = {
      id: occurrence, relation,
      endpoints: [{ role: "parent", occurrence: DESK }, { role: "child", occurrence: member }],
    };
  }
  return {
    document: {
      ...document,
      entities: {
        ...document.entities,
        [entity]: {
          id: entity, profile: PROFILE, type: "grouping",
          attributes: { name: { kind: "text", value: "Dispatch desk" }, aspect: { kind: "enum", value: "composite" } },
        },
      },
      relations,
    } as unknown as Document,
    view: {
      ...view, entityOccurrences, relationOccurrences,
      groups: { ...view.groups, [group]: { id: group, label: "Dispatch desk", occurrence: DESK } },
    } as unknown as View,
  };
}

/** The DiagramSceneFigure props that show a project at its authored geometry. */
export function readerScene(project: Project): Pick<
  DiagramSceneFigureProps, "document" | "view" | "registry" | "bindings" | "presentation" | "authoredGeometry"
> {
  const framed = legacy(project) && project.constraints.members.length > 0;
  const { document, view } = framed ? withDesk(project) : project;
  const entities: Record<string, unknown> = Object.fromEntries(occurrenceIds(project).map((id) =>
    [id, { form: "card", text: { title: nameOf(id, project) } }]));
  if (framed) entities[DESK] = { form: "container", text: { title: "Dispatch desk" } };
  return {
    document, view,
    registry: shippedSceneRegistry,
    bindings: shippedSceneBindings,
    presentation: { entities, legends: {}, categoryTokens: [] } as unknown as DiagramSceneFigureProps["presentation"],
    authoredGeometry: true,
  };
}
