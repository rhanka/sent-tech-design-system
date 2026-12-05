import {
  createDocument,
  documentRef,
  entityRef,
  enumeration,
  relationRef,
  text,
  type Entity,
  type Relation,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { STATE_PROFILE_ID } from "@sentropic/diagram-core";

function state(id: string, name: string, kind: string, description?: string): Entity {
  return {
    id: entityRef(id),
    profile: STATE_PROFILE_ID,
    type: "state",
    attributes: {
      name: text(name),
      kind: enumeration(kind),
      ...(description === undefined ? {} : { description: text(description) }),
    },
  } as Entity;
}

function transition(
  id: string,
  from: string,
  to: string,
  attributes: { readonly event?: string; readonly guard?: string; readonly action?: string; readonly kind?: string },
): Relation {
  return {
    id: relationRef(id),
    profile: STATE_PROFILE_ID,
    type: "transition",
    attributes: {
      ...(attributes.event === undefined ? {} : { event: text(attributes.event) }),
      ...(attributes.guard === undefined ? {} : { guard: text(attributes.guard) }),
      ...(attributes.action === undefined ? {} : { action: text(attributes.action) }),
      ...(attributes.kind === undefined ? {} : { kind: enumeration(attributes.kind) }),
    },
    endpoints: [
      { role: "source", target: entityRef(from) },
      { role: "target", target: entityRef(to) },
    ],
  } as Relation;
}

/**
 * A neutral publish-and-review machine for the documentation example: an
 * initial draft, a guarded review, a retry back to the author, a composite
 * correction region, a self-transition, and a terminal archived state. No
 * client, product or internal vocabulary appears in it.
 */
export function stateExampleDocument(): SemanticDocument {
  const entities: Record<string, Entity> = Object.fromEntries(
    [
      state("draft", "Draft", "initial"),
      state("review", "In review", "normal", "A reader checks the page"),
      state("correction", "Correction", "composite", "Author reworks the page"),
      state("published", "Published", "normal"),
      state("archived", "Archived", "final"),
    ].map((entity) => [entity.id, entity]),
  );
  const relations: Record<string, Relation> = Object.fromEntries(
    [
      transition("draft.review", "draft", "review", { event: "submit" }),
      transition("review.published", "review", "published", { event: "approve", guard: "checks pass" }),
      transition("review.correction", "review", "correction", { event: "request changes" }),
      transition("correction.review", "correction", "review", { event: "resubmit", kind: "retry" }),
      transition("correction.correction", "correction", "correction", { event: "rework", action: "edit page" }),
      transition("published.archived", "published", "archived", { event: "archive" }),
    ].map((relation) => [relation.id, relation]),
  );
  return {
    ...createDocument({ documentId: documentRef("state-example"), profileRefs: [STATE_PROFILE_ID] }),
    entities,
    relations,
  };
}
