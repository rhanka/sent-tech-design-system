/**
 * The wire model of "DS–Focus component contracts v1.0" as Focus v2.1 needs it
 * on the DS side, plus the two bound tables the gate applies.
 *
 * WHY A LOCAL COPY OF THE PROTOCOL TYPES
 * The protocol team owns the normative schema. This package is the DS half of
 * lot F1: it must be able to generate, approve and validate a snapshot without
 * a protocol release in flight. The copy is therefore marked EXPERIMENTAL and
 * is pinned to the frozen spec revision it implements; nothing here may be
 * published as the protocol.
 */

import type { JsonValue } from "./canonical.js";

export type { JsonValue };

export const CONTRACT_SNAPSHOT_FORMAT = "ds-contract-snapshot/v1" as const;
export const COMPONENT_KIND = "component" as const;
/** Format of the Node-conditioned SSR implementation record (review P1-D r10, r12). */
export const SSR_NODE_ENTRIES_FORMAT = "focus-ssr-node-entries/v1" as const;
export const RESOURCE_ID_PREFIX = "ui://sentropic/components/" as const;

/** `Name ::= Letter (Letter | Digit | "_" | "-"){0,127}` (spec §1). */
export const NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,127}$/;
/** `Digest ::= "sha256:" LowerHex{64}`. */
export const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;
/** `FamilyPart ::= [a-z] ([a-z] | Digit | "-"){0,62}` and dotted join. */
export const SNAPSHOT_ID_PATTERN = /^[a-z][a-z0-9-]{0,62}(\.[a-z][a-z0-9-]{0,62})*$/;
/**
 * Exact SemVer 2.0.0, no ranges (spec §1 `Version`, §2.5).
 *
 * Build metadata (`+build`) is part of the SemVer 2.0.0 grammar, so it is
 * accepted here even though it is not part of precedence: §1 constrains the
 * syntax of a version, not its ordering.
 */
export const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

// ---------------------------------------------------------------------------
// Closed schema meta-schema (spec §4)
// ---------------------------------------------------------------------------

export type Scalar = string | number | boolean | null;

export interface ObjectSchema {
  type: "object";
  additionalProperties: false;
  properties: { [key: string]: Schema };
  required: string[];
}

export interface ArraySchema {
  type: "array";
  items: Schema;
  minItems?: number;
  maxItems: number;
}

export interface StringSchema {
  type: "string";
  minLength?: number;
  maxLength: number;
}

export interface NumericSchema {
  type: "number" | "integer";
  minimum: number;
  maximum: number;
}

export interface BooleanSchema {
  type: "boolean";
}

export interface NullSchema {
  type: "null";
}

export interface EnumSchema {
  enum: Scalar[];
}

export interface ConstSchema {
  const: Scalar;
}

export interface UnionSchema {
  oneOf: NonUnionSchema[];
}

export type NonUnionSchema =
  | ObjectSchema
  | ArraySchema
  | StringSchema
  | NumericSchema
  | BooleanSchema
  | NullSchema
  | EnumSchema
  | ConstSchema;

export type Schema = NonUnionSchema | UnionSchema;

// ---------------------------------------------------------------------------
// Declarations carried by a contract
// ---------------------------------------------------------------------------

export interface SlotDeclaration {
  name: string;
  min: number;
  max: number;
  children: string[];
  text: boolean;
}

export type BindName = "filter" | "sort" | "activeTab" | "expanded" | "selection" | "value";

export interface SignalDeclaration {
  name: string;
  bind: BindName;
  schema: Schema;
}

export interface SetPermission {
  action: "set";
  state: string;
}

export interface TogglePermission {
  action: "toggle";
  state: string;
}

export interface SortPermission {
  action: "sort";
  state: string;
}

export interface FilterPermission {
  action: "filter";
  state: string;
}

export interface NavigatePermission {
  action: "navigateAnchor";
}

export interface ExportPermission {
  action: "exportComments";
  format: "json" | "yaml";
}

export type Permission =
  | SetPermission
  | TogglePermission
  | SortPermission
  | FilterPermission
  | NavigatePermission
  | ExportPermission;

export interface EventDeclaration {
  name: string;
  payloadSchema: Schema;
  actions: Permission[];
}

export type CheckKind = "unique" | "rowWidth" | "member" | "sameLength" | "index";

