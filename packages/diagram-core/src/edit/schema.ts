import { ensure, limits, digest } from "./batch.js";
import { coreTags } from "./extensions.js";

// JSON Schema draft 2020-12. Target-dependent fields are resolved by planEdit.
type Schema = Record<string, unknown>;
const string = { type: "string", minLength: 1 };
const number = { type: "number" };
const integer = { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const literal = (value: unknown) => ({ const: value });
const list = (items: Schema) => ({ type: "array", items });
const object = (properties: Schema, optional: string[] = []) => ({
  type: "object",
  properties,
  required: Object.keys(properties).filter((k) => !optional.includes(k)),
  additionalProperties: false,
});
const ref = (kind: string) => ({ ...string, pattern: "^" + kind + ":[^:\\s]+$" });
const opId = { ...string, pattern: "^[a-zA-Z0-9_-]{1,96}$" };
const hash = { type: "string", pattern: "^[a-f0-9]{64}$" };
const base = object({
  revision: integer,
  projectDigest: hash,
  viewHeads: { type: "object", minProperties: 1, propertyNames: ref("view"), additionalProperties: hash },
});
const scope = { documentId: ref("document"), viewId: ref("view") };
const target = ref("occurrence"),
  entity = ref("entity"),
  relation = ref("relation");
const point = object({ x: number, y: number });
const dock = object(
  {
    occurrence: target,
    side: { enum: ["north", "east", "south", "west"] },
    fraction: { type: "number", minimum: 0, maximum: 1 },
    port: { enum: ["upper", "lower"] },
  },
  ["port"],
);
const scalar = {
  oneOf: [
    object({ kind: { enum: ["text", "date", "enum", "reference"] }, value: { type: "string" } }),
    object({ kind: literal("boolean"), value: { type: "boolean" } }),
    object({ kind: literal("quantity"), value: number, unit: string }),
  ],
};
const attribute = { oneOf: [scalar, object({ kind: literal("collection"), items: list(scalar) })] };
const operation = (op: string, props: Schema) => object({ op: literal(op), ...props });
const operations = [
  operation("test", { target, field: literal("lock"), equals: point }),
  operation("test", { target: entity, field: string, equals: attribute }),
  operation("addEntity", {
    entity,
    type: { enum: ["node", "container"] },
    attributes: { type: "object", required: ["name"], additionalProperties: attribute },
  }),
  operation("setAttribute", { target: entity, field: string, value: attribute }),
  operation("connect", { type: { enum: ["link", "contains"] }, relation, source: entity, target: entity }),
  operation("connect", { type: literal("assignment"), relation, occurrence: target, source: dock, target: dock }),
  operation("move", { target, point }),
  ...["unpin", "group", "ungroup"].map((op) => operation(op, { target })),
  operation("layout", { scope: literal("view"), respectPins: literal(true) }),
  operation("layout", {
    scope: literal("selection"),
    respectPins: literal(true),
    occurrences: { ...list(target), minItems: 1, uniqueItems: true },
  }),
];
function envelope(extensions: Schema, variants: Schema[]) {
  return object({
    schema: literal("ds:diagram-edit/1"),
    opId,
    ...scope,
    profile: { enum: ["generic@2", "archimate@2"] },
    ...extensions,
    base,
    ops: { ...list({ anyOf: [...operations, ...variants] }), minItems: 1, maxItems: limits.operations },
  });
}
const draft = "https://json-schema.org/draft/2020-12/schema";
export function batchSchema(): Schema {
  return { $schema: draft, ...envelope({}, []) };
}
export interface Declaration {
  id: string;
  operations: readonly { op: string; variant?: string; schema: ReturnType<typeof object> }[];
}
export function combineEditSchema(declaration: Declaration, handlers: readonly string[]): Schema {
  const { id } = declaration;
  const seen = new Set<string>();
  ensure(id && declaration.operations.length, "missing-declaration");
  const variants = declaration.operations.map(({ op, variant, schema }) => {
    const key = digest([op, variant ?? null]);
    ensure(
      !seen.has(key) &&
        handlers.includes(op) &&
        (!coreTags.includes(op) || (variant && ["addEntity", "connect", "setAttribute", "test"].includes(op))),
      "invalid-registration",
    );
    seen.add(key);
    ensure(
      schema.type === "object" &&
        schema.additionalProperties === false &&
        schema.required.includes("op") &&
        (schema.properties.op as Schema).const === op,
      "open-operation",
    );
    function closed(v: unknown) {
      if (v && typeof v === "object") {
        ensure(!Object.hasOwn(v, "$ref") && !Object.hasOwn(v, "$dynamicRef"), "unresolved-reference");
        Object.values(v).forEach(closed);
      }
    }
    closed(schema);
    return schema;
  });
  return { $schema: draft, oneOf: [envelope({}, []), envelope({ extensions: literal([id]) }, variants)] };
}
export function toolsSchema(): Schema {
  const ids = list(string),
    nullable = { anyOf: [string, { type: "null" }] };
  const diagnostic = object({
    code: string,
    message: string,
    opIndex: { anyOf: [integer, { type: "null" }] },
    severity: { enum: ["error", "warning"] },
    refs: ids,
    path: { type: "string" },
    recovery: string,
  });
  const value = {
    oneOf: [object({ kind: literal("value"), value: {} }), object({ kind: { enum: ["absent", "redacted"] } })],
  };
  const change = object({ refs: ids, path: string, before: value, after: value });
  const triple = { proposalId: string, candidateDigest: hash };
  const review = object({
    ...triple,
    kind: { enum: ["preview", "needs-source-review"] },
    base,
    expiresAt: integer,
    readSet: ids,
    writeSet: ids,
    changes: object({ model: list(change), placement: list(change), evidence: ids }),
    diagnostics: list(diagnostic),
  });
  const request = {
    key: object({ workspace: string, project: string, principal: string, opId }),
    requestDigest: hash,
  };
  const receipt = object(
    {
      ...request,
      ...triple,
      eventId: string,
      result: base,
      outcome: { enum: ["Saved", "Proposed"] },
      outboxId: string,
    },
    ["outboxId"],
  );
  const status = { enum: ["pending", "rejected", "expired", "superseded", "accepted"] };
  const entry = object(
    { proposalId: string, request: object(request), status, at: integer, actor: string, reason: string },
    ["reason"],
  );
  const outbox = object({
    id: string,
    request: object(request),
    version: integer,
    sourceRevision: string,
    kind: { enum: ["source-review", "legacy-projection"] },
    payloadRef: string,
    status: {
      enum: ["Proposed", "sent", "approved", "incorporated", "declined", "withdrawn", "retry", "projected"],
    },
    attempts: integer,
  });
  const result = object({ entry, receipt, outbox }, ["receipt", "outbox"]);
  const refusal = object({ kind: literal("refused"), diagnostics: list(diagnostic), existing: result }, [
    "existing",
  ]);
  const conflict = object({
    kind: literal("conflict"),
    currentBase: base,
    differences: list(object({ refs: ids, path: string, base: value, current: value, proposed: value })),
  });
  const page = { ...scope, limit: { ...integer, minimum: 1, maximum: 256 }, cursor: string };
  const snapshot = object({
    ...scope,
    base,
    sourceRevision: string,
    profile: string,
    extensions: ids,
    facts: list({}),
    targets: ids,
    capabilities: { type: "object" },
    limits: { type: "object" },
    busy: { type: "boolean" },
    truncated: { type: "boolean" },
    nextCursor: nullable,
  });
  const event = object(
    {
      ...request,
      sequence: integer,
      eventId: string,
      causationId: string,
      delegatedAgent: string,
      proposalId: string,
      authorityKind: { enum: ["user", "user-gesture", "incorporation"] },
      gesture: object({
        kind: { enum: ["drop", "submit", "nudge", "toolbar", "undo", "redo"] },
        shownDigest: hash,
      }),
      proposedAt: integer,
      decidedAt: integer,
      reviewer: string,
      decision: string,
      sourceRevision: string,
      validationRef: string,
      versions: { type: "object", additionalProperties: string },
      before: base,
      after: base,
      operationsRef: string,
      pinDiffRef: string,
      geometryDiffRef: string,
      inverseRef: string,
      receiptRef: string,
    },
    ["delegatedAgent", "gesture"],
  );
  const method = (input: Schema, ...results: Schema[]) => ({ input, result: { anyOf: results } });
  const revert = method(object({ eventId: string, opId, base }), review, refusal, conflict);
  return {
    version: 1,
    limits,
    methods: {
      "diagram.read": method(
        object({ ...page, selection: ids, depth: integer }, ["cursor", "selection", "depth"]),
        snapshot,
      ),
      "diagram.propose": method({ $ref: "diagram-edit-1.json" }, review, refusal, conflict),
      "diagram.accept": method(object({ ...triple, reviewedBase: hash }), receipt, review, refusal, conflict),
      "diagram.reject": method(object({ proposalId: string }), status, refusal),
      "diagram.status": method(object({ opId }), result, { type: "null" }),
      "diagram.history": method(object(page, ["cursor"]), object({ events: list(event), nextCursor: nullable })),
      "diagram.undo": revert,
      "diagram.redo": revert,
    },
  };
}
