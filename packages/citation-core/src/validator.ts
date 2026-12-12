import type {
  QueueItem,
  ResolvedCitation,
  ValidatorEntity,
  ValidatorField,
  ValueRef,
  VerdictAction,
  VerdictIntent,
} from "./contract.js";
import type { GuardResult } from "./contractGuards.js";

/**
 * Validator logic (DESIGN cited-viewer §2.6, lot 12). Pure: no DOM, no clock, no
 * digest. It builds and checks a `VerdictIntent` from a `ValidatorField`; Engram
 * seals, replays and decides. Nothing here reduces a ledger.
 */

/** §2.6 action mapping: each DS action is exactly one ontology `action.kind`. */
export const ONTOLOGY_ACTION_KIND = {
  confirm: "confirm",
  correct: "correct",
  reject: "reject",
  "enter-value": "assert",
  uncertain: "uncertain",
  ask: "needs-elicitation",
} as const satisfies Record<VerdictAction, string>;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
/** A trimmed non-empty string: the only text Engram's parser accepts. */
const isTrimmed = (v: unknown): v is string => typeof v === "string" && v !== "" && v === v.trim();
const isValueRef = (v: unknown): v is ValueRef =>
  isRec(v) &&
  Number.isInteger(v.revision) &&
  (v.revision as number) >= 0 &&
  (v.digest === undefined || (typeof v.digest === "string" && /^[0-9a-f]{64}$/.test(v.digest))) &&
  Object.keys(v).every((key) => key === "revision" || key === "digest");
const takesValue = (action: VerdictAction): boolean => action === "correct" || action === "enter-value";

type Proposal = Exclude<ValidatorField["proposed"], "not-shown" | null>;
const proposalOf = (field: ValidatorField): Proposal | null => (field.proposed === "not-shown" ? null : field.proposed);

/**
 * `target` of §2.6: the value a confirm, correct or reject judges. It is the
 * value the latest human decision selected, else the proposal. Null when the
 * field has neither (blind mode, empty stream, veto without a fresh proposal).
 */
export function judgedTarget(field: ValidatorField): { valueRef: ValueRef; value: string | null } | null {
  if (field.humanSelectedValueRef !== null) {
    return { valueRef: field.humanSelectedValueRef, value: field.effective?.value ?? null };
  }
  const proposal = proposalOf(field);
  return proposal === null ? null : { valueRef: proposal.valueRef, value: proposal.value };
}

/** The `judgedValueRef` and `replacesHuman` columns of the §2.6 table, for one action on one field. */
export function intentTarget(
  field: ValidatorField,
  action: VerdictAction,
): Pick<VerdictIntent, "judgedValueRef" | "replacesHuman"> {
  if (action === "enter-value") return { judgedValueRef: null, replacesHuman: field.humanDecisionRevision };
  if (action === "uncertain" || action === "ask") {
    return { judgedValueRef: proposalOf(field)?.valueRef ?? null, replacesHuman: null };
  }
  return { judgedValueRef: judgedTarget(field)?.valueRef ?? null, replacesHuman: field.humanDecisionRevision };
}

/**
 * What is frozen when editing starts (§2.6, `expectedRevision`): the slot, its
 * revision and the judged target. A refresh of the field cannot move a draft.
 */
export type VerdictDraft = Readonly<
  Pick<
    VerdictIntent,
    | "action"
    | "entityId"
    | "fieldKey"
    | "fieldPath"
    | "stream"
    | "subjectVersion"
    | "expectedRevision"
    | "replacesHuman"
    | "judgedValueRef"
  >
>;

/** Starts a draft: copies the field's identity and target, then freezes the copy. */
export function freezeDraft(entityId: string, field: ValidatorField, action: VerdictAction): VerdictDraft {
  const { judgedValueRef, replacesHuman } = intentTarget(field, action);
  return Object.freeze({
    action,
    entityId,
    fieldKey: field.fieldKey,
    fieldPath: field.fieldPath,
    stream: Object.freeze({ ...field.stream }),
    subjectVersion: field.subjectVersion,
    expectedRevision: field.expectedRevision,
    replacesHuman,
    judgedValueRef: judgedValueRef === null ? null : Object.freeze({ ...judgedValueRef }),
  });
}

/**
 * What the reviewer entered. `value: null` is the explicit "no value"; an
 * absent `value` means nothing was entered, and the intent is then refused.
 */