export interface UniqueCheck {
  kind: "unique";
  path: string;
}

export interface RowWidthCheck {
  kind: "rowWidth";
  rows: string;
  columns: string;
}

export interface MemberCheck {
  kind: "member";
  value: string;
  array: string;
}

export interface SameLengthCheck {
  kind: "sameLength";
  left: string;
  right: string;
}

export interface IndexCheck {
  kind: "index";
  value: string;
  array: string;
}

export type Check = UniqueCheck | RowWidthCheck | MemberCheck | SameLengthCheck | IndexCheck;

export interface AssetProperty {
  /** RFC 6901 pointer from `/props/values/...`. */
  path: string;
  mediaTypes: string[];
}

export type ContractStatus = "admissible" | "admissible-with-actions" | "needs-work";

export interface Contract {
  id: string;
  contractDigest: string;
  adapterDigest: string;
  status: ContractStatus;
  reason: string;
  /**
   * Spec §4: `propsSchema` MUST accept object values only. A discriminated
   * union of object branches is admissible (`acceptsOnlyObjects`); the five F1
   * contracts publish a closed object, which is the ordinary case.
   */
  propsSchema: Schema;
  slots?: SlotDeclaration[];
  signals?: SignalDeclaration[];
  events?: EventDeclaration[];
  checks?: Check[];
  assetProps?: AssetProperty[];
}

/**
 * One approved entry of the Node-conditioned SSR dependency closure.
 *
 * WHY A RECORD HOLDS THESE BYTES (review P1-D r10, r12)
 * `adapterDigest` and `runtimeDigest` walk the BROWSER conditions, which resolve
 * `preact/hooks` to `hooks.module.js` and `@preact/signals` to
 * `signals.module.js`. The server build runs under Node's conditions and loads
 * `hooks.mjs` and `signals.mjs` instead: files no closure of the snapshot names.
 * Their digests were computed at load time and compared against nothing, so
 * editing one under the same package version still executed. Recording the
 * entries gives the renderer a second approved set to compare against — absence
 * from both is a refusal, never an assumption.
 *
 * WHY THE SET IS ALSO IN `runtimeDigest` (r13)
 * A record bound to a snapshot by the declared `snapshotDigest` alone is one of
 * as many records as an actor cares to seal for that digest: the snapshot never
 * named back the set it was approved with. These entries are part of the runtime
 * the snapshot describes, so `runtimeDigest` commits to the sorted set and only
 * the canonical one reproduces it.
 */
export interface SsrNodeEntry {
  /** Closure-style recorded path, e.g. `node_modules/preact/hooks/dist/hooks.mjs`. */
  readonly path: string;
  readonly digest: string;
}

/**
 * The approved Node-conditioned entries of the SSR dependency closure.
 *
 * WHY IT IS NOT A FIELD OF `ContractSnapshot` (r12)
 * `ds-contract-snapshot/v1` is frozen exactly as h2a reads it: five keys plus
 * `snapshotDigest`. Recording these entries under the same format made every F1
 * snapshot `INVALID_SNAPSHOT` for h2a, so the set lives in its own record
 * (`generated/ssr-node-entries.v1.json`, `focus-ssr-node-entries/v1`) — and,
 * since r13, inside the `runtimeDigest` the frozen body already carries.
 */
export interface SsrNodeEntries {
  readonly format: typeof SSR_NODE_ENTRIES_FORMAT;
  /**
   * The `snapshotDigest` of the ONE snapshot this record belongs to. The pair is
   * the unit of approval: a record that declares another digest is refused, and
   * a record whose `files` do not reproduce that snapshot's `runtimeDigest` is
   * refused too — one snapshot admits exactly one of these records.
   */
  readonly snapshotDigest: string;
  readonly files: SsrNodeEntry[];
  /** SHA-256 over the record minus this field: an unresealed edit is refused. */
  readonly recordDigest: string;
}

export interface ContractSnapshot {
  format: typeof CONTRACT_SNAPSHOT_FORMAT;
  id: string;
  version: string;
  snapshotDigest: string;
  runtimeDigest: string;
  contracts: Contract[];
}

export interface SnapshotRef {
  id: string;
  version: string;
  digest: string;
}

// ---------------------------------------------------------------------------
// Component instances (spec §5) and declarative behaviour (spec §6)
// ---------------------------------------------------------------------------

