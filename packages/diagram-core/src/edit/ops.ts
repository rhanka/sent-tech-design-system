import type { AttributeValue, EntityRef, RelationRef, OccurrenceRef, Point } from "../index.js";
import type { Glue } from "./constraints.js";

export type SemanticOp =
  | { op: "addEntity"; entity: EntityRef; type: string; attributes: Record<string, AttributeValue> }
  | { op: "connect"; relation: RelationRef; type: string; source: EntityRef; target: EntityRef }
  | { op: "setAttribute"; target: EntityRef; field: string; value: AttributeValue }
  | { op: "test"; target: EntityRef; field: string; equals: AttributeValue };
export type Assignment = Glue & {
  op: "connect";
  type: "assignment";
  relation: RelationRef;
  occurrence: OccurrenceRef;
};
export type DrawingOp =
  | Assignment
  | { op: "test"; target: OccurrenceRef; field: "lock"; equals: Point }
  | { op: "move"; target: OccurrenceRef; point: Point }
  | { op: "unpin" | "group" | "ungroup"; target: OccurrenceRef }
  | ({ op: "layout"; respectPins: true } & (
      | { scope: "view" }
      | { scope: "selection"; occurrences: OccurrenceRef[] }
    ));
export type CoreOp = SemanticOp | DrawingOp;
export type EditOp<X extends { op: string } = never> = CoreOp | X;
