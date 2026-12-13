import { describe, expect, it, vi } from "vitest";
import { sentTechTheme } from "./themes/sent-tech.js";
import { parseTenantTheme } from "./values.js";

const LIMIT = 262_144;

function firstError(reason: string | undefined): string {
  return reason ?? "";
}

describe("parseTenantTheme: serialized JSON ingestion", () => {
  it("refuses an oversized document before JSON.parse is called", () => {
    const parse = vi.spyOn(JSON, "parse");
    try {
      // Also invalid JSON: a parser that ran first would answer "not valid
      // JSON" instead of the payload bound, so the reason proves the order.
      const result = parseTenantTheme(`{"id":"${"a".repeat(LIMIT)}"`);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(firstError(result.errors[0]?.reason)).toMatch(/more than 262144 bytes of JSON/);
        expect(firstError(result.errors[0]?.reason)).not.toMatch(/not valid JSON/);
      }
      expect(parse).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }
  });

  it("measures the document in UTF-8 bytes, not code units", () => {
    // 132,000 two-byte characters: 132,000 code units (under the limit) but
    // 264,000 UTF-8 bytes (over it). Only an exact measurement refuses it.
    const text = `{"id":"probe","label":"${"é".repeat(132_000)}","mode":"light","tokens":{}}`;
    expect(text.length).toBeLessThanOrEqual(LIMIT);
    const result = parseTenantTheme(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(firstError(result.errors[0]?.reason)).toMatch(/more than 262144 bytes of JSON/);
  });

  it("accepts a document within the limit and validates it like an object", () => {
    const text = JSON.stringify(sentTechTheme);
    expect(text.length).toBeLessThanOrEqual(LIMIT);
    const result = parseTenantTheme(text);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.theme.id).toBe(sentTechTheme.id);
  });

  it("still enforces the value grammar on parsed text", () => {
    const text = JSON.stringify({
      id: "probe",
      label: "Probe",
      mode: "light",
      tokens: { probe: { color: "red;evil" } }
    });
    const result = parseTenantTheme(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.path).toBe("tokens.probe.color");
  });

  it("rejects text that is not JSON without echoing it", () => {
    const result = parseTenantTheme("payload-body-sentinel <<< not json");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual([{ path: "", reason: "Theme payload is not valid JSON" }]);
      expect(result.errors[0].reason).not.toContain("payload-body-sentinel");
    }
  });

  it("rejects a document that parses to a non-object theme", () => {
    for (const text of ["[]", "42", "null", '"probe"', "true"]) {
      const result = parseTenantTheme(text);
      expect(result.ok, text).toBe(false);
      if (!result.ok) expect(firstError(result.errors[0]?.reason)).toBe("Theme must be an object");
    }
  });

  it("requires a JSON string, never a pre-parsed object", () => {
    const result = parseTenantTheme(sentTechTheme);
    expect(result).toEqual({ ok: false, errors: [{ path: "", reason: "Theme payload must be a JSON string" }] });
  });

  it("rejects the reserved names delivered as own properties by JSON.parse", () => {
    const text = `{"id":"probe","label":"Probe","mode":"light","tokens":{"probe":{"__proto__":"red"}}}`;
    const result = parseTenantTheme(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.reason).toMatch(/Reserved token key/);
    expect(({} as Record<string, unknown>).color).toBeUndefined();
  });

  it("bounds nesting depth on the parsed document", () => {
    let nested = `{"color":"#000"}`;
    for (let depth = 0; depth < 20; depth += 1) nested = `{"probe":${nested}}`;
    const text = `{"id":"probe","label":"Probe","mode":"light","tokens":${nested}}`;
    const result = parseTenantTheme(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.reason).toMatch(/maximum nesting depth/);
  });

  it("applies the normalisation repair on the ingesting path", () => {
    const chevron = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16'%3E%3Cpath fill='%231f497a' d='M8 11L3 6l1-1 4 4 4-4 1 1z'/%3E%3C/svg%3E") no-repeat right 0.75rem center`;
    const legacy = chevron.replace('") no-repeat ', '\\") no-repeat ');
    const text = JSON.stringify({
      id: "probe",
      label: "Probe",
      mode: "light",
      tokens: { probe: { selectChevron: legacy } }
    });
    const result = parseTenantTheme(text);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const probe = (result.theme.tokens as { probe: { selectChevron: string } }).probe;
      expect(probe.selectChevron).toBe(chevron);
    }
  });
});
