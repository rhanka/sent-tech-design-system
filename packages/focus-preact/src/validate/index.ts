/**
 * The Focus component gate of lot F1: a pure function of
 * `(document, previous revision, approved snapshot, asset inventory, policy)`.
 *
 * WHAT IT NEVER DOES
 * No network, no clock, no filesystem, no environment read, no component
 * execution. Diagnostics are deterministic and ordered by RFC 6901 path then
 * code, so two runs on two machines produce the same bytes. Rendering failures
 * belong to the artifact builder, never to a gate code.
 *
 * ORDER OF WORK (it decides what a caller may trust)
 * 1. global anchor index over existing entities AND nested components, with
 *    collisions refused before any reference resolution (P1-3);
 * 2. snapshot triple and digest pinning;
 * 3. per-instance shape, declarative props, state, actions and slots;
 * 4. relational checks (spec §7);
 * 5. manifest projection: contracts referenced by id and digest only.
 */

import type { JsonValue } from "../canonical.js";
import { canonicalize, countNodes, depthOf, escapePointer, scalarsOf, utf8ByteLength } from "../canonical.js";
import type { Refusal } from "../codes.js";
import { compareRefusals } from "../codes.js";
import { isObjectSchema, validateValue } from "../json-schema.js";
import type {
  Action,
  Check,
  HostLimits,
  ComponentSection,
  Contract,
  ContractDossier,
  SignalDeclaration,
  SlotDeclaration,
  SnapshotRef,
} from "../types.js";
import { DIGEST_PATTERN, HOST_LIMITS, NAME_PATTERN, PROTOCOL_LIMITS, componentIdOfRef } from "../types.js";
import type { SnapshotHandle } from "../snapshot.js";

export interface AssetInventory {
  /** Local asset ids, immutable for the build. */
  has(id: string): boolean;
}

export interface ValidateOptions {
  snapshot: SnapshotHandle;
  /** Previous revision of the same dossier, for identity changes. */
  previous?: ContractDossier;
  /** Local assets available to the build; absent means an empty inventory. */
  assets?: AssetInventory;
  /** Stricter host bounds; defaults to the F1 profile of `types.ts`. */
  limits?: HostLimits;
}

export interface AnchorEntry {
  readonly id: string;
  readonly path: string;
  readonly kind: string;
}

export interface IdentityDelta {
  added: string[];
  removed: string[];
  retyped: { id: string; from: string; to: string }[];
  moved: { id: string; fromPath: string; toPath: string }[];
}

export interface ComponentManifest {
  contractSnapshot: SnapshotRef;
  components: { id: string; contractDigest: string }[];
}

export interface TextInstance {
  readonly kind: "text";
  readonly text: string;
}

export type SlotChildInstance = RenderedInstance | TextInstance;

/** Slot text is the only non-instance node; it carries no identity and no props. */
export function isTextInstance(child: SlotChildInstance): child is TextInstance {
  return (child as TextInstance).kind === "text";
}

export interface RenderedInstance {
  readonly section: ComponentSection;
  readonly contract: Contract;
  readonly path: string;
  readonly depth: number;
  readonly children: ReadonlyMap<string, SlotChildInstance[]>;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly refusals: Refusal[];
  readonly manifest: ComponentManifest | null;
  readonly anchors: AnchorEntry[];
  /** Validated render plan, document order, parents before children. */
  readonly plan: RenderedInstance[];
  /** Sections of other kinds, preserved untouched (F1 renders components). */
  readonly preserved: { id: string; kind: string; path: string }[];
  readonly identity: IdentityDelta | null;
  readonly stats: { instances: number; nodes: number; depth: number };
}

const PROPS_ENVELOPE_KEYS = new Set(["values", "state", "on"]);
/** Spec §5 `Component`, closed: an unspecified field is refused (§1). */
const COMPONENT_SECTION_KEYS = new Set([
  "kind",
  "id",
  "component",
  "contractDigest",
  "props",
  "slots",
  "caption",
  "alt",
  "accessibleName",
]);
const CODE_PROP_NAMES = new Set([
  "children",
  "dangerouslySetInnerHTML",
  "innerHTML",
  "outerHTML",
  "render",
  "ref",
  "html",
]);
const REMOTE_URL = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/;

function refusal(code: Refusal["code"], path: string, detail: string): Refusal {
  return { code, path, detail };
}

