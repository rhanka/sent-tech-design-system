/**
 * The closed refusal vocabulary of the Focus component gate (F1).
 *
 * WHY A SINGLE TUPLE
 * The gate fails closed and its diagnostics are compared byte-for-byte by the
 * conformance tests and by the browser check. A frozen, sorted list makes an
 * accidental code rename a test failure instead of a silent contract change.
 * Codes cover four families: input decoding, snapshot admission, instance
 * validation, and artifact projection.
 */

export const REFUSAL_CODES = [
  // decoding and canonicalisation (spec §2.3)
  "JSON_DUPLICATE_KEY",
  "JSON_DEPTH_EXCEEDED",
  "JSON_INVALID",
  "JSON_INVALID_UTF8",
  "JSON_LONE_SURROGATE",
  "JSON_NODE_LIMIT",
  "JSON_NON_FINITE",
  "JSON_UNSAFE_INTEGER",
  // closed schema meta-schema (spec §4)
  "SCHEMA_INVALID",
  "SCHEMA_LIMIT_EXCEEDED",
  "SCHEMA_NOT_CLOSED",
  "SCHEMA_UNION_OVERLAP",
  // snapshot admission (spec §2, §2.4)
  "CONTRACT_ORDER",
  "SNAPSHOT_ARRAY_ORDER",
  "SNAPSHOT_DIGEST_MISMATCH",
  "SNAPSHOT_DUPLICATE",
  "SNAPSHOT_FORMAT",
  "SNAPSHOT_REF_MISMATCH",
  "SNAPSHOT_UNKNOWN",
  "SNAPSHOT_UNKNOWN_FIELD",
  // component reference and digest pinning
  "COMPONENT_CONTRACT_MISMATCH",
  "COMPONENT_INELIGIBLE",
  "COMPONENT_RESOURCE_ID_INVALID",
  "COMPONENT_UNKNOWN",
  "IMPLEMENTATION_CLOSURE_INCOMPLETE",
  "IMPLEMENTATION_DIGEST_MISMATCH",
  // instance shape
  "COMPONENT_PROPS_INVALID",
  "SECTION_ACCESSIBLE_NAME_INVALID",
  "SECTION_CAPTION_INVALID",
  "SECTION_ID_INVALID",
  "SECTION_KIND_INVALID",
  "SECTION_UNKNOWN_FIELD",
  // declarative props
  "COMPONENT_ASSET_INVALID",
  "COMPONENT_CODE_PROP_FORBIDDEN",
  "COMPONENT_PROP_INVALID",
  "COMPONENT_PROP_UNKNOWN",
  "COMPONENT_REMOTE_RESOURCE_FORBIDDEN",
  // slots
  "COMPONENT_SLOT_CARDINALITY",
  "COMPONENT_SLOT_CHILD_UNKNOWN",
  "COMPONENT_SLOT_TEXT_FORBIDDEN",
  "COMPONENT_SLOT_UNKNOWN",
  // state, actions and events
  "ACTION_FORBIDDEN",
  "ACTION_NOT_PERMITTED",
  "ACTION_STATE_UNKNOWN",
  "ACTION_TARGET_UNKNOWN",
  "ACTION_VALUE_SOURCE_INVALID",
  "EVENT_UNKNOWN",
  "STATE_INVALID",
  "STATE_MISSING",
  "STATE_UNKNOWN",
  // relational validators (spec §7)
  "CHECK_FAILED",
  "CHECK_INVALID_PATH",
  "CHECK_TYPE_MISMATCH",
  "CHECK_VALUE_ABSENT",
  // global anchors (R1–R6)
  "ANCHOR_COLLISION",
  "ANCHOR_ID_MOVED_KIND",
  // bounds (spec §3)
  "LIMIT_CHILDREN_PER_SLOT",
  "LIMIT_COMPONENT_INSTANCES",
  "LIMIT_DATA_DEPTH",
  "LIMIT_DATA_ITEMS",
  "LIMIT_INPUT_BYTES",
  "LIMIT_INSTANTIATED_CHECKS",
  "LIMIT_NODES",
  "LIMIT_NUMBER_TOKEN",
  "LIMIT_PROPS_KEYS",
  "LIMIT_PROPS_VOLUME",
  "LIMIT_SLOT_TEXT",
  "LIMIT_STRING",
  "LIMIT_SECTION_DEPTH",
  // artifact projection (spec §8)
  "MANIFEST_COMPONENT_EXTRA",
  "MANIFEST_COMPONENT_MISSING",
  "MANIFEST_DIGEST_MISMATCH",
  "MANIFEST_RECORD_INVALID",
  "MANIFEST_SIZE_EXCEEDED",
  // offline comment drafts (owner OD3)
  "COMMENT_ANCHOR_UNKNOWN",
  "COMMENT_BODY_INVALID",
  "COMMENT_LIMIT_EXCEEDED",
] as const;

export type RefusalCode = (typeof REFUSAL_CODES)[number];

/** A deterministic, machine-readable refusal (never a message-only error). */
export interface Refusal {
  readonly code: RefusalCode;
  /** RFC 6901 pointer into the validated input. */
  readonly path: string;
  /** Stable, human-readable detail (no clock, no locale, no environment). */
  readonly detail: string;
}

export class RefusalError extends Error {
  readonly code: RefusalCode;
  readonly path: string;
  constructor(code: RefusalCode, path: string, message: string) {
    super(message);
    this.name = "RefusalError";
    this.code = code;
    this.path = path;
  }
}

/** Diagnostics sort by path then code: one stable order, no insertion luck. */
export function compareRefusals(left: Refusal, right: Refusal): number {
  if (left.path !== right.path) return left.path < right.path ? -1 : 1;
  if (left.code !== right.code) return left.code < right.code ? -1 : 1;
  return left.detail < right.detail ? -1 : left.detail > right.detail ? 1 : 0;
}

export function formatRefusal(refusal: Refusal): string {
  return `${refusal.code} ${refusal.path} — ${refusal.detail}`;
}
