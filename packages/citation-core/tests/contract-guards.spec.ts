import { describe, expect, it } from "vitest";
import { guardCitations, guardSourcePayload, guardSources, guardValidatorEntity } from "../src/index.js";

const SHA = "a".repeat(64);
const rung = (over: object) => ({
  ...{ artifactId: "a1", role: "original", linkKind: "file", kind: "pdf", mediaType: "application/pdf", sha256: SHA },
  ...{ byteLength: 1, displayLabel: "A", available: true, locator: "sources/sub/a.pdf", openHref: "/sources/a.pdf" },
  ...over,
});
const sources = (over: object = {}) =>
  guardSources([{ sourceId: "s1", chain: [rung(over)], citedArtifactId: "a1", displayArtifactId: "a1", originalAvailable: true }]);
const firstRung = (over: object) => {
  const guarded = sources(over);
  return guarded.ok ? guarded.value[0]?.chain[0] : undefined;
};
const cite = (citationId: string, over: object = {}) => ({
  ...{ citationId, locatorKey: "a|1||", locator: { source_file: "a" }, sourceId: "s1", evidence: { grounding: "verbatim" } },
  citedAnchor: {
    kind: "markdown",
    span: { projection: { name: "engram.markdown.source", version: "1", artifactSha256: SHA, ...over }, start: 0, end: 4, ...over },
  },
});
const html = (over: object) => guardSourcePayload({ kind: "html", bytes: new Uint8Array(), ...over });
const asset = (mediaType: string) => ({ assets: { "logo.png": { mediaType, bytes: new Uint8Array() } } });
const projection = (name: string, version: string) => ({ projection: { name, version } });

describe("guardSources", () => {
  it.each([
    ["a bundle-relative locator", {}],
    ["a null locator on an unavailable rung", { locator: null, available: false }],
    ["a url rung with null kind and mediaType", { linkKind: "url", kind: null, mediaType: null, locator: null, available: false }],
  ])("accepts %s", (_rule, over) => expect(sources(over)).toMatchObject({ ok: true, problems: [] }));
  it.each([
    ["a POSIX absolute locator", { locator: "/etc/a.pdf" }],
    ["a Windows drive locator", { locator: "C:\\docs\\a.pdf" }],
    ["a UNC locator", { locator: "\\\\host\\share\\a.pdf" }],
    ["a locator with a URL scheme", { locator: "https://example.org/a.pdf" }],
    ["a locator with a .. segment", { locator: "sources/../a.pdf" }],
    ["available true with a null locator", { locator: null }],
    ["an unknown kind", { kind: "pptx" }],
    ["an unknown linkKind", { linkKind: "blob" }],
    ["a null kind on a file rung", { kind: null }],
    ["a null mediaType on a file rung", { mediaType: null }],
  ])("rejects %s", (_rule, over) => expect(sources(over)).toMatchObject({ ok: false, problems: { length: 1 } }));
  it("forces openHref to null for html and for an unavailable rung, and keeps it otherwise", () => {
    expect(firstRung({})?.openHref).toBe("/sources/a.pdf");
    expect(firstRung({ kind: "html", mediaType: "text/html" })?.openHref).toBeNull();
    expect(firstRung({ available: false })?.openHref).toBeNull();
  });
  it("drops an unknown carrier and keeps the artifact; keeps a known carrier", () => {
    expect(firstRung({ carrier: "ocr-json" })?.carrier).toBe("ocr-json");
    expect(firstRung({ carrier: "sidecar" })).toMatchObject({ artifactId: "a1" });
    expect(firstRung({ carrier: "sidecar" })).not.toHaveProperty("carrier");
  });
});

describe("guardCitations", () => {
  it("accepts distinct citationIds, a well-formed span and a null sourceId", () => {
    const ungrounded = { ...cite("c2"), sourceId: null, citedAnchor: null };
    expect(guardCitations([cite("c1"), ungrounded])).toMatchObject({ ok: true });
  });
  it("rejects a duplicate citationId", () => {
    expect(guardCitations([cite("c1"), cite("c1")]).problems).toEqual(["citations[1]: duplicate citationId"]);
  });
  it.each([
    ["a non-integer offset", { start: 0.5 }],
    ["a negative offset", { start: -1 }],
    ["an end before its start", { start: 5 }],
    ["a missing projection name", { name: "" }],
    ["a missing projection version", { version: undefined }],
    ["an artifactSha256 that is not 64 lowercase hex", { artifactSha256: SHA.toUpperCase() }],
  ])("rejects a span with %s", (_rule, over) => {
    expect(guardCitations([cite("c1", over)]).problems).toEqual(["citations[0].citedAnchor: malformed span"]);
  });
});