function isRecord(value: unknown): value is { [key: string]: JsonValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sortedUnique(refusals: Refusal[]): Refusal[] {
  const sorted = [...refusals].sort(compareRefusals);
  return sorted.filter(
    (item, index) => index === 0 || `${item.path}\u0000${item.code}\u0000${item.detail}` !== `${(sorted[index - 1] as Refusal).path}\u0000${(sorted[index - 1] as Refusal).code}\u0000${(sorted[index - 1] as Refusal).detail}`,
  );
}

// ---------------------------------------------------------------------------
// Anchors (R1–R6, global and recursive)
// ---------------------------------------------------------------------------

/**
 * The global anchor index. Identity is the anchor id alone: a move between
 * slots keeps it. Objects inside `props` are never traversed, so a business id
 * (a row id, a column key) can never become an anchor.
 */
export function buildAnchorIndex(dossier: ContractDossier): { anchors: AnchorEntry[]; collisions: Refusal[] } {
  const anchors: AnchorEntry[] = [];
  const byId = new Map<string, AnchorEntry[]>();
  const walk = (node: unknown, path: string) => {
    if (!isRecord(node)) return;
    if (typeof node.id === "string" && node.kind !== "text") {
      const entry: AnchorEntry = { id: node.id, path, kind: typeof node.kind === "string" ? node.kind : "" };
      anchors.push(entry);
      const list = byId.get(entry.id);
      if (list === undefined) byId.set(entry.id, [entry]);
      else list.push(entry);
    }
    if (!isRecord(node.slots)) return;
    for (const name of Object.keys(node.slots)) {
      const children = node.slots[name];
      if (!Array.isArray(children)) continue;
      for (const [index, child] of children.entries()) walk(child, `${path}/slots/${escapePointer(name)}/${index}`);
    }
  };
  for (const [index, section] of (dossier.sections as unknown[]).entries()) walk(section, `/sections/${index}`);

  const collisions: Refusal[] = [];
  for (const [id, entries] of [...byId.entries()].sort((left, right) => (left[0] < right[0] ? -1 : 1))) {
    if (entries.length < 2) continue;
    const first = entries[0] as AnchorEntry;
    for (const entry of entries.slice(1)) {
      collisions.push(refusal("ANCHOR_COLLISION", entry.path, `anchor "${id}" is already declared at ${first.path}`));
    }
  }
  return { anchors, collisions };
}

/** R1–R6 across two revisions: identity is not the structural path. */
export function diffIdentities(previous: ContractDossier, next: ContractDossier): IdentityDelta {
  const index = (dossier: ContractDossier) => {
    const map = new Map<string, { path: string; component: string | null }>();
    const walk = (node: unknown, path: string) => {
      if (!isRecord(node)) return;
      if (typeof node.id === "string" && node.kind !== "text") {
        map.set(node.id, { path, component: typeof node.component === "string" ? node.component : null });
      }
      if (!isRecord(node.slots)) return;
      for (const name of Object.keys(node.slots)) {
        const children = node.slots[name];
        if (!Array.isArray(children)) continue;
        for (const [childIndex, child] of children.entries()) walk(child, `${path}/slots/${escapePointer(name)}/${childIndex}`);
      }
    };
    for (const [sectionIndex, section] of (dossier.sections as unknown[]).entries()) walk(section, `/sections/${sectionIndex}`);
    return map;
  };
  const before = index(previous);
  const after = index(next);
  const delta: IdentityDelta = { added: [], removed: [], retyped: [], moved: [] };
  for (const [id, entry] of after) {
    const old = before.get(id);
    if (old === undefined) {
      delta.added.push(id);
      continue;
    }
    if (old.component !== null && entry.component !== null && old.component !== entry.component) {
      delta.retyped.push({ id, from: old.component, to: entry.component });
    } else if (old.path !== entry.path) {
      delta.moved.push({ id, fromPath: old.path, toPath: entry.path });
    }
  }
  for (const id of before.keys()) if (!after.has(id)) delta.removed.push(id);
  delta.added.sort();
  delta.removed.sort();
  delta.retyped.sort((left, right) => (left.id < right.id ? -1 : 1));
  delta.moved.sort((left, right) => (left.id < right.id ? -1 : 1));
  return delta;
}

// ---------------------------------------------------------------------------
// Pointers and relational checks (spec §7)
// ---------------------------------------------------------------------------

/**
 * RFC 6901 over the own properties of the instance itself.
 *
 * WHAT IS NOT A LOOKUP
 * Array indexing. Spec §7.2 admits no notation for it ("Array indexing,
 * wildcard traversal, inherited properties and traversal into nested component
 * instances MUST NOT be supported"), so a numeric token on an array is absent,
 * not `array[n]`. Admission already refuses such a pointer; this keeps the
 * runtime from disagreeing with the admission proof.
 */
export function resolvePointer(root: JsonValue, pointer: string): { found: boolean; value: JsonValue } {
  if (pointer === "") return { found: true, value: root };
  if (!pointer.startsWith("/")) return { found: false, value: null };
  let current: JsonValue = root;
  for (const raw of pointer.slice(1).split("/")) {
    if (/~(?![01])/.test(raw)) return { found: false, value: null };
    const token = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!isRecord(current) || !Object.prototype.hasOwnProperty.call(current, token)) return { found: false, value: null };
    current = current[token] as JsonValue;
  }
  return { found: true, value: current };
}

function evaluateChecks(section: ComponentSection, contract: Contract, at: string, refusals: Refusal[]): void {
  const root = section as unknown as JsonValue;
  const read = (pointer: string): JsonValue | undefined => {
    const resolved = resolvePointer(root, pointer);
    if (!resolved.found) {
      refusals.push(refusal("CHECK_VALUE_ABSENT", at, `pointer ${pointer} resolves to nothing`));
      return undefined;
    }
    return resolved.value;
  };
  for (const [index, check] of (contract.checks ?? []).entries()) {
    const path = `${at}/checks/${index}`;
    const kind = (check as Check).kind;
    if (kind === "unique") {
      const value = read((check as { path: string }).path);
      if (value === undefined) continue;
      if (!Array.isArray(value)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "unique expects an array"));
        continue;
      }
      const seen = new Set<string>();
      for (const item of value) {
        const key = canonicalize(item);
        if (seen.has(key)) {
          refusals.push(refusal("CHECK_FAILED", path, `duplicate member ${key}`));
          break;
        }
        seen.add(key);
      }
    } else if (kind === "rowWidth") {
      const rows = read((check as { rows: string }).rows);
      const columns = read((check as { columns: string }).columns);
      if (rows === undefined || columns === undefined) continue;
      if (!Array.isArray(rows) || !Array.isArray(columns)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "rowWidth expects two arrays"));
        continue;
      }
      for (const [rowIndex, row] of rows.entries()) {
        if (!Array.isArray(row)) {
          refusals.push(refusal("CHECK_TYPE_MISMATCH", path, `row ${rowIndex} is not an array`));
          break;
        }
        if (row.length !== columns.length) {
          refusals.push(refusal("CHECK_FAILED", path, `row ${rowIndex} has ${row.length} cells for ${columns.length} columns`));
          break;
        }
      }
    } else if (kind === "member") {
      const value = read((check as { value: string }).value);
      const array = read((check as { array: string }).array);
      if (value === undefined || array === undefined) continue;
      if (!Array.isArray(array)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "member expects an array"));
        continue;
      }
      const key = canonicalize(value);
      if (!array.some((item) => canonicalize(item) === key)) {
        refusals.push(refusal("CHECK_FAILED", path, `${key} is not a member of the declared array`));
      }
    } else if (kind === "sameLength") {
      const left = read((check as { left: string }).left);
      const right = read((check as { right: string }).right);
      if (left === undefined || right === undefined) continue;
      if (!Array.isArray(left) || !Array.isArray(right)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "sameLength expects two arrays"));
        continue;
      }
      if (left.length !== right.length) refusals.push(refusal("CHECK_FAILED", path, `${left.length} vs ${right.length}`));
    } else if (kind === "index") {
      const value = read((check as { value: string }).value);
      const array = read((check as { array: string }).array);
      if (value === undefined || array === undefined) continue;
      if (typeof value !== "number" || !Number.isInteger(value) || !Array.isArray(array)) {
        refusals.push(refusal("CHECK_TYPE_MISMATCH", path, "index expects an integer and an array"));
        continue;
      }
      if (value < 0 || value >= array.length) refusals.push(refusal("CHECK_FAILED", path, `${value} is outside 0..${array.length - 1}`));
    } else {
      refusals.push(refusal("CHECK_INVALID_PATH", path, "unknown check kind"));
    }
  }
}