export interface ValueFromEvent {
  from: "event";
  field?: string;
}

export interface ValueFromState {
  from: "state";
  name: string;
}

export interface ValueFromLiteral {
  from: "literal";
  value: JsonValue;
}

export type ValueSource = ValueFromEvent | ValueFromState | ValueFromLiteral;

export interface SetAction {
  action: "set";
  state: string;
  value: ValueSource;
}

export interface SortAction {
  action: "sort";
  state: string;
  value: ValueSource;
}

export interface FilterAction {
  action: "filter";
  state: string;
  value: ValueSource;
}

export interface ToggleAction {
  action: "toggle";
  state: string;
}

export interface NavigateAction {
  action: "navigateAnchor";
  anchor: string;
}

export interface ExportAction {
  action: "exportComments";
  format: "json" | "yaml";
}

export type Action = SetAction | SortAction | FilterAction | ToggleAction | NavigateAction | ExportAction;

export interface ComponentProps {
  values: { [key: string]: JsonValue };
  state?: { [key: string]: JsonValue };
  on?: { [key: string]: Action };
}

/**
 * `SlotChild ::= Component | String` (spec §5). The string form IS the text
 * child: `{kind:"text", …}` is not part of the wire grammar and is refused.
 */
export type SlotChild = ComponentSection | string;

export interface ComponentSection {
  kind: typeof COMPONENT_KIND;
  id: string;
  component: string;
  contractDigest: string;
  props: ComponentProps;
  slots?: { [key: string]: SlotChild[] };
  caption?: string;
  alt?: string;
  accessibleName?: string;
}

/** A section of the dossier. F1 validates `component` sections. */
export interface DossierSection {
  kind: string;
  id: string;
  [key: string]: unknown;
}

export interface ContractDossier {
  contractSnapshot: SnapshotRef;
  sections: DossierSection[];
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Bounds
// ---------------------------------------------------------------------------

/**
 * Protocol maxima of spec §3. A contract or host MAY be stricter; nothing may
 * be looser. There is deliberately no standalone HTML size cap (owner OD2):
 * the exporter measures and reports, it never refuses for size.
 */
export const PROTOCOL_LIMITS = {
  snapshotBytes: 16_777_216,
  dossierBytes: 67_108_864,
  manifestBytes: 1_048_576,
  nodes: 1_000_000,
  jsonDepth: 128,
  contracts: 1_024,
  componentInstances: 4_096,
  componentDepth: 12,
  schemaDepth: 24,
  dataDepth: 32,
  propertiesPerObject: 256,
  oneOfBranches: 16,
  totalOneOfBranches: 16_384,
  checksPerContract: 64,
  totalChecks: 8_192,
  totalInstantiatedChecks: 65_536,
  childrenPerSlot: 64,
  itemsPerDataArray: 1_000,
  stringScalars: 16_384,
  numericTokenBytes: 256,
  standaloneHtmlBytes: null,
} as const;

/**
 * F1 host profile: the stricter engineering defaults of design §2.2, kept as a
 * separate, documented table because spec §3 explicitly allows stricter host
 * limits. The gate references these numbers by code, never inline.
 */
export interface HostLimits {
  componentDepth: number;
  componentInstances: number;
  propsDepth: number;
  propsVolumeBytes: number;
  slotText: number;
  slotChildren: number;
  dataItems: number;
  stringScalars: number;
}

export const HOST_LIMITS: HostLimits = {
  componentDepth: 8,
  componentInstances: 512,
  propsDepth: 8,
  propsVolumeBytes: 262_144,
  slotText: 4_096,
  slotChildren: 64,
  dataItems: 1_000,
  stringScalars: 16_384,
};

export type LimitTable = HostLimits;

/** Resource identifier derivation and exact resolution (spec §1). */
export function resourceIdOf(componentId: string): string {
  return `${RESOURCE_ID_PREFIX}${componentId}`;
}

export function componentIdOfRef(reference: string): string | null {
  if (NAME_PATTERN.test(reference)) return reference;
  if (!reference.startsWith(RESOURCE_ID_PREFIX)) return null;
  const tail = reference.slice(RESOURCE_ID_PREFIX.length);
  if (!NAME_PATTERN.test(tail)) return null;
  return tail;
}
