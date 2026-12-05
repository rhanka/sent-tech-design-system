import { expect, it } from "vitest";
import type { contract, HtmlPayload, ResolvedCitation, SourceArtifact, SourceProvenance } from "../src/index.js";

// A sample host built only from the public exports. `npm run check` compiles this
// file, so every `@ts-expect-error` below is a narrowing the contract must keep.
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

it("a sample host compiles against the §2.1 to §2.5 contract", () => {
  expect([sources.length, ungrounded.sourceId, typeof resolveSource]).toEqual([1, null, "function"]);
});