// ---------------------------------------------------------------------------
// Actions (spec §6.2, §6.3)
// ---------------------------------------------------------------------------

const ACTION_KEYS: Record<string, readonly string[]> = {
  set: ["action", "state", "value"],
  toggle: ["action", "state"],
  sort: ["action", "state", "value"],
  filter: ["action", "state", "value"],
  navigateAnchor: ["action", "anchor"],
  exportComments: ["action", "format"],
};

function admitAction(
  raw: unknown,
  signalSchemas: Map<string, SignalDeclaration>,
  path: string,
  refusals: Refusal[],
): Action | null {
  if (!isRecord(raw) || typeof raw.action !== "string") {
    refusals.push(refusal("ACTION_FORBIDDEN", path, "an action must be an object with a closed action name"));
    return null;
  }
  const allowed = ACTION_KEYS[raw.action];
  if (allowed === undefined) {
    refusals.push(refusal("ACTION_FORBIDDEN", path, `action "${raw.action}" is not part of the closed grammar`));
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!allowed.includes(key)) {
      refusals.push(refusal("ACTION_FORBIDDEN", `${path}/${escapePointer(key)}`, `field "${key}" is not part of action "${raw.action}"`));
    }
  }
  if (raw.action === "navigateAnchor") {
    if (typeof raw.anchor !== "string" || !NAME_PATTERN.test(raw.anchor)) {
      refusals.push(refusal("ACTION_TARGET_UNKNOWN", `${path}/anchor`, "anchor must match the anchor grammar"));
      return null;
    }
    return { action: "navigateAnchor", anchor: raw.anchor };
  }
  if (raw.action === "exportComments") {
    if (raw.format !== "json" && raw.format !== "yaml") {
      refusals.push(refusal("ACTION_TARGET_UNKNOWN", `${path}/format`, "export format must be json or yaml"));
      return null;
    }
    return { action: "exportComments", format: raw.format };
  }
  const state = raw.state;
  if (typeof state !== "string" || !signalSchemas.has(state)) {
    refusals.push(refusal("ACTION_STATE_UNKNOWN", `${path}/state`, `state "${String(state)}" is not a declared signal`));
    return null;
  }
  const signal = signalSchemas.get(state) as SignalDeclaration;
  if (raw.action === "toggle") {
    if ((signal.schema as { type?: string }).type !== "boolean") {
      refusals.push(refusal("ACTION_TARGET_UNKNOWN", `${path}/state`, "toggle needs a boolean signal"));
      return null;
    }
    return { action: "toggle", state };
  }
  const source = raw.value;
  if (!isRecord(source) || typeof source.from !== "string") {
    refusals.push(refusal("ACTION_VALUE_SOURCE_INVALID", `${path}/value`, "value source is mandatory"));
    return null;
  }
  const admitted = admitValueSource(source, `${path}/value`, signal, refusals);
  if (admitted === null) return null;
  return { action: raw.action as "set" | "sort" | "filter", state, value: admitted };
}

function admitValueSource(
  raw: { [key: string]: JsonValue },
  path: string,
  destination: SignalDeclaration,
  refusals: Refusal[],
): Action extends { value: infer V } ? V : never {
  if (raw.from === "event") {
    const keys = Object.keys(raw).sort();
    if (keys.length === 1) return { from: "event" } as never;
    if (keys.length === 2 && typeof raw.field === "string" && raw.field.length > 0) {
      return { from: "event", field: raw.field } as never;
    }
    refusals.push(refusal("ACTION_VALUE_SOURCE_INVALID", path, "event source takes an optional field only"));
    return null as never;
  }
  if (raw.from === "state") {
    if (typeof raw.name !== "string" || raw.name.length === 0) {
      refusals.push(refusal("ACTION_VALUE_SOURCE_INVALID", `${path}/name`, "state source needs a name"));
      return null as never;
    }
    return { from: "state", name: raw.name } as never;
  }
  if (raw.from === "literal") {
    const issues = validateValue(destination.schema, (raw.value ?? null) as JsonValue, `${path}/value`);
    for (const issue of issues) refusals.push(refusal("ACTION_VALUE_SOURCE_INVALID", issue.path, issue.detail));
    return (issues.length === 0 ? { from: "literal", value: raw.value as JsonValue } : null) as never;
  }
  refusals.push(refusal("ACTION_VALUE_SOURCE_INVALID", `${path}/from`, "unknown value source"));
  return null as never;
}

function actionPermitted(contract: Contract, eventName: string, action: Action): boolean {
  const event = (contract.events ?? []).find((candidate) => candidate.name === eventName);
  if (event === undefined) return false;
  return event.actions.some((permission) => {
    if (permission.action !== action.action) return false;
    if (permission.action === "set" || permission.action === "toggle" || permission.action === "sort" || permission.action === "filter") {
      return (action as { state: string }).state === permission.state;
    }
    if (permission.action === "exportComments") return (action as { format: string }).format === permission.format;
    return true;
  });
}

function sameSchema(left: JsonValue, right: JsonValue): boolean {
  return canonicalize(left) === canonicalize(right);
}

