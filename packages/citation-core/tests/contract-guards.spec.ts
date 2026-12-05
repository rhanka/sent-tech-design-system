import { describe, expect, it } from "vitest";
import { guardCitations, guardSourcePayload, guardSources } from "../src/index.js";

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

describe("guards on malformed input", () => {
  it("list a problem instead of throwing", () => {
    for (const guard of [guardSources, guardCitations, guardSourcePayload]) {
      for (const bad of [null, "x", 3, {}, [null], [{}]]) expect(guard(bad).ok).toBe(false);
    }
  });
});
