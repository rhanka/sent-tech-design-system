import { describe, expect, it } from "vitest";
import { buildIntent, entityProgress, freezeDraft, intentTarget, ONTOLOGY_ACTION_KIND, queueOf, validateIntent } from "../src/index.js";
import type { ResolvedCitation, ValidatorEntity, ValidatorField, VerdictAction, VerdictIntent } from "../src/index.js";

const SHA = "a".repeat(64);
const citation = (citationId: string, sourceId: string | null): ResolvedCitation => ({
  ...{ citationId, locatorKey: citationId, locator: { source_file: citationId }, sourceId, citedAnchor: null },
  evidence: { grounding: sourceId === null ? "unverified" : "verbatim" },
});
const citations = [citation("c1", "s1"), citation("c2", null)];
const context = { entityId: "e1", citations };

/** An open proposal at revision 1, no human decision yet. */
const open: ValidatorField = {
  fieldKey: "office[0].title",
  fieldPath: "office.title",
  label: "Title",
  stream: { scopeRef: "case:1", subjectRef: "e1", slot: "office[0].title" },
  groupRole: "member",
  subjectVersion: "v1",
  expectedRevision: 1,
  proposed: { value: "Mayor", valueRef: { revision: 1, digest: SHA } },
  effective: { value: "Mayor", valueRef: { revision: 1, digest: SHA }, by: "ai" },
  humanDecisionRevision: null,
  humanSelectedValueRef: null,
  allowedActions: ["confirm", "correct", "reject", "uncertain", "ask"],
  readOnly: false,
  rejectReasons: [{ code: "contradicted", label: "Contradicted" }, { code: "obsolete", label: "Obsolete" }],
  citationIds: ["c1", "c2"],
  status: "undecided",
};
/** The same field after a confirm at revision 2: the selected value keeps the AI revision. */
const confirmed: ValidatorField = { ...open, expectedRevision: 2, humanDecisionRevision: 2, humanSelectedValueRef: { revision: 1, digest: SHA }, allowedActions: ["correct", "reject"], status: "decided" };
/** After a correct at revision 2: the selected value is the one written at revision 2, unsealed. */
const corrected: ValidatorField = { ...confirmed, humanSelectedValueRef: { revision: 2 }, effective: { value: "Councillor", valueRef: { revision: 2 }, by: "human" } };
/** After a veto at revision 2: nothing is selected, nothing is effective. */
const vetoed: ValidatorField = { ...confirmed, humanSelectedValueRef: null, effective: null, allowedActions: ["enter-value"] };

const intentOf = (field: ValidatorField, action: VerdictAction, input: Parameters<typeof buildIntent>[1] = {}): VerdictIntent =>
  buildIntent(freezeDraft("e1", field, action), input, citations);
const problems = (field: ValidatorField, intent: unknown): string[] => validateIntent(field, intent, context).problems;

describe("action mapping and replacesHuman table (§2.6)", () => {
  it("maps each DS action to exactly one ontology action.kind", () => {
    expect(ONTOLOGY_ACTION_KIND).toEqual({ confirm: "confirm", correct: "correct", reject: "reject", "enter-value": "assert", uncertain: "uncertain", ask: "needs-elicitation" });
  });

  it("judges the proposal and replaces nothing while no human decision exists", () => {
    for (const action of ["confirm", "correct", "reject", "uncertain", "ask"] as const) {
      expect(intentTarget(open, action)).toEqual({ judgedValueRef: { revision: 1, digest: SHA }, replacesHuman: null });
    }
    expect(intentTarget(open, "enter-value")).toEqual({ judgedValueRef: null, replacesHuman: null });
  });

  it("replacesHuman after confirm: the decision revision, while the target keeps the AI revision", () => {
    expect(intentTarget(confirmed, "correct")).toEqual({ judgedValueRef: { revision: 1, digest: SHA }, replacesHuman: 2 });
    expect(problems(confirmed, intentOf(confirmed, "reject", { reason: "obsolete" }))).toEqual([]);
  });

  it("replacesHuman after correct: the decision revision, and the target is the value written there", () => {
    expect(intentTarget(corrected, "reject")).toEqual({ judgedValueRef: { revision: 2 }, replacesHuman: 2 });
    expect(problems(corrected, intentOf(corrected, "correct", { value: "Deputy mayor" }))).toEqual([]);
    expect(problems(corrected, { ...intentOf(corrected, "correct", { value: "Deputy mayor" }), judgedValueRef: { revision: 2, digest: SHA } })).toEqual([
      "intent: judgedValueRef.digest is not the digest of the judged target",
    ]);
  });

  it("replacesHuman after a veto: the veto revision, on an enter-value that judges nothing", () => {
    expect(intentTarget(vetoed, "enter-value")).toEqual({ judgedValueRef: null, replacesHuman: 2 });
    expect(problems(vetoed, intentOf(vetoed, "enter-value", { value: "Councillor" }))).toEqual([]);
    expect(problems(vetoed, { ...intentOf(vetoed, "enter-value", { value: "Councillor" }), replacesHuman: null })).toEqual([
      "intent: replacesHuman is not the latest human decision",
    ]);
  });

  it("uncertain and ask judge the proposal and never replace a human decision", () => {
    expect(intentTarget(confirmed, "uncertain")).toEqual({ judgedValueRef: { revision: 1, digest: SHA }, replacesHuman: null });
    expect(intentTarget(confirmed, "ask")).toEqual({ judgedValueRef: { revision: 1, digest: SHA }, replacesHuman: null });
  });
});