function payloadSchemaOf(contract: Contract, eventName: string): JsonValue | null {
  const event = (contract.events ?? []).find((candidate) => candidate.name === eventName);
  return event === undefined ? null : (event.payloadSchema as unknown as JsonValue);
}

/** A field source requires the field declared AND required in every branch. */
function eventFieldDeclared(payloadSchema: JsonValue | null, field: string): boolean {
  if (payloadSchema === null || !isRecord(payloadSchema)) return false;
  if (payloadSchema.type === "object") {
    const properties = payloadSchema.properties;
    const required = payloadSchema.required;
    if (!isRecord(properties) || !Array.isArray(required)) return false;
    return Object.prototype.hasOwnProperty.call(properties, field) && required.includes(field);
  }
  if (Array.isArray(payloadSchema.oneOf)) return payloadSchema.oneOf.every((branch) => eventFieldDeclared(branch as JsonValue, field));
  return false;
}

// ---------------------------------------------------------------------------
// Remote resource scan
// ---------------------------------------------------------------------------

function scanRemoteResources(value: JsonValue, path: string, declaredAssets: Set<string>, refusals: Refusal[]): void {
  if (typeof value === "string") {
    if (declaredAssets.has(path)) return;
    if (REMOTE_URL.test(value)) {
      refusals.push(refusal("COMPONENT_REMOTE_RESOURCE_FORBIDDEN", path, "remote resource references are not admissible"));
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) scanRemoteResources(item, `${path}/${index}`, declaredAssets, refusals);
    return;
  }
  if (isRecord(value)) {
    for (const key of Object.keys(value)) scanRemoteResources(value[key] as JsonValue, `${path}/${escapePointer(key)}`, declaredAssets, refusals);
  }
}

// ---------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------

/**
 * A host profile MAY be stricter than spec §3 and never looser: every value is
 * clamped down to the protocol maximum, so an embedder cannot raise a budget by
 * passing its own table.
 */
export function effectiveLimits(host: Partial<HostLimits> = {}): HostLimits {
  const merged = { ...HOST_LIMITS, ...host };
  return {
    componentDepth: Math.min(merged.componentDepth, PROTOCOL_LIMITS.componentDepth),
    componentInstances: Math.min(merged.componentInstances, PROTOCOL_LIMITS.componentInstances),
    propsDepth: Math.min(merged.propsDepth, PROTOCOL_LIMITS.dataDepth),
    propsVolumeBytes: merged.propsVolumeBytes,
    slotText: Math.min(merged.slotText, PROTOCOL_LIMITS.stringScalars),
    slotChildren: Math.min(merged.slotChildren, PROTOCOL_LIMITS.childrenPerSlot),
    dataItems: Math.min(merged.dataItems, PROTOCOL_LIMITS.itemsPerDataArray),
    stringScalars: Math.min(merged.stringScalars, PROTOCOL_LIMITS.stringScalars),
  };
}

