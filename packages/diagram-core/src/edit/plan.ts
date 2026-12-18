import {
  applyTransaction,
  generic2Profile,
  parseRef,
  type ValidationOptions,
  type Command,
  type DiagramState,
  type AttributeValue,
} from "../index.js";
import type {
  Batch,
  Binding,
  FamilyCapabilities,
  Validator,
  Json,
  EditDiagnostic,
  ChangeList,
  DrawingOp,
  SemanticOp,
  Refusal,
  Conflict,
  Drawing,
  Project,
  Content,
} from "./index.js";
import { projectHead, drawingOf, verifyProject } from "./heads.js";
import { checkBatch, clone, digest, fields, ensure, limits, sorted } from "./batch.js";
import { changesBetween, conflict } from "./review.js";
import { refused } from "./diagnostics.js";
import { stageDrawing } from "./retained.js";
import { snapshot } from "./capabilities.js";
import { drawingTags } from "./extensions.js";
import { validateCandidate, diagnostic } from "./validate.js";

export type Operation = { op: string };
export interface PlanOptions {
  validation: ValidationOptions;
  capabilities: FamilyCapabilities;
  validate: Validator;
  extension?: Binding<Operation>;
  projectScene?: (context: PlanContext) => Json;
  routes?: (drawing: Drawing) => Record<string, unknown>;
  sourceRequest?: (context: PlanContext) => Json | undefined;
}
export type PlanContext = {
  before: Project;
  staged: Content;
  index: number;
  options: PlanOptions;
  agent: boolean;
  limits: typeof limits;
};
export type StagedEffects = {
  semantic: readonly SemanticOp[];
  companions: Record<string, Json>;
  dependencies: readonly string[];
  evidence?: readonly string[];
};
export type CandidateState = {
  next: Project;
  changes: ChangeList;
  readSet: string[];
  writeSet: string[];
  diagnostics: readonly EditDiagnostic[];
  sourceRequest?: Json;
  withdrawal?: { id: string; version: number };
};
export type Plan = CandidateState | Conflict | Refusal;

function native(op: SemanticOp, state: DiagramState) {
  switch (op.op) {
    case "addEntity": {
      const type = generic2Profile.entityTypes.find((t) => t.id === op.type);
      return (
        type &&
        ["node", "container"].includes(op.type) &&
        Object.keys(op.attributes).every((k) => type.attributes.some((a) => a.name === k))
      );
    }
    case "connect":
      return (
        ["link", "contains"].includes(op.type) && typeof op.source === "string" && typeof op.target === "string"
      );
    case "test":
    case "setAttribute": {
      const entity = state.document.entities[op.target];
      ensure(entity, "unresolved-ref");
      return generic2Profile.entityTypes
        .find((t) => t.id === entity.type)
        ?.attributes.some((a) => a.name === op.field);
    }
    default:
      return false;
  }
}
function attribute(value: AttributeValue) {
  if (value.kind === "collection") {
    fields(value, "kind items");
    value.items.forEach(attribute);
  } else {
    fields(value, value.kind === "quantity" ? "kind value unit" : "kind value");
    if (value.kind === "quantity")
      ensure(typeof value.unit === "string" && Number.isFinite(value.value), "attribute-type-mismatch");
    else if (value.kind === "boolean") ensure(typeof value.value === "boolean", "attribute-type-mismatch");
    else
      ensure(
        "value" in value &&
          typeof value.value === "string" &&
          ["enum", "date", "text", "reference"].includes(value.kind),
        "attribute-type-mismatch",
      );
  }
}
function semanticCommand(op: SemanticOp, state: DiagramState): Command | undefined {
  const profile = "generic@2";
  ensure(native(op, state), "unknown-type-or-field");
  switch (op.op) {
    case "addEntity": {
      fields(op, "op entity type attributes");
      ensure(parseRef("entity", op.entity, "").ok && !Array.isArray(op.attributes), "malformed-ref");
      Object.values(op.attributes).forEach(attribute);
      return {
        kind: "create-entity",
        entity: { id: op.entity, type: op.type, attributes: op.attributes, profile },
      };
    }
    case "connect": {
      fields(op, "op relation type source target");
      ensure(
        parseRef("relation", op.relation, "").ok &&
          [op.source, op.target].every((id) => parseRef("entity", id, "").ok && state.document.entities[id]),
        "unresolved-ref",
      );
      const roles = op.type === "contains" ? ["parent", "child"] : ["source", "target"];
      return {
        kind: "create-relation",
        relation: {
          id: op.relation,
          profile,
          type: op.type,
          attributes: {},
          endpoints: [op.source, op.target].map((target, i) => ({ target, role: roles[i]! })),
        },
      };
    }
    case "setAttribute":
      fields(op, "op target field value");
      attribute(op.value);
      return { kind: "update-entity-attributes", entity: op.target, attributes: { [op.field]: op.value } };
    case "test":
      fields(op, "op target field equals");
      attribute(op.equals);
      ensure(
        digest(state.document.entities[op.target]!.attributes[op.field]) === digest(op.equals),
        "test-failed",
      );
  }
}

