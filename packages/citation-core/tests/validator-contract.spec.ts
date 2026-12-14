import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createBundleHost, nextUnreviewedIndex, projectField, queueOf, validateIntent } from "../src/index.js";
import type { ValidatorField, VerdictIntent } from "../src/index.js";
import { envelopeProblem, toEntity, toField, toIntent, withoutUnsealedDigests, type SlotInput, type Wire } from "./support/contractAdapter.js";

/**
 * Replay of Engram's shared vectors (DESIGN §2.7; S §2.5, Table 2.5-C).
 * The file is Engram's, copied byte-identical from
 * `tests/fixtures/citation-validator/` at Engram `origin/main` f5076b28.
 *
 * Scope: a row marked `engram-only` is counted and skipped before its payload
 * is read. A `shared` row is replayed through `src/validator.ts` and
 * `src/bundleHost.ts`; `input.entries` is never read.
 */
const FIXTURE = new URL("./fixtures/validator-contract.v1.json", import.meta.url);
const PINNED_V1_SHA256 = "c5a129ceb73a92f9dcdbbc6a64dbf7db699859df791c854934df09ff7ab43a7a";
const raw = readFileSync(FIXTURE);
const doc = JSON.parse(raw.toString("utf8")) as { context: Wire; generatedFrom: string } & Record<string, Wire>;
const scopeRef: string = doc.context.ontology.scopeRef;
const shared = (family: string): Wire[] => (doc[family] as Wire[]).filter((vector) => vector.scope === "shared");
const resolveSource = async (): Promise<never> => Promise.reject({ code: "unsupported", message: "no source in a vector" });

/** State equality under R3-01: a committed selection keeps its digest; one written after `base` has none in the DS. */
function expectState(actual: ValidatorField, input: SlotInput, state: Wire, base: number): void {
  const expected = toField(scopeRef, input, state);
  const selected = actual.humanSelectedValueRef;
  if (selected !== null && selected.revision <= base) {
    expect([selected.digest, expected.humanSelectedValueRef?.digest]).not.toContain(undefined);
  } else if (selected !== null) {
    expect(selected.digest).toBeUndefined();
  }
  expect(actual).toEqual(withoutUnsealedDigests(expected, base));
}

/** One accepted event: the DS check passes, then the six-row projection moves the field by one revision. */
function step(field: ValidatorField, input: SlotInput, event: Wire): ValidatorField {
  const { intent, citations } = toIntent(event, input.entity.entityId);
  const check = validateIntent(field, intent, { entityId: input.entity.entityId, citations });
  expect(check.problems).toEqual([]);
  return projectField(field, intent as VerdictIntent, field.expectedRevision + 1);
}

/** Folds events from a state, comparing every intermediate state. */
function fold(input: SlotInput, from: Wire, events: Wire[], base: number): ValidatorField {
  let field = toField(scopeRef, input, from);
  expectState(field, input, from, base);
  for (const { event, expectedState } of events) {
    field = step(field, input, event);
    expectState(field, input, expectedState, base);
  }
  return field;
}

describe("validator-contract.v1.json: custody and scope", () => {
  it("is Engram's file, byte for byte", () => {
    expect(createHash("sha256").update(raw).digest("hex")).toBe(PINNED_V1_SHA256);
    expect(readFileSync(new URL(`${FIXTURE.href}.sha256`), "latin1")).toBe(`${PINNED_V1_SHA256}\n`);
    expect([doc.schema, doc.spec]).toEqual(["sentropic.validator-contract/1", "citation-validator v0.3.4"]);
    expect(doc.generatedFrom).toMatch(/^[0-9a-f]{40}$/);
  });

  it("counts every row: 106 shared rows replayed, 21 engram-only rows skipped unread", () => {
    const count = (scope: string): number[] =>
      ["slotStates", "intents", "iteration"].map((family) => (doc[family] as Wire[]).filter((v) => v.scope === scope).length);
    expect(count("shared")).toEqual([24, 76, 6]);
    expect(count("engram-only")).toEqual([16, 2, 3]);
    expect([doc.slotStates.length, doc.intents.length, doc.iteration.length]).toEqual([40, 78, 9]);
  });
});

describe("lot 12b: projection rows (slotStates[])", () => {
  it.each(shared("slotStates").map((vector) => [vector.id as string, vector]))("%s", (_id, vector: Wire) => {
    const { input, expected } = vector;
    expect(input.events.length).toBeGreaterThan(0);
    const field = fold(input, input.initialState, input.events, input.baseEntryCount);
    expectState(field, input, expected.state, input.baseEntryCount);
    // The supersede pointer the next human intent on this field must carry.
    expect(field.humanDecisionRevision).toBe(expected.replacesHuman);
  });
});