export function validateDossier(input: unknown, options: ValidateOptions): ValidationResult {
  const refusals: Refusal[] = [];
  const limits = effectiveLimits(options.limits);
  const snapshot = options.snapshot;

  if (!isRecord(input)) {
    return emptyResult([refusal("SECTION_KIND_INVALID", "", "a dossier must be an object")]);
  }
  const dossier = input as unknown as ContractDossier;
  const nodes = countNodes(dossier as unknown as JsonValue);
  if (nodes > PROTOCOL_LIMITS.nodes) refusals.push(refusal("LIMIT_NODES", "", `${nodes} nodes exceed ${PROTOCOL_LIMITS.nodes}`));
  if (depthOf(dossier as unknown as JsonValue) > PROTOCOL_LIMITS.jsonDepth) {
    refusals.push(refusal("LIMIT_DATA_DEPTH", "", "raw JSON nesting exceeds the protocol depth"));
  }

  // 1. Global anchor index first: a collision refuses before resolution.
  const { anchors, collisions } = buildAnchorIndex(dossier);
  refusals.push(...collisions);

  // 2. Snapshot triple: exact equality across all three fields.
  admitSnapshotRef(dossier, snapshot, refusals);

  const sections = dossier.sections;
  if (!Array.isArray(sections)) {
    refusals.push(refusal("SECTION_KIND_INVALID", "/sections", "sections must be an array"));
    return emptyResult(refusals, anchors);
  }

  const preserved: { id: string; kind: string; path: string }[] = [];
  const stats = { instances: 0, nodes, depth: 0 };

  const walk = (
    node: unknown,
    path: string,
    depthValue: number,
    parentContract: Contract | null,
    slotDeclaration: SlotDeclaration | null,
  ): RenderedInstance | null => {
    if (!isRecord(node)) {
      refusals.push(refusal("SECTION_KIND_INVALID", path, "a slot child must be an object"));
      return null;
    }
    if (typeof node === "string") {
      refusals.push(refusal("SECTION_KIND_INVALID", path, "a slot child is a component or a string, not a bare string here"));
      return null;
    }
    if (node.kind !== "component") {
      refusals.push(refusal("SECTION_KIND_INVALID", `${path}/kind`, "only component instances and strings are admissible here"));
      return null;
    }
    for (const key of Object.keys(node)) {
      if (!COMPONENT_SECTION_KEYS.has(key)) {
        refusals.push(refusal("SECTION_UNKNOWN_FIELD", `${path}/${escapePointer(key)}`, `"${key}" is not a field of a component instance`));
      }
    }
    if (depthValue > limits.componentDepth) {
      refusals.push(refusal("LIMIT_SECTION_DEPTH", path, `component nesting depth ${depthValue} exceeds ${limits.componentDepth}`));
      return null;
    }
    stats.depth = Math.max(stats.depth, depthValue);
    stats.instances += 1;
    if (stats.instances > limits.componentInstances) {
      refusals.push(refusal("LIMIT_COMPONENT_INSTANCES", path, `more than ${limits.componentInstances} component instances`));
      return null;
    }

    const section = node as unknown as ComponentSection;
    if (typeof section.id !== "string" || !NAME_PATTERN.test(section.id)) {
      refusals.push(refusal("SECTION_ID_INVALID", path, "anchor id must match the Name grammar"));
    }

    const reference = section.component;
    if (typeof reference !== "string") {
      refusals.push(refusal("COMPONENT_UNKNOWN", `${path}/component`, "component reference is mandatory"));
      return null;
    }
    const resolvedId = componentIdOfRef(reference);
    if (resolvedId === null) {
      refusals.push(refusal("COMPONENT_RESOURCE_ID_INVALID", `${path}/component`, "neither a component id nor a derived ui:// resource id"));
      return null;
    }
    const contract = snapshot.contracts.get(resolvedId);
    if (contract === undefined) {
      refusals.push(refusal("COMPONENT_UNKNOWN", `${path}/component`, `component "${resolvedId}" is absent from the approved snapshot`));
      return null;
    }
    if (parentContract !== null && slotDeclaration !== null && !slotDeclaration.children.includes(contract.id)) {
      refusals.push(refusal("COMPONENT_SLOT_CHILD_UNKNOWN", `${path}/component`, `slot "${slotDeclaration.name}" does not declare ${contract.id}`));
    }
    if (typeof section.contractDigest !== "string" || !DIGEST_PATTERN.test(section.contractDigest)) {
      refusals.push(refusal("COMPONENT_CONTRACT_MISMATCH", `${path}/contractDigest`, "a sha256 digest is mandatory"));
      return null;
    }
    if (section.contractDigest !== contract.contractDigest) {
      refusals.push(refusal("COMPONENT_CONTRACT_MISMATCH", `${path}/contractDigest`, `snapshot declares ${contract.contractDigest}`));
      return null;
    }
    if (contract.status === "needs-work") {
      refusals.push(refusal("COMPONENT_INELIGIBLE", `${path}/component`, contract.reason));
      return null;
    }

    // ---- props envelope and declarative values ----
    const props = section.props;
    if (!isRecord(props)) {
      refusals.push(refusal("COMPONENT_PROPS_INVALID", `${path}/props`, "props must carry values"));
      return null;
    }
    for (const key of Object.keys(props)) {
      if (!PROPS_ENVELOPE_KEYS.has(key)) {
        refusals.push(refusal("COMPONENT_PROPS_INVALID", `${path}/props/${escapePointer(key)}`, `props has no "${key}" member`));
      }
    }
    const values = props.values;
    if (!isRecord(values)) {
      refusals.push(refusal("COMPONENT_PROP_INVALID", `${path}/props/values`, "values must be an object"));
      return null;
    }
    for (const key of Object.keys(values)) {
      if (CODE_PROP_NAMES.has(key) || /^on[A-Z]/.test(key)) {
        refusals.push(
          refusal(
            "COMPONENT_CODE_PROP_FORBIDDEN",
            `${path}/props/values/${escapePointer(key)}`,
            `"${key}" is executable or raw markup: declare an action descriptor instead (P1-6/OD1)`,
          ),
        );
      }
      const declared = isObjectSchema(contract.propsSchema) ? contract.propsSchema.properties : null;
      if (declared !== null && !Object.prototype.hasOwnProperty.call(declared, key)) {
        refusals.push(refusal("COMPONENT_PROP_UNKNOWN", `${path}/props/values/${escapePointer(key)}`, `"${key}" is not declared by ${contract.id}`));
      }
    }
    for (const issue of validateValue(contract.propsSchema, values, `${path}/props/values`)) {
      if (issue.detail.includes("is not declared by the closed schema")) continue;
      refusals.push(refusal("COMPONENT_PROP_INVALID", issue.path, issue.detail));
    }
    const propsDepth = depthOf(values);
    if (propsDepth > limits.propsDepth) {
      refusals.push(refusal("LIMIT_DATA_DEPTH", `${path}/props/values`, `props depth ${propsDepth} exceeds ${limits.propsDepth}`));
    }
    const propsBytes = new TextEncoder().encode(canonicalize(values)).length;
    if (propsBytes > limits.propsVolumeBytes) {
      refusals.push(refusal("LIMIT_PROPS_VOLUME", `${path}/props/values`, `${propsBytes} bytes exceed ${limits.propsVolumeBytes}`));
    }
    const longestArray = maxArrayLength(values);
    if (longestArray > limits.dataItems) {
      refusals.push(refusal("LIMIT_DATA_ITEMS", `${path}/props/values`, `an array holds ${longestArray} items, limit ${limits.dataItems}`));
    }
    const declaredAssets = new Set((contract.assetProps ?? []).map((asset) => asset.path));
    for (const key of Object.keys(values)) {
      scanRemoteResources(values[key] as JsonValue, `${path}/props/values/${escapePointer(key)}`, declaredAssets, refusals);
    }
    for (const asset of contract.assetProps ?? []) {
      const resolved = resolvePointer(section as unknown as JsonValue, asset.path);
      if (!resolved.found) continue;
      if (!isRecord(resolved.value) || typeof resolved.value.assetId !== "string") {
        refusals.push(refusal("COMPONENT_ASSET_INVALID", `${path}${asset.path.slice("/props".length)}`, "an asset property must be a closed {assetId} object"));
        continue;
      }
      if (options.assets !== undefined && !options.assets.has(resolved.value.assetId)) {
        refusals.push(refusal("COMPONENT_ASSET_INVALID", `${path}${asset.path.slice("/props".length)}`, `asset "${resolved.value.assetId}" is absent from the local inventory`));
      }
    }

    // ---- state: exactly the declared signals ----
    const signalSchemas = new Map<string, SignalDeclaration>((contract.signals ?? []).map((signal) => [signal.name, signal]));
    const state = props.state;
    if (signalSchemas.size > 0) {
      if (!isRecord(state)) {
        for (const name of signalSchemas.keys()) {
          refusals.push(refusal("STATE_MISSING", `${path}/props/state`, `signal "${name}" needs an explicit initial value`));
        }
      } else {
        for (const key of Object.keys(state)) {
          if (!signalSchemas.has(key)) refusals.push(refusal("STATE_UNKNOWN", `${path}/props/state/${escapePointer(key)}`, `"${key}" is not a declared signal`));
        }
        for (const [name, signal] of signalSchemas) {
          if (!Object.prototype.hasOwnProperty.call(state, name)) {
            refusals.push(refusal("STATE_MISSING", `${path}/props/state/${escapePointer(name)}`, "every declared signal needs an initial value"));
            continue;
          }
          for (const issue of validateValue(signal.schema, state[name] as JsonValue, `${path}/props/state/${escapePointer(name)}`)) {
            refusals.push(refusal("STATE_INVALID", issue.path, issue.detail));
          }
        }
      }
    } else if (state !== undefined) {
      refusals.push(refusal("STATE_UNKNOWN", `${path}/props/state`, `${contract.id} declares no signal`));
    }

    // ---- actions: closed grammar, declared event, explicit permission ----
    const on = props.on;
    if (on !== undefined) {
      if (!isRecord(on)) {
        refusals.push(refusal("ACTION_FORBIDDEN", `${path}/props/on`, "on must be an object"));
      } else {
        const declaredEvents = new Set((contract.events ?? []).map((event) => event.name));
        for (const eventName of Object.keys(on)) {
          const eventPath = `${path}/props/on/${escapePointer(eventName)}`;
          if (!declaredEvents.has(eventName)) {
            refusals.push(refusal("EVENT_UNKNOWN", eventPath, `"${eventName}" is not a declared event`));
            continue;
          }
          const action = admitAction(on[eventName], signalSchemas, eventPath, refusals);
          if (action === null) continue;
          if (!actionPermitted(contract, eventName, action)) {
            refusals.push(refusal("ACTION_NOT_PERMITTED", eventPath, `event "${eventName}" does not permit action "${action.action}"`));
            continue;
          }
          if (action.action === "set" || action.action === "sort" || action.action === "filter") {
            const destination = signalSchemas.get(action.state) as SignalDeclaration;
            const payload = payloadSchemaOf(contract, eventName);
            if (action.value.from === "event" && "field" in action.value && typeof action.value.field === "string") {
              if (!eventFieldDeclared(payload, action.value.field)) {
                refusals.push(
                  refusal("ACTION_VALUE_SOURCE_INVALID", `${eventPath}/value/field`, `field "${action.value.field}" is not declared and required by every payload branch`),
                );
              }
            } else if (action.value.from === "state") {
              const source = signalSchemas.get(action.value.name);
              if (source === undefined) {
                refusals.push(refusal("ACTION_STATE_UNKNOWN", `${eventPath}/value/name`, "state source is not declared in this instance"));
              } else if (!sameSchema(source.schema as unknown as JsonValue, destination.schema as unknown as JsonValue)) {
                refusals.push(refusal("ACTION_VALUE_SOURCE_INVALID", `${eventPath}/value`, "state source and destination schemas differ"));
              }
            } else if (action.value.from === "event") {
              if (!sameSchema(payload as JsonValue, destination.schema as unknown as JsonValue)) {
                refusals.push(refusal("ACTION_VALUE_SOURCE_INVALID", `${eventPath}/value`, "event payload and destination signal schemas differ"));
              }
            }
          } else if (action.action === "navigateAnchor") {
            if (!anchors.some((anchor) => anchor.id === action.anchor)) {
              refusals.push(refusal("ACTION_TARGET_UNKNOWN", `${eventPath}/anchor`, `anchor "${action.anchor}" does not exist`));
            }
          }
        }
      }
    }

    // ---- accessibility ----
    const interactive = (contract.signals ?? []).length > 0 || (contract.events ?? []).length > 0;
    if (interactive && section.accessibleName === undefined && section.caption === undefined) {
      refusals.push(refusal("SECTION_ACCESSIBLE_NAME_INVALID", path, `${contract.id} is interactive: accessibleName or caption is required`));
    }
    for (const key of ["accessibleName", "alt", "caption"] as const) {
      const value = section[key];
      if (value === undefined) continue;
      const code = key === "accessibleName" ? "SECTION_ACCESSIBLE_NAME_INVALID" : "SECTION_CAPTION_INVALID";
      if (typeof value !== "string") refusals.push(refusal(code, `${path}/${key}`, "must be a string"));
      else if ([...value].length > PROTOCOL_LIMITS.stringScalars) refusals.push(refusal(code, `${path}/${key}`, "string exceeds the protocol limit"));
    }

    // ---- relational checks against the initial instance ----
    evaluateChecks(section, contract, path, refusals);

    // ---- slots: declared names, cardinality, declared children ----
    const declaredSlots = new Map<string, SlotDeclaration>((contract.slots ?? []).map((slot) => [slot.name, slot]));
    const slots = section.slots;
    const children = new Map<string, SlotChildInstance[]>();
    if (slots !== undefined && !isRecord(slots)) {
      refusals.push(refusal("COMPONENT_SLOT_UNKNOWN", `${path}/slots`, "slots must be an object"));
    } else {
      const slotRecord = isRecord(slots) ? slots : {};
      for (const name of Object.keys(slotRecord)) {
        if (!declaredSlots.has(name)) {
          refusals.push(refusal("COMPONENT_SLOT_UNKNOWN", `${path}/slots/${escapePointer(name)}`, `"${name}" is not a declared slot of ${contract.id}`));
        }
      }
      for (const [name, declaration] of declaredSlots) {
        const slotPath = `${path}/slots/${escapePointer(name)}`;
        const items = slotRecord[name];
        if (items !== undefined && !Array.isArray(items)) {
          refusals.push(refusal("COMPONENT_SLOT_UNKNOWN", slotPath, "a slot is an array of slot children"));
          children.set(name, []);
          continue;
        }
        const list = Array.isArray(items) ? items : [];
        if (list.length < declaration.min || list.length > declaration.max) {
          refusals.push(refusal("COMPONENT_SLOT_CARDINALITY", slotPath, `${list.length} children for ${declaration.min}..${declaration.max}`));
        }
        if (list.length > limits.slotChildren) {
          refusals.push(refusal("LIMIT_CHILDREN_PER_SLOT", slotPath, `${list.length} children exceed ${limits.slotChildren}`));
        }
        const rendered: SlotChildInstance[] = [];
        for (const [index, child] of list.entries()) {
          const childPath = `${slotPath}/${index}`;
          // `SlotChild ::= Component | String` (spec §5): the string form IS the
          // text child. `{kind:"text", …}` is not part of the wire grammar.
          if (typeof child === "string") {
            if (!declaration.text) {
              refusals.push(refusal("COMPONENT_SLOT_TEXT_FORBIDDEN", childPath, "this slot does not admit text"));
            }
            const scalars = scalarsOf(child);
            if (scalars > limits.slotText) {
              refusals.push(refusal("LIMIT_SLOT_TEXT", childPath, `${scalars} scalars exceed ${limits.slotText}`));
            }
            rendered.push({ kind: "text", text: child });
            continue;
          }
          const instance = walk(child, childPath, depthValue + 1, contract, declaration);
          if (instance !== null) rendered.push(instance);
        }
        children.set(name, rendered);
      }
    }

    return { section, contract, path, depth: depthValue, children };
  };

  const roots: RenderedInstance[] = [];
  for (const [index, section] of (sections as unknown[]).entries()) {
    const path = `/sections/${index}`;
    if (!isRecord(section)) {
      refusals.push(refusal("SECTION_KIND_INVALID", path, "a section must be an object"));
      continue;
    }
    if (section.kind !== "component") {
      const id = typeof section.id === "string" ? section.id : "";
      if (id !== "" && !NAME_PATTERN.test(id)) refusals.push(refusal("SECTION_ID_INVALID", path, "anchor id must match the Name grammar"));
      preserved.push({ id, kind: typeof section.kind === "string" ? section.kind : "", path });
      continue;
    }
    const instance = walk(section, path, 1, null, null);
    if (instance !== null) roots.push(instance);
  }

  const plan = flatten(roots);
  let instantiatedChecks = 0;
  for (const instance of plan) instantiatedChecks += (instance.contract.checks ?? []).length;
  if (instantiatedChecks > PROTOCOL_LIMITS.totalInstantiatedChecks) {
    refusals.push(refusal("LIMIT_INSTANTIATED_CHECKS", "", `${instantiatedChecks} instantiated checks exceed ${PROTOCOL_LIMITS.totalInstantiatedChecks}`));
  }
  const identity = options.previous === undefined ? null : diffIdentities(options.previous, dossier);
  for (const change of identity?.retyped ?? []) {
    refusals.push(refusal("ANCHOR_ID_MOVED_KIND", "", `anchor "${change.id}" moved from ${change.from} to ${change.to}`));
  }

  const manifest = projectManifest(roots, snapshot, refusals);
  if (manifest !== null) {
    const size = utf8ByteLength(serializeManifest(manifest));
    if (size > PROTOCOL_LIMITS.manifestBytes) {
      refusals.push(refusal("MANIFEST_SIZE_EXCEEDED", "", `${size} bytes exceed ${PROTOCOL_LIMITS.manifestBytes}`));
    }
  }

  const diagnostics = sortedUnique(refusals);
  const valid = diagnostics.length === 0;
  return {
    valid,
    refusals: diagnostics,
    manifest: valid ? manifest : null,
    anchors,
    plan: valid ? plan : [],
    preserved,
    identity,
    stats,
  };
}