export interface VerdictInput {
  value?: string | null;
  reason?: string;
  classReasonCode?: string;
  question?: string;
  rationale?: string;
  citationIds?: readonly string[];
}

/**
 * Completes a frozen draft into the intent the DS emits. Text is trimmed; a
 * blank rationale or class reason is omitted, never sent as an empty string;
 * the id of a citation whose `sourceId` is null is left out (§2.3).
 */
export function buildIntent(
  draft: VerdictDraft,
  input: VerdictInput,
  citations: readonly ResolvedCitation[],
): VerdictIntent {
  const text = (value: string | undefined): string | undefined => value?.trim() || undefined;
  const ungrounded = new Set(citations.filter((c) => c.sourceId === null).map((c) => c.citationId));
  const valued = takesValue(draft.action);
  const reason = draft.action === "reject" ? text(input.reason) : undefined;
  const classReasonCode = valued ? text(input.classReasonCode) : undefined;
  const question = draft.action === "ask" ? text(input.question) : undefined;
  const rationale = text(input.rationale);
  return {
    action: draft.action,
    entityId: draft.entityId,
    fieldKey: draft.fieldKey,
    fieldPath: draft.fieldPath,
    stream: { ...draft.stream },
    subjectVersion: draft.subjectVersion,
    expectedRevision: draft.expectedRevision,
    replacesHuman: draft.replacesHuman,
    judgedValueRef: draft.judgedValueRef === null ? null : { ...draft.judgedValueRef },
    ...(valued && input.value !== undefined ? { value: input.value === null ? null : input.value.trim() } : {}),
    ...(reason === undefined ? {} : { reason }),
    ...(classReasonCode === undefined ? {} : { classReasonCode }),
    ...(question === undefined ? {} : { question }),
    ...(rationale === undefined ? {} : { rationale }),
    citationIds: (input.citationIds ?? []).filter((id) => !ungrounded.has(id)),
  };
}

/** The closed key set of a `VerdictIntent`, in its serialisation order. */
export const INTENT_KEYS = [
  "action",
  "entityId",
  "fieldKey",
  "fieldPath",
  "stream",
  "subjectVersion",
  "expectedRevision",
  "replacesHuman",
  "judgedValueRef",
  "value",
  "reason",
  "classReasonCode",
  "question",
  "rationale",
  "citationIds",
] as const satisfies readonly (keyof VerdictIntent)[];

/** What an intent is checked against besides its field. */
export interface IntentContext {
  entityId: string;
  /** The bundle's citations: an intent may not cite one whose `sourceId` is null. */
  citations: readonly ResolvedCitation[];
}

/**
 * Checks an untrusted intent against the current state of its field. Problems
 * are listed, never thrown. It checks only what the DS can observe: the closed
 * shape, the slot identity, the revision, the §2.6 table and `allowedActions`.
 */
