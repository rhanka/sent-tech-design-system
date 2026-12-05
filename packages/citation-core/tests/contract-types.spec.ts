import { expect, it } from "vitest";
import type {
  CitationPolicyInfo,
  contract,
  HtmlPayload,
  QueueItem,
  ResolvedCitation,
  SourceArtifact,
  SourceProvenance,
  StreamRef,
  ValidatorEntity,
  ValidatorField,
  ValidatorHost,
  VerdictIntent,
  VerdictResult,
} from "../src/index.js";

// A sample host built only from the public exports. `npm run check` compiles this
// file, so every `@ts-expect-error` below is a narrowing the contract must keep.
const SHA = "a".repeat(64);
const rung: SourceArtifact = {
  ...{ artifactId: "a1", role: "original", linkKind: "url", kind: null, mediaType: null, sha256: null, byteLength: null },
  ...{ displayLabel: "Page", available: false, locator: null, openHref: null, carrier: "origin-json" },
};
const sources: SourceProvenance[] = [
  { sourceId: "s1", chain: [rung], citedArtifactId: "a1", displayArtifactId: "a1", originalAvailable: false },
];
const ungrounded: ResolvedCitation = {
  ...{ citationId: "c1", locatorKey: "a|||", locator: { source_file: "a" }, sourceId: null, citedAnchor: null },
  evidence: { grounding: "unverified", groundingStatus: "missing-snapshot", matches: [{ matchedTerm: "a", matcher: "alias" }] },
};
const resolveSource: contract.ResolveSource = async (artifact, signal) => {
  if (signal.aborted || artifact.locator === null) throw { code: "aborted", message: "" } satisfies contract.SourceUnavailable;
  const assets: HtmlPayload["assets"] = { "a.png": { mediaType: "image/png", bytes: new Uint8Array() } };
  // @ts-expect-error assets are raster only (§2.2, C5)
  const vector: HtmlPayload["assets"] = { "a.svg": { mediaType: "image/svg+xml", bytes: new Uint8Array() } };
  // @ts-expect-error the only projection is engram.html.sanitized version "1" (§2.8)
  const next: HtmlPayload["projection"] = { name: "engram.html.sanitized", version: "2" };
  // @ts-expect-error an anchor has no numeric span outside TextSpan (§2.4)
  const anchor: contract.DocxAnchor = { kind: "docx", span: { start: 0, end: 1 } };
  return { kind: "html", bytes: new Uint8Array(), projection: { name: "engram.html.sanitized", version: "1" }, assets };
};

const stream: StreamRef = { scopeRef: "case:1", subjectRef: "entity:1", slot: "name" };
const presenceField: ValidatorField = {
  fieldKey: "office[0].__presence",
  fieldPath: "office[0].__presence",
  label: "Office",
  stream,
  groupRole: "presence",
  subjectVersion: "v1",
  expectedRevision: 1,
  proposed: {
    value: "Mayor",
    valueRef: { revision: 1, digest: SHA },
    ambiguous: false,
    agreement: { label: "2/2", nExtracting: 2, totalRuns: 2, crossFamily: true, conflictingValues: [] },
  },
  effective: { value: "Mayor", valueRef: { revision: 1 }, by: "ai" },
  humanDecisionRevision: null,
  humanSelectedValueRef: null,
  allowedActions: ["confirm", "reject", "uncertain", "ask"],
  readOnly: false,
  rejectReasons: [{ code: "not-in-source", label: "Absent from source" }],
  citationIds: ["c1"],
  status: "undecided",
};
const blindField: ValidatorField = {
  ...presenceField,
  fieldKey: "title",
  fieldPath: "title",
  groupRole: "member",
  proposed: "not-shown",
  effective: null,
  humanDecisionRevision: 2,
  humanSelectedValueRef: { revision: 2 },
  allowedActions: ["enter-value"],
  status: "decided",
};
const entity: ValidatorEntity = {
  entityId: "e1",
  label: "Entity 1",
  groups: [{ groupId: "g1", label: "General", occurrence: 0, fields: [presenceField, blindField] }],
  sourceIds: ["s1"],
  sourceStatus: "ok",
  addGroup: { schemaKey: "office", remaining: 2 },
};
const queue: QueueItem[] = [
  { entityId: "e1", label: "Entity 1", position: 1, total: 1, fieldsDecided: 1, fieldsTotal: 2, status: "in-progress" },
];
const policy: CitationPolicyInfo = { corpusType: "entity-corpus", describeCap: "all", inlineTopK: 3 };
const intent: VerdictIntent = {
  action: "correct",
  entityId: "e1",
  fieldKey: "title",
  fieldPath: "title",
  stream,
  subjectVersion: "v1",
  expectedRevision: 2,
  replacesHuman: 2,
  judgedValueRef: { revision: 2 },
  value: "Councillor",
  classReasonCode: "wrong-role",
  rationale: "Updated in minutes",
  citationIds: ["c1"],
};
const host: ValidatorHost = {
  entity,
  queue,
  sources,
  citations: [ungrounded],
  policy,
  resolveSource,
  submitVerdict: async (): Promise<VerdictResult> => ({ status: "accepted", revision: 3 }),
  navigate: () => undefined,
  addGroup: () => undefined,
};

// @ts-expect-error ValidatorField.proposed.value is string | null (§2.6, C1)
const badValue: ValidatorField = { ...presenceField, proposed: { value: 42, valueRef: { revision: 1 } } };
// @ts-expect-error StreamRef is a three-key object, never a string (§2.6, C1)
const badStream: ValidatorField = { ...presenceField, stream: "case:1|entity:1|name" };
// @ts-expect-error replacesHuman is number | null, never a boolean (§2.6, C1)
const badReplaces: VerdictIntent = { ...intent, replacesHuman: true };
// @ts-expect-error CitationPolicyInfo.describeCap is number | "all" (§2.6, C4)
const badPolicy: CitationPolicyInfo = { describeCap: "none", inlineTopK: 3 };

it("a sample host compiles against the §2.1 to §2.6 contract", () => {
  expect([sources.length, ungrounded.sourceId, typeof resolveSource, host.entity.groups.length, intent.replacesHuman]).toEqual([
    1,
    null,
    "function",
    1,
    2,
  ]);
});