function flatten(roots: RenderedInstance[]): RenderedInstance[] {
  const out: RenderedInstance[] = [];
  const visit = (entry: RenderedInstance) => {
    out.push(entry);
    for (const list of entry.children.values()) for (const child of list) if (!isTextInstance(child)) visit(child);
  };
  for (const root of roots) visit(root);
  return out;
}

function maxArrayLength(value: JsonValue): number {
  if (Array.isArray(value)) return Math.max(value.length, ...value.map((item) => maxArrayLength(item)), 0);
  if (isRecord(value)) return Math.max(0, ...Object.values(value).map((item) => maxArrayLength(item as JsonValue)));
  return 0;
}

function admitSnapshotRef(dossier: ContractDossier, snapshot: SnapshotHandle, refusals: Refusal[]): void {
  const ref = dossier.contractSnapshot as unknown;
  if (!isRecord(ref)) {
    refusals.push(refusal("SNAPSHOT_REF_MISMATCH", "/contractSnapshot", "the dossier must pin {id, version, digest}"));
    return;
  }
  if (Object.keys(ref).sort().join(",") !== "digest,id,version") {
    refusals.push(refusal("SNAPSHOT_REF_MISMATCH", "/contractSnapshot", "only id, version and digest are admitted: no embedded contracts"));
    return;
  }
  if (ref.id !== snapshot.ref.id || ref.version !== snapshot.ref.version) {
    refusals.push(
      refusal("SNAPSHOT_UNKNOWN", "/contractSnapshot", `dossier pins ${String(ref.id)}@${String(ref.version)}, approved snapshot is ${snapshot.ref.id}@${snapshot.ref.version}`),
    );
  }
  if (ref.digest !== snapshot.ref.digest) {
    refusals.push(refusal("SNAPSHOT_REF_MISMATCH", "/contractSnapshot/digest", "digest is not the approved snapshot digest"));
  }
}

