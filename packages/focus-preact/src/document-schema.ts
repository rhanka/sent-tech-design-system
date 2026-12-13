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
 */

import type {
  Contract,
  ContractSnapshot,
  NonUnionSchema,
  ObjectSchema,
  Schema,
  SignalDeclaration,
} from "./types.js";
import { deriveSlotsSchema } from "./json-schema.js";

const MAX_TEXT = 16_384;
const MAX_NAME = 128;

function closedObject(properties: { [key: string]: Schema }, required: string[]): ObjectSchema {
  return { type: "object", additionalProperties: false, properties, required };
}

function stringSchema(maxLength: number, minLength = 0): Schema {
  return minLength > 0 ? { type: "string", minLength, maxLength } : { type: "string", maxLength };
}

/** The closed literal value schema: a literal must fit the destination. */
function valueSourceSchema(signal: SignalDeclaration): Schema {
  const fromEvent: ObjectSchema = closedObject({ from: { const: "event" } }, ["from"]);
  const fromEventField: ObjectSchema = closedObject(
    { from: { const: "event" }, field: stringSchema(MAX_NAME, 1) },
    ["from", "field"],
  );
  const fromState: ObjectSchema = closedObject({ from: { const: "state" }, name: stringSchema(MAX_NAME, 1) }, [
    "from",
    "name",
  ]);
  const fromLiteral: ObjectSchema = closedObject({ from: { const: "literal" }, value: signal.schema }, [
    "from",
    "value",
  ]);
  return { oneOf: [fromEvent, fromEventField, fromState, fromLiteral] };
}

/**
 * The action branches an event declaration permits, one closed object each.
 * A branch exists only when the contract declares it: there is no generic
 * "action" fallback, so an undeclared target is refused structurally.
 */
function actionBranches(contract: Contract, eventName: string): NonUnionSchema[] {
  const event = (contract.events ?? []).find((candidate) => candidate.name === eventName);
  const signals = new Map((contract.signals ?? []).map((signal) => [signal.name, signal]));
  const branches: NonUnionSchema[] = [];
  for (const permission of event?.actions ?? []) {
    if (permission.action === "navigateAnchor") {
      branches.push(closedObject({ action: { const: "navigateAnchor" }, anchor: stringSchema(MAX_NAME, 2) }, ["action", "anchor"]));
      continue;
    }
    if (permission.action === "exportComments") {
      branches.push(
        closedObject({ action: { const: "exportComments" }, format: { enum: ["json", "yaml"] } }, ["action", "format"]),
      );
      continue;
    }
    const signal = signals.get(permission.state);
    if (signal === undefined) continue;
    if (permission.action === "toggle") {
      branches.push(closedObject({ action: { const: "toggle" }, state: { const: signal.name } }, ["action", "state"]));
      continue;
    }
    branches.push(
      closedObject(
        { action: { const: permission.action }, state: { const: signal.name }, value: valueSourceSchema(signal) },
        ["action", "state", "value"],
      ),
    );
  }
  return branches;
}

/** The closed `props` schema of one component branch. */
export function propsEnvelopeSchema(contract: Contract): ObjectSchema {
  const properties: { [key: string]: Schema } = { values: contract.propsSchema };
  const required: string[] = ["values"];
  const signals = contract.signals ?? [];
  if (signals.length > 0) {
    const stateProperties: { [key: string]: Schema } = {};
    for (const signal of [...signals].sort((left, right) => (left.name < right.name ? -1 : 1))) {
      stateProperties[signal.name] = signal.schema;
    }
    properties.state = closedObject(stateProperties, Object.keys(stateProperties).sort());
    required.push("state");
  }
  const events = contract.events ?? [];
  if (events.length > 0) {
    const onProperties: { [key: string]: Schema } = {};
    for (const event of [...events].sort((left, right) => (left.name < right.name ? -1 : 1))) {
      const branches = actionBranches(contract, event.name);
      if (branches.length === 1) onProperties[event.name] = branches[0] as Schema;
      else if (branches.length > 1) onProperties[event.name] = { oneOf: branches };
    }
    properties.on = closedObject(onProperties, []);
  }
  return closedObject(properties, required);
}

/** The closed v2.1 `component` section schema of one contract branch. */
export function sectionSchema(contract: Contract): ObjectSchema {
  const properties: { [key: string]: Schema } = {
    kind: { const: "component" },
    id: stringSchema(MAX_NAME, 1),
    component: { const: contract.id },
    contractDigest: { const: contract.contractDigest },
    props: propsEnvelopeSchema(contract),
  };
  const required = ["kind", "id", "component", "contractDigest", "props"];
  if ((contract.slots ?? []).length > 0) {
    properties.slots = deriveSlotsSchema(contract);
    if ((contract.slots ?? []).some((slot) => slot.min > 0)) required.push("slots");
  }
  properties.caption = stringSchema(MAX_TEXT);
  properties.alt = stringSchema(MAX_TEXT);
  properties.accessibleName = stringSchema(MAX_TEXT);
  return closedObject(properties, required);
}

/**
 * The `ComponentSection` v2.1 schema of a whole snapshot: one discriminated
 * branch per (component, contractDigest) pair, `component` as discriminant.
 */
export function documentSchema(snapshot: ContractSnapshot): Schema {
  return {
    oneOf: [...snapshot.contracts]
      .sort((left, right) => (left.id < right.id ? -1 : 1))
      .map((contract) => sectionSchema(contract)),
  };
}
