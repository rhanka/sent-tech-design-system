/**
 * Generation of the CLOSED document schemas of Focus v2.1 `component` sections.
 *
 * WHY GENERATE
 * Design §2.1 proposed `props: Record<string, JsonValue>` and
 * `slots?: Record<string, SlotNode[]>`: two open dictionaries, which the
 * schema review refused (P1-1). The gate therefore learns nothing from a
 * dictionary and everything from the pinned contract. Generating the branch
 * from the snapshot keeps one source of truth: a contract change moves the
 * schema, the digest and the pinned document together, and no `Record<string,
 * …>` survives anywhere in the wire model.
 *
 * The digest is a `const` in the branch: a document that pins another digest
 * is refused by the schema before any resolver runs.
 *
 * WHERE THE BRANCHES LIVE
 * The builders themselves are in `json-schema.ts`, because a slot child is a
 * complete instance of its own contract (`SlotChild ::= Component | String`,
 * spec §5) and that construction has to recurse through the same module that
 * admits the schemas. This file owns the snapshot-level composition only.
 */

import { lookupOf, sectionSchema } from "./json-schema.js";
import { sortByJcs } from "./json-schema.js";
import type { ContractSnapshot, NonUnionSchema, Schema } from "./types.js";

/**
 * The `ComponentSection` v2.1 schema of a whole snapshot: one discriminated
 * branch per (component, contractDigest) pair, `component` as discriminant.
 */
export function documentSchema(snapshot: ContractSnapshot): Schema {
  const registry = lookupOf(snapshot.contracts);
  return {
    oneOf: sortByJcs<NonUnionSchema>(snapshot.contracts.map((contract) => sectionSchema(contract, registry))),
  };
}

export { propsEnvelopeSchema, sectionSchema, deriveSlotsSchema } from "./json-schema.js";