function projectManifest(roots: RenderedInstance[], snapshot: SnapshotHandle, refusals: Refusal[]): ComponentManifest | null {
  const pairs = new Map<string, string>();
  const visit = (entry: RenderedInstance) => {
    const previous = pairs.get(entry.contract.id);
    if (previous === undefined) pairs.set(entry.contract.id, entry.contract.contractDigest);
    else if (previous !== entry.contract.contractDigest) {
      refusals.push(refusal("MANIFEST_DIGEST_MISMATCH", entry.path, `two digests for ${entry.contract.id}`));
    }
    for (const list of entry.children.values()) for (const child of list) if (!isTextInstance(child)) visit(child);
  };
  for (const root of roots) visit(root);
  return {
    contractSnapshot: snapshot.ref,
    components: [...pairs.entries()]
      .map(([id, contractDigest]) => ({ id, contractDigest }))
      .sort((left, right) => (left.id < right.id ? -1 : 1)),
  };
}

function emptyResult(refusals: Refusal[], anchors: AnchorEntry[] = []): ValidationResult {
  return {
    valid: false,
    refusals: sortedUnique(refusals),
    manifest: null,
    anchors,
    plan: [],
    preserved: [],
    identity: null,
    stats: { instances: 0, nodes: 0, depth: 0 },
  };
}