export function validateIntent(
  field: ValidatorField,
  input: unknown,
  context: IntentContext,
): GuardResult<VerdictIntent> {
  if (!isRec(input)) return { ok: false, problems: ["intent: not a VerdictIntent"] };
  const problems: string[] = [];
  const say = (problem: string): void => void problems.push(`intent: ${problem}`);
  const known: readonly string[] = INTENT_KEYS;
  for (const key of Object.keys(input)) if (!known.includes(key)) say(`unknown key ${key}`);
  const action = (Object.keys(ONTOLOGY_ACTION_KIND) as VerdictAction[]).find((name) => name === input.action);
  if (action === undefined) return { ok: false, problems: [...problems, "intent: unknown action"] };

  const stream = input.stream;
  const sameStream =
    isRec(stream) &&
    Object.keys(stream).length === 3 &&
    stream.scopeRef === field.stream.scopeRef &&
    stream.subjectRef === field.stream.subjectRef &&
    stream.slot === field.stream.slot;
  if (!sameStream) say("stream is not the stream of the field");
  if (input.entityId !== context.entityId) say("entityId is not the entity of the field");
  if (input.fieldKey !== field.fieldKey) say("fieldKey is not the key of the field");
  if (input.fieldPath !== field.fieldPath) say("fieldPath is not the path of the field");
  if (input.subjectVersion !== field.subjectVersion) say("subjectVersion is not the version of the field");
  if (input.expectedRevision !== field.expectedRevision) say("expectedRevision is not the revision of the field");
  if (!field.allowedActions.includes(action)) say(`${action} is not an allowed action of the field`);

  const expected = intentTarget(field, action);
  // `null` is a value here: an absent `replacesHuman` or `judgedValueRef` is refused.
  if (input.replacesHuman !== expected.replacesHuman) say("replacesHuman is not the latest human decision");
  const ref = input.judgedValueRef;
  if (action === "enter-value") {
    if (ref !== null) say("judgedValueRef must be null on enter-value");
  } else if (!isValueRef(ref)) {
    say("judgedValueRef is not a ValueRef");
  } else if (expected.judgedValueRef === null || ref.revision !== expected.judgedValueRef.revision) {
    say("judgedValueRef is not the judged target");
  } else if (ref.digest !== undefined && ref.digest !== expected.judgedValueRef.digest) {
    // A target without a digest was never sealed: any digest sent for it is refused.
    say("judgedValueRef.digest is not the digest of the judged target");
  }

  const codes = field.rejectReasons.map((option) => option.code);
  const inList = (code: unknown): boolean => typeof code === "string" && codes.includes(code);
  if (!takesValue(action)) {
    if (input.value !== undefined) say("value is allowed on correct and enter-value only");
    if (input.classReasonCode !== undefined) say("classReasonCode is allowed on correct and enter-value only");
  } else {
    if (input.value === undefined) say("value is required: null states that there is no value");
    else if (input.value !== null && !isTrimmed(input.value)) say("value must be null or a trimmed non-empty string");
    else if (action === "correct" && input.value === judgedTarget(field)?.value) say("correct must change the judged value");
    if (input.classReasonCode !== undefined && !inList(input.classReasonCode)) say("classReasonCode is not in the closed list");
  }
  if (action === "reject" ? !inList(input.reason) : input.reason !== undefined) {
    say(action === "reject" ? "reason is not in the closed list" : "reason is allowed on reject only");
  }
  if (action === "ask" ? !isTrimmed(input.question) : input.question !== undefined) {
    say(action === "ask" ? "question must be a trimmed non-empty string" : "question is allowed on ask only");
  }
  if (input.rationale !== undefined && !isTrimmed(input.rationale)) say("rationale must be omitted when blank");

  const ungrounded = new Set(context.citations.filter((c) => c.sourceId === null).map((c) => c.citationId));
  if (!Array.isArray(input.citationIds) || input.citationIds.some((id) => !isTrimmed(id))) {
    say("citationIds must be a list of citation ids");
  } else if (input.citationIds.some((id) => ungrounded.has(id as string))) {
    say("citationIds names a citation whose sourceId is null");
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, value: input as unknown as VerdictIntent, problems: [] };
}

/** A live veto: the latest human decision rejected the value and selected none. */
const isVeto = (field: ValidatorField): boolean =>
  field.status === "decided" && field.humanDecisionRevision !== null && field.humanSelectedValueRef === null;

/**
 * The fields that count towards an entity's completion: every field, except
 * the members of a group whose presence field holds a live veto. A read-only
 * field counts, so a terminal-audit entity stays reviewable.
 */
export function countedFields(entity: ValidatorEntity): ValidatorField[] {
  return entity.groups.flatMap((group) => {
    const vetoed = group.fields.some((field) => field.groupRole === "presence" && isVeto(field));
    return vetoed ? group.fields.filter((field) => field.groupRole !== "member") : group.fields;
  });
}

/**
 * Progress counters of one entity. A field is decided when its status is
 * `decided`: an open inquiry and a stale decision stay open. The entity is
 * `reviewed` when every counted field is decided.
 */
export function entityProgress(entity: ValidatorEntity): Pick<QueueItem, "fieldsDecided" | "fieldsTotal" | "status"> {
  const fields = countedFields(entity);
  const fieldsDecided = fields.filter((field) => field.status === "decided").length;
  const status: QueueItem["status"] =
    fieldsDecided === fields.length
      ? "reviewed"
      : fields.some((field) => field.status === "open-inquiry")
        ? "open-inquiry"
        : fieldsDecided > 0
          ? "in-progress"
          : "todo";
  return { fieldsDecided, fieldsTotal: fields.length, status };
}

/** The queue of already-ordered entities: one item each, `position` counted from 1. */
export function queueOf(entities: readonly ValidatorEntity[]): QueueItem[] {
  return entities.map((entity, index) => ({
    entityId: entity.entityId,
    label: entity.label,
    position: index + 1,
    total: entities.length,
    ...entityProgress(entity),
  }));
}
