import { describe, expect, it } from "vitest";
import { citedSourceRefToResolvedCitation, type CitedSourceRef } from "../src/index.js";

describe("citedSourceRefToResolvedCitation", () => {
  const pdf: CitedSourceRef = { rawRef: "raw/cas/abc.pdf", page: 3, bbox: [0, 0, 1, 1], region: [0.1, 0.2, 0.3, 0.4], excerpt: "le conseil" };

  it("maps a 0.2.0 PDF ref, with the caller's citationId and the region before the bbox", () => {
    expect(citedSourceRefToResolvedCitation(pdf, "c-7")).toEqual({
      citationId: "c-7",
      locatorKey: "raw/cas/abc.pdf|3||",
      locator: { source_file: "raw/cas/abc.pdf", page: 3, bbox: [0, 0, 1, 1] },
      sourceId: "raw/cas/abc.pdf",
      citedAnchor: { kind: "pdf", page: 3, bbox: [0.1, 0.2, 0.3, 0.4], quote: { exact: "le conseil" } },
      evidence: { grounding: "unverified" },
    });
  });
  it("is deterministic and never emits an undefined member", () => {
    const [a, b] = [1, 2].map(() => citedSourceRefToResolvedCitation({ docSha: "f".repeat(64), modality: "markdown", section: "Intro" }, "c-1"));
    expect(a).toEqual(b);
    expect(a?.citedAnchor).toStrictEqual({ kind: "markdown", section: "Intro" });
  });
  it("leaves sourceId and citedAnchor null when the ref has no locator", () => {
    expect(citedSourceRefToResolvedCitation({ excerpt: "orphan", page: 2 }, "c-2")).toMatchObject({ sourceId: null, citedAnchor: null });
  });
  it("never copies Engram's p<N> into a DOCX anchor", () => {
    const mapped = citedSourceRefToResolvedCitation({ rawRef: "a.docx", paragraph_id: "p4", citation: "x" }, "c-3");
    expect(mapped.citedAnchor).toStrictEqual({ kind: "docx", quote: { exact: "x" } });
    expect(mapped.locator.paragraph_id).toBe("p4");
  });
});