describe("guardSourcePayload", () => {
  it.each([asset("image/png"), asset("image/webp"), projection("engram.html.sanitized", "1")])("accepts %j", (over) => {
    expect(html(over).ok).toBe(true);
  });
  it.each([asset("image/svg+xml"), projection("engram.html.sanitized", "2"), projection("engram.html.plainText", "1")])(
    "rejects %j",
    (over) => expect(html(over).problems).toHaveLength(1),
  );
});

const field = (over: object = {}) => ({
  fieldKey: "name",
  fieldPath: "name",
  label: "Name",
  stream: { scopeRef: "case:1", subjectRef: "entity:1", slot: "name" },
  subjectVersion: "v1",
  expectedRevision: 1,
  proposed: { value: "Alpha", valueRef: { revision: 1, digest: SHA } },
  effective: { value: "Alpha", valueRef: { revision: 1, digest: SHA }, by: "ai" },
  humanDecisionRevision: null,
  humanSelectedValueRef: null,
  allowedActions: ["confirm", "correct", "reject"],
  readOnly: false,
  rejectReasons: [{ code: "not-in-source", label: "Not in source" }],
  citationIds: ["c1"],
  status: "undecided",
  ...over,
});
const entity = (fieldOver: object = {}, entityOver: object = {}) =>
  guardValidatorEntity({
    entityId: "e1",
    label: "Entity",
    groups: [{ groupId: "g1", label: "Group", occurrence: 0, fields: [field(fieldOver)] }],
    sourceIds: ["s1"],
    ...entityOver,
  });

describe("guardValidatorEntity", () => {
  it.each([
    ["a grounded field with sha256 digest", {}],
    ["a blind not-shown proposal with omitted digest", { proposed: "not-shown", effective: null, humanDecisionRevision: 2, humanSelectedValueRef: { revision: 2 }, groupRole: "presence" }],
    ["a null proposal and human null effective value", { proposed: null, effective: { value: null, valueRef: { revision: 2 }, by: "human" } }],
  ])("accepts %s", (_rule, over) => expect(entity(over)).toMatchObject({ ok: true, problems: [] }));
  it.each([
    ["non-string non-null proposed value", { proposed: { value: 42, valueRef: { revision: 1 } } }],
    ["non-string non-null effective value", { effective: { value: false, valueRef: { revision: 1 }, by: "human" } }],
    ["malformed proposed string", { proposed: "shown" }],
    ["malformed effective actor", { effective: { value: "x", valueRef: { revision: 1 }, by: "bot" } }],
    ["uppercase proposed ValueRef.digest", { proposed: { value: "x", valueRef: { revision: 1, digest: SHA.toUpperCase() } } }],
    ["short effective ValueRef.digest", { effective: { value: "x", valueRef: { revision: 1, digest: "abcd" }, by: "ai" } }],
    ["non-hex humanSelectedValueRef.digest", { humanSelectedValueRef: { revision: 1, digest: "z".repeat(64) } }],
    ["negative ValueRef.revision", { proposed: { value: "x", valueRef: { revision: -1 } } }],
    ["stream as a string", { stream: "case:1|entity:1|name" }],
    ["stream missing a key", { stream: { scopeRef: "case:1", subjectRef: "entity:1" } }],
    ["stream with an extra fourth key", { stream: { scopeRef: "case:1", subjectRef: "entity:1", slot: "name", extra: "x" } }],
    ["stream with an empty slot", { stream: { scopeRef: "case:1", subjectRef: "entity:1", slot: "" } }],
    ["unknown groupRole", { groupRole: "other" }],
    ["unknown allowedActions entry", { allowedActions: ["delete"] }],
    ["malformed rejectReasons entry", { rejectReasons: [{ code: "", label: "Bad" }] }],
    ["unknown status", { status: "pending" }],
    ["non-integer humanDecisionRevision", { humanDecisionRevision: 1.5 }],
  ])("rejects %s", (_rule, over) => expect(entity(over)).toMatchObject({ ok: false, problems: { length: 1 } }));
  it("rejects malformed entity, group or addGroup shapes", () => {
    expect(guardValidatorEntity({ entityId: "e1", label: "E", groups: [null], sourceIds: [] }).ok).toBe(false);
    expect(entity({}, { addGroup: { schemaKey: "office", remaining: -1 } }).ok).toBe(false);
  });
});

describe("guards on malformed input", () => {
  it("list a problem instead of throwing", () => {
    for (const guard of [guardSources, guardCitations, guardSourcePayload, guardValidatorEntity]) {
      for (const bad of [null, "x", 3, {}, [null], [{}]]) expect(guard(bad).ok).toBe(false);
    }
  });
});