/**
 * The bytes the exporter writes for a record, and nothing else (spec §8).
 *
 * WHY PRETTY-PRINTED AND NOT CANONICAL
 * The artifact embeds the manifest as pretty-printed JSON inside
 * `<script type="application/json" id="focus-manifest">`. Measured on the
 * canonical form, the 1,048,576-byte budget would describe a document nobody
 * emits; the exporter and the gate now share this one serializer, so the limit
 * applies to the bytes that actually ship.
 */
export function serializeManifest(manifest: ComponentManifest): string {
  return JSON.stringify(manifest, null, 2);
}

const MANIFEST_RECORD_KEYS = ["components", "contractSnapshot"];
const SNAPSHOT_REF_KEYS = ["digest", "id", "version"];
const MANIFEST_COMPONENT_KEYS = ["contractDigest", "id"];

function closedKeys(value: { [key: string]: JsonValue }, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  return actual.length === keys.length && actual.every((key, index) => key === keys[index]);
}

/**
 * Manifest verification against a supplied projection (spec §8).
 *
 * The window between the exporter and the gate is exactly where a duplicate or
 * an extra field disappears: a `Map` keyed by id silently keeps the last one,
 * so a manifest carrying two digests for one component would verify. Every
 * record is compared closed and positionally, per the spec's "Any addition,
 * omission, duplicate pair, incorrect digest, incorrect ordering or unknown
 * field MUST cause refusal".
 */
export function verifyManifest(manifest: unknown, expected: ComponentManifest, refusals: Refusal[]): void {
  if (!isRecord(manifest)) {
    refusals.push(refusal("MANIFEST_RECORD_INVALID", "/manifest", "the manifest must be an object"));
    return;
  }
  if (!closedKeys(manifest, MANIFEST_RECORD_KEYS)) {
    refusals.push(refusal("MANIFEST_RECORD_INVALID", "/manifest", "the manifest carries unknown or missing fields"));
    return;
  }
  const ref = manifest.contractSnapshot;
  if (!isRecord(ref) || !closedKeys(ref, SNAPSHOT_REF_KEYS)) {
    refusals.push(refusal("MANIFEST_RECORD_INVALID", "/manifest/contractSnapshot", "the snapshot reference is not a closed {id, version, digest}"));
  } else if (ref.id !== expected.contractSnapshot.id || ref.version !== expected.contractSnapshot.version) {
    refusals.push(refusal("SNAPSHOT_UNKNOWN", "/manifest/contractSnapshot", "referenced snapshot triple differs"));
  } else if (ref.digest !== expected.contractSnapshot.digest) {
    refusals.push(refusal("SNAPSHOT_REF_MISMATCH", "/manifest/contractSnapshot", "referenced snapshot digest differs"));
  }

  const components = manifest.components;
  if (!Array.isArray(components)) {
    refusals.push(refusal("MANIFEST_RECORD_INVALID", "/manifest/components", "components must be an array"));
    return;
  }
  const seen = new Set<string>();
  const pairs: { id: string; contractDigest: string }[] = [];
  for (const [index, entry] of components.entries()) {
    const at = `/manifest/components/${index}`;
    if (!isRecord(entry) || !closedKeys(entry, MANIFEST_COMPONENT_KEYS)) {
      refusals.push(refusal("MANIFEST_RECORD_INVALID", at, "a component record is a closed {id, contractDigest}"));
      continue;
    }
    const id = entry.id;
    const contractDigest = entry.contractDigest;
    if (typeof id !== "string" || !NAME_PATTERN.test(id)) {
      refusals.push(refusal("MANIFEST_RECORD_INVALID", `${at}/id`, "invalid component id"));
      continue;
    }
    if (typeof contractDigest !== "string" || !DIGEST_PATTERN.test(contractDigest)) {
      refusals.push(refusal("MANIFEST_RECORD_INVALID", `${at}/contractDigest`, "invalid digest"));
      continue;
    }
    if (seen.has(id)) {
      refusals.push(refusal("MANIFEST_RECORD_INVALID", at, `duplicate pair for ${id}`));
      continue;
    }
    seen.add(id);
    pairs.push({ id, contractDigest });
  }
  const order = pairs.map((entry) => entry.id);
  if (order.join("\u0000") !== [...order].sort().join("\u0000")) {
    refusals.push(refusal("SNAPSHOT_ARRAY_ORDER", "/manifest/components", "manifest components must be sorted by id"));
  }
  const wanted = new Map(expected.components.map((entry) => [entry.id, entry.contractDigest]));
  for (const pair of pairs) {
    const digest = wanted.get(pair.id);
    if (digest === undefined) {
      refusals.push(refusal("MANIFEST_COMPONENT_EXTRA", `/manifest/components/${pair.id}`, "unused contract is declared"));
    } else if (digest !== pair.contractDigest) {
      refusals.push(refusal("MANIFEST_DIGEST_MISMATCH", `/manifest/components/${pair.id}`, "digest differs"));
    }
  }
  for (const id of wanted.keys()) {
    if (!seen.has(id)) refusals.push(refusal("MANIFEST_COMPONENT_MISSING", `/manifest/components/${id}`, "recursively used contract is missing"));
  }
  const size = utf8ByteLength(serializeManifest(manifest as unknown as ComponentManifest));
  if (size > PROTOCOL_LIMITS.manifestBytes) {
    refusals.push(refusal("MANIFEST_SIZE_EXCEEDED", "/manifest", `${size} bytes exceed ${PROTOCOL_LIMITS.manifestBytes}`));
  }
}