describe("intent building and validation", () => {
  it("null versus absent: a null value is the explicit no-value, an absent one is refused", () => {
    const missing = intentOf(open, "correct", { value: null });
    expect(missing.value).toBeNull();
    expect(problems(open, missing)).toEqual([]);
    const absent = intentOf(open, "correct");
    expect("value" in absent).toBe(false);
    expect(problems(open, absent)).toEqual(["intent: value is required: null states that there is no value"]);
    expect("value" in intentOf(open, "confirm", { value: "ignored" })).toBe(false);
    const { replacesHuman: _replaces, ...noReplaces } = intentOf(open, "confirm");
    expect(problems(open, noReplaces)).toEqual(["intent: replacesHuman is not the latest human decision"]);
    const { judgedValueRef: _ref, ...noRef } = intentOf(open, "confirm");
    expect(problems(open, noRef)).toEqual(["intent: judgedValueRef is not a ValueRef"]);
  });

  it("trimmed question: sent trimmed, refused when blank", () => {
    expect(intentOf(open, "ask", { question: "  Which office?  " }).question).toBe("Which office?");
    const blank = intentOf(open, "ask", { question: " \t " });
    expect("question" in blank).toBe(false);
    expect(problems(open, blank)).toEqual(["intent: question must be a trimmed non-empty string"]);
    expect(problems(open, { ...blank, question: " \t " })).toEqual(["intent: question must be a trimmed non-empty string"]);
  });

  it("blank rationale omitted: never sent as an empty string", () => {
    expect("rationale" in intentOf(open, "confirm", { rationale: "   " })).toBe(false);
    expect(intentOf(open, "confirm", { rationale: " Matches the minutes " }).rationale).toBe("Matches the minutes");
    expect(problems(open, { ...intentOf(open, "confirm"), rationale: "" })).toEqual(["intent: rationale must be omitted when blank"]);
    expect("classReasonCode" in intentOf(open, "correct", { value: "Councillor", classReasonCode: " " })).toBe(false);
  });

  it("reject reason from the closed list of the field", () => {
    expect(problems(open, intentOf(open, "reject", { reason: "contradicted" }))).toEqual([]);
    expect(problems(open, intentOf(open, "reject", { reason: "made-up" }))).toEqual(["intent: reason is not in the closed list"]);
    expect(problems(open, intentOf(open, "reject"))).toEqual(["intent: reason is not in the closed list"]);
    expect(problems(open, { ...intentOf(open, "confirm"), reason: "contradicted" })).toEqual(["intent: reason is allowed on reject only"]);
    expect(problems(open, intentOf(open, "correct", { value: "Councillor", classReasonCode: "made-up" }))).toEqual([
      "intent: classReasonCode is not in the closed list",
    ]);
  });

  it("citations with sourceId null left out, and refused when named", () => {
    const intent = intentOf(open, "confirm", { citationIds: ["c1", "c2"] });
    expect(intent.citationIds).toEqual(["c1"]);
    expect(problems(open, intent)).toEqual([]);
    expect(problems(open, { ...intent, citationIds: ["c1", "c2"] })).toEqual(["intent: citationIds names a citation whose sourceId is null"]);
  });

  it("refuses an action the field does not allow, an equal correction and an unknown key", () => {
    expect(problems(open, intentOf(open, "enter-value", { value: "Councillor" }))).toEqual(["intent: enter-value is not an allowed action of the field"]);
    expect(problems(open, intentOf(open, "correct", { value: " Mayor " }))).toEqual(["intent: correct must change the judged value"]);
    expect(problems(open, { ...intentOf(open, "confirm"), actor: "me" })).toEqual(["intent: unknown key actor"]);
    expect(validateIntent(open, null, context)).toEqual({ ok: false, problems: ["intent: not a VerdictIntent"] });
  });
});

