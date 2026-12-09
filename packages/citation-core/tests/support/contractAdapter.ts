import { ONTOLOGY_ACTION_KIND } from "../../src/index.js";
import type { ResolvedCitation, ValidatorEntity, ValidatorField, ValueRef, VerdictAction } from "../../src/index.js";

/**
 * Test-only adapter between Engram's wire shapes, in which
 * `validator-contract.v1.json` is written, and the DS shapes of DESIGN §2.6.
 * Nothing here ships: `src/` never reads a wire event.
 *
 * It parses `input.entries` nowhere, computes no digest and seals nothing.
 */

/** A raw vector payload. Read only after the `scope === "shared"` filter. */
export type Wire = any;

/** REJECT_REASONS: the closed list Engram's bundle gives every field. */
export const REJECT_REASONS = ["wrong-subject", "contradicted", "insufficient-evidence", "obsolete", "duplicate", "out-of-scope"];

/** Ontology `action.kind` → DS action: the §2.6 mapping of `src/validator.ts`, read backwards. */
const DS_ACTION = new Map(Object.entries(ONTOLOGY_ACTION_KIND).map(([action, kind]) => [kind, action as VerdictAction]));
const dsAction = (kind: string): VerdictAction | string => DS_ACTION.get(kind as never) ?? kind;

/** `ValueRefWire` → `ValueRef`: `contentDigest` is `digest`; any other key is kept, to be refused. */
export function toRef(ref: Wire): ValueRef | null {
  if (ref === null || ref === undefined) return null;
  const { contentDigest, ...rest } = ref;
  return { ...rest, ...(contentDigest === undefined ? {} : { digest: contentDigest }) };
}

export interface SlotInput {
  mode: "review-proposed" | "blind-author";
  entity: { entityId: string };
  slot: { slotKey: string; fieldPath: string; label?: string; readOnly?: boolean; groupRole?: "presence" | "member" };
  proposed: Wire;
}

/** `SlotVerdictState` and its slot → the `ValidatorField` Engram's bundle would carry for it. */
export function toField(scopeRef: string, input: SlotInput, state: Wire): ValidatorField {
  const head = state.humanHead;
  const proposed = input.proposed === null ? null : toRef(input.proposed.valueRef);
  const selected = head !== null && !state.stale ? toRef(head.selectedValueRef) : null;
  const effectiveRef = head !== null && !state.stale ? selected : proposed;
  return {
    fieldKey: input.slot.slotKey,
    fieldPath: input.slot.fieldPath,
    label: input.slot.label ?? input.slot.slotKey,
    stream: { scopeRef, subjectRef: input.entity.entityId, slot: input.slot.slotKey },
    ...(input.slot.groupRole === undefined ? {} : { groupRole: input.slot.groupRole }),
    subjectVersion: state.subjectVersion,
    expectedRevision: state.revision,
    // Blind mode shows no proposal (§2.8: `proposed: "not-shown"`).
    proposed:
      input.mode === "blind-author"
        ? "not-shown"
        : proposed === null
          ? null
          : { value: input.proposed.value, valueRef: proposed, ambiguous: input.proposed.ambiguous },
    effective:
      state.trust === "withheld" || effectiveRef === null
        ? null
        : { value: state.effectiveValue, valueRef: effectiveRef, by: head !== null && head.action !== "confirm" ? "human" : "ai" },
    humanDecisionRevision: head?.decisionRevision ?? null,
    // §2.8: null when stale.
    humanSelectedValueRef: selected,
    allowedActions: state.allowedActions.map(dsAction),
    readOnly: input.slot.readOnly ?? false,
    rejectReasons: REJECT_REASONS.map((code) => ({ code, label: code })),
    citationIds: [],
    status: state.stale
      ? "stale"
      : head !== null
        ? "decided"
        : state.aiValidation === "uncertain" || state.aiValidation === "awaiting-elicitation"
          ? "open-inquiry"
          : "undecided",
  };
}

/** Drops the digest of every value written after `base`: the DS never carries one (R3-01). */
export function withoutUnsealedDigests(field: ValidatorField, base: number): ValidatorField {
  const strip = (ref: ValueRef): ValueRef => (ref.revision > base ? { revision: ref.revision } : ref);
  return {
    ...field,
    humanSelectedValueRef: field.humanSelectedValueRef === null ? null : strip(field.humanSelectedValueRef),
    effective: field.effective === null ? null : { ...field.effective, valueRef: strip(field.effective.valueRef) },
  };
}

