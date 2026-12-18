import type { Id, Sha256, Validator, Refusal, PlanContext, StagedEffects } from "./index.js";
import { ensure, sha } from "./batch.js";

export interface EditExtension<X extends { op: string }> {
  id: Id;
  schemaDigest: Sha256;
  buildDigest: Sha256;
  decode(value: unknown, context: PlanContext): X | Refusal;
  lower(op: X, context: PlanContext): StagedEffects | Refusal;
  validate: Validator;
}

export type ExtensionPins = Pick<EditExtension<never>, "id" | "buildDigest" | "schemaDigest">;
export type Binding<X extends { op: string }> = EditExtension<X> & { tags: readonly string[] };
export function registerExtension<X extends { op: string }>(pins: ExtensionPins, pack: Binding<X>): Binding<X> {
  ensure(
    pins.id &&
      pins.id === pack.id &&
      sha(pins.schemaDigest) &&
      pins.schemaDigest === pack.schemaDigest &&
      sha(pins.buildDigest) &&
      pins.buildDigest === pack.buildDigest,
    "extension-mismatch",
  );
  ensure(
    [pack.decode, pack.lower, pack.validate].every((f) => typeof f === "function"),
    "missing-handler",
  );
  ensure(
    new Set(pack.tags).size === pack.tags.length && pack.tags.every((tag) => tag && !coreTags.includes(tag)),
    "duplicate-registration",
  );
  return Object.freeze({ ...pack, tags: Object.freeze([...pack.tags]) });
}
export const drawingTags = [
  "addOccurrence",
  "removeOccurrence",
  "addPort",
  "deletePort",
  "move",
  "resize",
  "pin",
  "unpin",
  "redock",
  "setWaypoints",
  "group",
  "ungroup",
  "setLayer",
  "setFoldDefault",
  "layout",
];
export const coreTags = [
  ...drawingTags,
  "test",
  "addEntity",
  "setAttribute",
  "connect",
  "reconnect",
  "reparent",
  "deleteEntity",
  "deleteRelation",
];