/** Rows refused on the wire envelope only: actor, instant and exposure, which the DS intent does not carry (§2.6). */
const ENVELOPE_ONLY_REFUSALS = [
  "intent-refuse-b1-missing-key",
  "intent-refuse-b1-bad-timestamp",
  "intent-refuse-b25-blind-shown-exposure",
  "intent-refuse-b25-review-proposed-not-shown-exposure",
  "intent-refuse-b25-missing-judged-in-shown",
  "intent-refuse-b25-extra-revision-in-shown",
];

describe("lot 12: intent rows (intents[])", () => {
  const rows = shared("intents");
  /** Phase A: the state the candidate meets, folded by the DS from the committed base. */
  const previous = (input: Wire): { field: ValidatorField; base: number } => {
    const base: number = input.baseEntryCount ?? input.entries.length;
    if (input.priorEvents === undefined) return { field: fold(input, input.prevState, [], base), base };
    const field = fold(input, input.initialState, input.priorEvents, base);
    expectState(field, input, input.prevState, base);
    return { field, base };
  };

  it.each(rows.map((vector) => [vector.id as string, vector]))("%s", (_id, vector: Wire) => {
    const { input, expected } = vector;
    const { field, base } = previous(input);
    const { intent, citations } = toIntent(input.event, input.entity.entityId);
    const check = validateIntent(field, intent, { entityId: input.entity.entityId, citations });
    const envelope = envelopeProblem(input.event, input.mode, input.prevState);
    expect(check.ok && envelope === null).toBe(expected.accepted);
    if (!expected.accepted) return;
    const next = projectField(field, intent as VerdictIntent, field.expectedRevision + 1);
    expect(next.expectedRevision).toBe(input.prevState.revision + 1);
    expectState(next, input, expected.state, base);
    expect(next.humanDecisionRevision).toBe(expected.replacesHuman);
  });

  it("refuses 50 of the 56 refused rows in validator.ts; the other 6 are refused on the wire envelope only", () => {
    const refusedBy = (side: "ds" | "envelope"): string[] =>
      rows
        .filter((vector) => !vector.expected.accepted)
        .filter(({ input }) => {
          const { intent, citations } = toIntent(input.event, input.entity.entityId);
          const ds = !validateIntent(previous(input).field, intent, { entityId: input.entity.entityId, citations }).ok;
          return side === "ds" ? ds : !ds;
        })
        .map((vector) => vector.id as string);
    expect(refusedBy("envelope")).toEqual(ENVELOPE_ONLY_REFUSALS);
    expect(refusedBy("ds")).toHaveLength(50);
  });
});

describe("lots 12 and 12b: queue rows (iteration[])", () => {
  it.each(shared("iteration").map((vector) => [vector.id as string, vector]))("%s", (_id, vector: Wire) => {
    const { expected } = vector;
    // Engram orders; the DS consumes `orderedEntities` as given.
    const entities = (vector.orderedEntities as Wire[]).map((entity) => toEntity(scopeRef, entity));
    expect(entities.map((entity) => entity.entityId)).toEqual(expected.orderedEntityIds);
    const queue = queueOf(entities);
    expect(queue.map((item) => [item.position - 1, item.entityId, item.label, item.fieldsDecided, item.fieldsTotal])).toEqual(
      (expected.summaries as Wire[]).map((s) => [s.index, s.entityId, s.displayLabel, s.decidedSlots, s.totalSlots]),
    );
    const host = createBundleHost({ entities, sources: [], citations: [] }, { resolveSource });
    const cursor = (index: number): Wire => ({
      index,
      total: host.queue.length,
      reviewedCount: host.queue.filter((item) => item.status === "reviewed").length,
      hasPrev: index > 0,
      hasNext: index < host.queue.length - 1,
      nextUnreviewedIndex: nextUnreviewedIndex(host.queue, index),
    });
    expect(cursor(0)).toEqual(expected.initialCursor);
    for (const pull of (expected.pulls ?? []) as Wire[]) {
      host.navigate({ entityId: pull.entityId });
      expect(host.entity.entityId).toBe(pull.entityId);
      expect(cursor(pull.index)).toEqual(pull.cursor);
      if (pull.cursor.nextUnreviewedIndex === null) continue;
      host.navigate("next-unreviewed");
      expect(host.entity.entityId).toBe(entities[pull.cursor.nextUnreviewedIndex]?.entityId);
    }
  });
});