/** Wire keys with a DS counterpart, and the four the DS intent does not carry (§2.6: they stay in Engram). */
const MAPPED = ["stream", "fieldKey", "valueRef", "subjectVersion", "expectedRevision", "replacesHuman", "fieldPath", "intent", "rationale", "citations"];
const ENVELOPE = ["channel", "exposure", "actorRef", "recordedAt"];

/**
 * `AnnotationVerdictEvent` → the `VerdictIntent` the DS would have emitted for it,
 * plus the citations it names. A missing key stays missing and an unknown key
 * is carried over, so the DS check sees them. A wire citation with a blank
 * `source_file` is the wire form of a citation whose `sourceId` is null.
 */
export function toIntent(event: Wire, entityId: string): { intent: unknown; citations: ResolvedCitation[] } {
  if (typeof event !== "object" || event === null) return { intent: event, citations: [] };
  const { kind, judgedRevision: _judged, ...payload } = event.intent ?? {};
  const wireCitations: Wire[] = Array.isArray(event.citations) ? event.citations : [];
  const citations = wireCitations.map((citation, at): ResolvedCitation => {
    const grounded = typeof citation?.source_file === "string" && citation.source_file.trim() !== "";
    return {
      ...{ citationId: `wire-${at}`, locatorKey: `wire-${at}`, locator: { source_file: String(citation?.source_file) } },
      ...{ sourceId: grounded ? "source" : null, citedAnchor: null, evidence: { grounding: "unverified" } },
    };
  });
  const intent: Record<string, unknown> = { action: dsAction(kind), entityId, ...payload };
  for (const key of ["stream", "fieldKey", "fieldPath", "subjectVersion", "expectedRevision", "replacesHuman", "rationale"]) {
    if (key in event) intent[key] = event[key];
  }
  if ("valueRef" in event) intent.judgedValueRef = toRef(event.valueRef);
  if ("citations" in event) intent.citationIds = citations.map((citation) => citation.citationId);
  for (const key of Object.keys(event)) if (![...MAPPED, ...ENVELOPE].includes(key)) intent[key] = event[key];
  return { intent, citations };
}

/**
 * The wire-envelope rules of S §2.3 (invariants 2 and 4) on the four fields
 * the DS `VerdictIntent` does not carry, and on the judged revision the wire
 * states twice. DESIGN §2.6 leaves actor, instant, channel and exposure to
 * Engram, so `src/validator.ts` cannot see them: a row refused only here is
 * checked here, and its id is pinned in the spec.
 */
export function envelopeProblem(event: Wire, mode: SlotInput["mode"], prevState: Wire): string | null {
  if (typeof event !== "object" || event === null) return "not an event";
  if (typeof event.actorRef !== "string" || event.actorRef.trim() === "") return "actorRef";
  if (typeof event.recordedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(event.recordedAt)) return "recordedAt";
  if (event.channel !== "ui-thumbs" && event.channel !== "ui-select") return "channel";
  const judged = event.intent?.judgedRevision;
  if (event.intent?.kind !== "assert" && event.valueRef !== null && event.valueRef?.revision !== judged) return "judgedRevision";
  const displayed: number[] = prevState.displayedAiRevisions;
  const shown = event.intent?.kind === "assert" || displayed.includes(judged) ? displayed : [...displayed, judged];
  const expected = event.intent?.kind === "assert" && mode === "blind-author" ? { proposal: "not-shown" } : { proposal: "shown", shown };
  return JSON.stringify(event.exposure) === JSON.stringify(expected) ? null : "exposure";
}

/** `ValidationEntityItem` (already ordered by Engram) → `ValidatorEntity`: one group per `groupKey`, one per ungrouped slot. */
export function toEntity(scopeRef: string, entity: Wire): ValidatorEntity {
  const groups = new Map<string, ValidatorField[]>();
  for (const slot of entity.slots as Wire[]) {
    const field = toField(scopeRef, { mode: "review-proposed", entity, slot, proposed: slot.proposed }, slot.currentState);
    const groupId: string = slot.groupKey ?? slot.slotKey;
    groups.set(groupId, [...(groups.get(groupId) ?? []), field]);
  }
  return {
    entityId: entity.entityId,
    label: entity.displayLabel,
    groups: [...groups].map(([groupId, fields], occurrence) => ({ groupId, label: groupId, occurrence, fields })),
    sourceIds: [],
  };
}