function refs(op: Operation) {
  const targets: string[] = [];
  function visit(v: unknown) {
    if (typeof v === "string" && /^(entity|relation|occurrence|view|port):/.test(v)) targets.push(v);
    else if (v && typeof v === "object") Object.values(v).forEach(visit);
  }
  visit(op);
  return targets;
}
export function finishPlan(context: PlanContext, dependencies: string[] = [], evidence: string[] = []): Plan {
  const { before, staged, options } = context;
  const next = projectHead(staged, before.manifest, before);
  ensure(next.base.projectDigest !== before.base.projectDigest, "No changes needed");
  const routes = (p: Project) => (p.scene ? {} : options.routes!(drawingOf(p)));
  const changes = changesBetween(before, next, routes(before), routes(next), sorted(evidence));
  ensure(changes.model.length + changes.placement.length <= limits.expansion, "expansion-limit");
  const writeSet = sorted([...changes.model, ...changes.placement].flatMap((c) => c.refs));
  const readSet = sorted([
    before.documentId,
    ...Object.keys(before.heads),
    ...snapshot(before, options).targets,
    ...before.companionRefs,
    ...dependencies,
    ...evidence,
    ...writeSet,
  ]);
  const sourceRequest = options.sourceRequest?.(context);
  const candidate: CandidateState = {
    next,
    changes,
    readSet,
    writeSet,
    diagnostics: [],
    ...(sourceRequest === undefined ? {} : { sourceRequest }),
  };
  candidate.diagnostics = validateCandidate(candidate, context);
  if (candidate.diagnostics.some((d) => d.severity === "error"))
    return { kind: "refused", diagnostics: candidate.diagnostics };
  return candidate;
}

export function planEdit(before: Project, input: Batch<Operation>, options: PlanOptions, agent = true): Plan {
  let index: number | null = null;
  try {
    const batch = clone(input),
      pack = options.extension;
    checkBatch(batch, pack?.id);
    verifyProject(before);
    const { documentId, viewId, model, manifest } = before;
    ensure(
      batch.documentId === documentId &&
        batch.viewId === viewId &&
        batch.profile === model.document.profileRefs[0],
      "profile-mismatch",
    );
    ensure(
      (manifest.pins.extension ?? "") === (pack?.id ?? "") &&
        (!pack || (manifest.pins.build === pack.buildDigest && manifest.pins.declaration === pack.schemaDigest)),
      "extension-mismatch",
    );
    if (digest(batch.base) !== digest(before.base)) return conflict(batch.base, before);
    const staged = clone(before);
    const context: PlanContext = { before, staged, index: 0, options, agent, limits };
    const commands: Command[] = [],
      dependencies: string[] = [],
      evidence: string[] = [];
    const drawing = before.scene ? undefined : drawingOf(staged);
    const run = () => {
      const outcome = applyTransaction(
        model,
        { commandId: batch.opId, baseRevision: batch.base.revision, commands },
        options.validation,
      );
      if (outcome.status === "rejected")
        return { kind: "refused" as const, diagnostics: outcome.diagnostics.map((d) => diagnostic(d, index)) };
      staged.model = outcome.state;
    };
    let used = false;
    for (const [i, op] of batch.ops.entries()) {
      index = context.index = i;
      const targets = refs(op);
      const intent = {
        op: op.op,
        targets,
        ...("field" in op && typeof op.field === "string" ? { field: op.field } : {}),
      };
      if (!drawing && (drawingTags.includes(op.op) || ("occurrence" in op && op.op === "connect")))
        return refused("no-durable-placement", i, undefined, targets);
      const capability = options.capabilities.check(snapshot(staged, options), intent, targets);
      if (!capability.allowed) return refused(capability.recovery, i, capability.code, targets);
      dependencies.push(...targets);
      if (drawing) {
        ensure(batch.profile === "archimate@2", "profile-mismatch");
        stageDrawing(drawing, op as DrawingOp, commands, agent, i === batch.ops.length - 1);
        continue;
      }
      let operations: readonly SemanticOp[];
      if (native(op as SemanticOp, staged.model)) operations = [op as SemanticOp];
      else {
        ensure(
          pack &&
            batch.extensions &&
            (pack.tags.includes(op.op) || ["addEntity", "connect", "setAttribute", "test"].includes(op.op)),
          "extension-mismatch",
        );
        used = true;
        const decoded = pack.decode(op, context);
        if ("kind" in decoded) return decoded;
        const lowered = pack.lower(decoded, context);
        if ("kind" in lowered) return lowered;
        dependencies.push(...lowered.dependencies);
        evidence.push(...(lowered.evidence ?? []));
        staged.companions = { ...staged.companions, ...lowered.companions };
        ensure(
          lowered.semantic.length + Object.keys(lowered.companions).length <= limits.expansion,
          "expansion-limit",
        );
        operations = lowered.semantic;
      }
      for (const semantic of operations) {
        const command = semanticCommand(semantic, staged.model);
        if (!command) continue;
        commands.push(command);
        ensure(commands.length <= limits.expansion, "expansion-limit");
        // Each dry run starts at the same immutable base, so even a mixed
        // batch publishes exactly one semantic revision.
        const failure = run();
        if (failure) return failure;
      }
    }
    ensure(!batch.extensions || used, "extension-mismatch");
    if (drawing) {
      staged.constraints = { ...staged.constraints, [viewId]: drawing.constraints };
      staged.placement = { ...staged.placement, [viewId]: drawing.placement };
      if (digest(drawing.view) !== digest(before.retained[viewId])) {
        commands.push({ kind: "replace-view", view: viewId, source: drawing.view, collapsed: [] });
        const failure = run();
        if (failure) return failure;
        staged.retained = { ...staged.retained, [viewId]: staged.model.views[viewId]! };
      }
    } else {
      ensure(options.projectScene && staged.scene, "missing-projector");
      staged.scene = { ...staged.scene, projection: options.projectScene(context) };
    }
    index = null;
    return finishPlan(context, dependencies, evidence);
  } catch (error) {
    return refused(error, index);
  }
}