describe("draft freezing", () => {
  it("keeps the revision and the target of the moment editing started", () => {
    const draft = freezeDraft("e1", open, "correct");
    expect([Object.isFrozen(draft), Object.isFrozen(draft.stream), Object.isFrozen(draft.judgedValueRef)]).toEqual([true, true, true]);
    expect(() => Object.assign(draft, { expectedRevision: 9 })).toThrow(TypeError);
    // The field moves on (another reviewer confirmed): the draft does not follow it.
    const intent = buildIntent(draft, { value: "Councillor" }, citations);
    expect([intent.expectedRevision, intent.replacesHuman, intent.judgedValueRef]).toEqual([1, null, { revision: 1, digest: SHA }]);
    expect(problems(confirmed, intent)).toEqual([
      "intent: expectedRevision is not the revision of the field",
      "intent: replacesHuman is not the latest human decision",
    ]);
  });
});

describe("progress counters", () => {
  const presence = (field: ValidatorField): ValidatorField => ({ ...field, fieldKey: "office[0].__presence", groupRole: "presence" });
  const entity = (...fields: ValidatorField[]): ValidatorEntity => ({
    entityId: "e1",
    label: "Entity 1",
    groups: [{ groupId: "office[0]", label: "Office", occurrence: 0, fields }],
    sourceIds: [],
  });

  it("counts decided fields; an open inquiry and a stale decision stay open", () => {
    expect(entityProgress(entity(open, open))).toEqual({ fieldsDecided: 0, fieldsTotal: 2, status: "todo" });
    expect(entityProgress(entity(confirmed, open))).toEqual({ fieldsDecided: 1, fieldsTotal: 2, status: "in-progress" });
    expect(entityProgress(entity(confirmed, { ...open, status: "open-inquiry" }))).toEqual({ fieldsDecided: 1, fieldsTotal: 2, status: "open-inquiry" });
    expect(entityProgress(entity(confirmed, { ...confirmed, status: "stale" }))).toEqual({ fieldsDecided: 1, fieldsTotal: 2, status: "in-progress" });
    expect(entityProgress(entity(confirmed, { ...vetoed, readOnly: true }))).toEqual({ fieldsDecided: 2, fieldsTotal: 2, status: "reviewed" });
  });

  it("a group whose presence field holds a live veto drops its members from the count", () => {
    expect(entityProgress(entity(presence(vetoed), open, open))).toEqual({ fieldsDecided: 1, fieldsTotal: 1, status: "reviewed" });
    expect(entityProgress(entity(presence({ ...vetoed, status: "stale" }), open))).toEqual({ fieldsDecided: 0, fieldsTotal: 2, status: "todo" });
    expect(entityProgress(entity(presence(confirmed), open))).toEqual({ fieldsDecided: 1, fieldsTotal: 2, status: "in-progress" });
  });

  it("builds one queue item per entity, positions counted from 1", () => {
    expect(queueOf([entity(confirmed), { ...entity(open), entityId: "e2", label: "Entity 2" }])).toEqual([
      { entityId: "e1", label: "Entity 1", position: 1, total: 2, fieldsDecided: 1, fieldsTotal: 1, status: "reviewed" },
      { entityId: "e2", label: "Entity 2", position: 2, total: 2, fieldsDecided: 0, fieldsTotal: 1, status: "todo" },
    ]);
  });

  it("catch-all: requests, intents, queues and state", () => {
    // The group veto drops its members wherever they sit in the group, before counting.
    const member = { ...presence(vetoed), fieldKey: "office[0].since", groupRole: "member" as const };
    expect(entityProgress(entity(member, { ...member, fieldKey: "office[0].until" }, presence(vetoed)))).toEqual({ fieldsDecided: 1, fieldsTotal: 1, status: "reviewed" });
    // `queueOf` takes entities as already ordered and numbers them from 1.
    expect(queueOf([])).toEqual([]);
    expect(queueOf([entity(open)]).map((item) => [item.position, item.total])).toEqual([[1, 1]]);
  });
});
