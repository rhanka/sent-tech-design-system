/**
 * Offline comment drafts (owner OD3, review P2-8 and P2-9).
 *
 * Drafts live in memory, are indexed by an existing anchor, and leave through an
 * explicit, deterministic JSON or YAML export. Nothing is persisted, nothing is
 * sent: a fresh store is empty and the emitter is a pure function.
 *
 * WHAT THE REVIEW CHANGED
 * P2-8 (owner decision « Toujours accepter »): the store no longer trims, no
 * longer refuses an empty body, a long body or a high draft count. The only
 * bound is memory, it is documented (`COMMENT_CEILING`) and it warns.
 * P2-9: every string of the YAML export — key or value — is quoted and escaped,
 * and a structural round-trip through an independent YAML parser is asserted.
 */

import { describe, expect, it } from "vitest";
import { COMMENT_ANCHOR_MAX, COMMENT_CEILING, COMMENTS_FORMAT, CommentStore, emitYaml, yamlScalar } from "../src/comments.js";

const CLOCK = "2024-01-01T00:00:00.000Z";

function store(anchors: readonly string[] = ["card-decision", "tag-risk"]): CommentStore {
  return new CommentStore({ anchors, clock: () => CLOCK, components: { "card-decision": "Card" } });
}

function filled(): CommentStore {
  const value = store();
  value.add({ anchor: "card-decision", body: "  Résumé trop long ?  " });
  value.add({ anchor: "tag-risk", body: "Deuxième: avec un deux-points" });
  return value;
}

describe("drafts are stored verbatim (P2-8, « Toujours accepter »)", () => {
  it("keeps the leading and trailing spaces, a monotonic sequence and the injected clock", () => {
    const value = filled();
    expect(value.size).toBe(2);
    expect(value.list()).toEqual([
      { seq: 1, anchor: "card-decision", component: "Card", body: "  Résumé trop long ?  ", at: CLOCK },
      { seq: 2, anchor: "tag-risk", component: null, body: "Deuxième: avec un deux-points", at: CLOCK },
    ]);
  });

  it("accepts an empty body, a whitespace body and a huge body", () => {
    const value = store();
    expect(value.add({ anchor: "tag-risk", body: "" }).ok).toBe(true);
    expect(value.add({ anchor: "tag-risk", body: "   \n  " }).ok).toBe(true);
    expect(value.add({ anchor: "tag-risk", body: "x".repeat(1024 * 1024) }).ok).toBe(true);
    expect(value.size).toBe(3);
    expect(value.list()[1]!.body).toBe("   \n  ");
  });

  it("accepts any number of drafts instead of refusing one", () => {
    const value = store();
    for (let index = 0; index < 2_000; index += 1) {
      expect(value.add({ anchor: "tag-risk", body: `draft ${index}` }).ok).toBe(true);
    }
    expect(value.size).toBe(2_000);
  });

  it("warns, without refusing, once the documented memory ceiling is passed", () => {
    const value = store();
    const small = value.add({ anchor: "tag-risk", body: "court" });
    expect(small.ok && small.warning).toBe(undefined);
    expect(value.overflowing).toBe(false);

    const huge = value.add({ anchor: "tag-risk", body: "x".repeat(COMMENT_CEILING.bytes + 1) });
    expect(huge.ok).toBe(true);
    expect(huge.ok && typeof huge.warning).toBe("string");
    expect(huge.ok && (huge.warning ?? "").includes(String(COMMENT_CEILING.bytes))).toBe(true);
    // Kept, not refused: the reader never loses a draft to a size policy.
    expect(value.size).toBe(2);
    expect(value.retainedBytes()).toBeGreaterThan(COMMENT_CEILING.bytes);
    expect(value.overflowing).toBe(true);
  });

  it("does not leak between stores: no global registry, no persistence", () => {
    filled();
    expect(store().size).toBe(0);
    expect(store().toJson()).toBe(`{\n  "format": "${COMMENTS_FORMAT}",\n  "count": 0,\n  "drafts": []\n}\n`);
  });

  it("returns copies, removes by sequence and clears", () => {
    const value = filled();
    (value.list()[0] as { body: string }).body = "mutated";
    expect(value.list()[0]!.body).toBe("  Résumé trop long ?  ");
    expect(value.remove(1)).toBe(true);
    expect(value.remove(1)).toBe(false);
    expect(value.list().map((draft) => draft.seq)).toEqual([2]);
    value.clear();
    expect(value.size).toBe(0);
    expect(value.add({ anchor: "tag-risk", body: "après clear" }).ok && value.list()[0]!.seq).toBe(1);
  });
});

describe("the only draft refusal is structural", () => {
  it("refuses an anchor the document does not declare", () => {
    const result = store().add({ anchor: "ghost", body: "x" });
    expect(result).toEqual({
      ok: false,
      refusal: { code: "COMMENT_ANCHOR_UNKNOWN", path: "/drafts/0/anchor", detail: "ghost is not an anchor of this dossier" },
    });
  });

  it("refuses an anchor id over the id bound", () => {
    const long = "a".repeat(COMMENT_ANCHOR_MAX + 1);
    const result = new CommentStore({ anchors: [long], clock: () => CLOCK }).add({ anchor: long, body: "x" });
    expect(!result.ok && result.refusal.code).toBe("COMMENT_ANCHOR_UNKNOWN");
  });
});

describe("explicit, deterministic exports", () => {
  it("exports JSON with a stable key order, verbatim bodies and a trailing newline", () => {
    expect(filled().toJson()).toBe(`{
  "format": "focus-comments/v1",
  "count": 2,
  "drafts": [
    {
      "seq": 1,
      "anchor": "card-decision",
      "component": "Card",
      "at": "2024-01-01T00:00:00.000Z",
      "body": "  Résumé trop long ?  "
    },
    {
      "seq": 2,
      "anchor": "tag-risk",
      "component": null,
      "at": "2024-01-01T00:00:00.000Z",
      "body": "Deuxième: avec un deux-points"
    }
  ]
}
`);
  });

  it("exports YAML with every string quoted and escaped (P2-9)", () => {
    expect(filled().toYaml()).toBe(`"format": "focus-comments/v1"
"count": 2
"drafts":
  - "seq": 1
    "anchor": "card-decision"
    "component": "Card"
    "at": "2024-01-01T00:00:00.000Z"
    "body": "  Résumé trop long ?  "
  - "seq": 2
    "anchor": "tag-risk"
    "component": null
    "at": "2024-01-01T00:00:00.000Z"
    "body": "Deuxième: avec un deux-points"
`);
  });

  it("round-trips JSON and YAML through an independent parser", async () => {
    const value = filled();
    value.add({ anchor: "tag-risk", body: "true" });
    value.add({ anchor: "tag-risk", body: "- pas une liste" });
    value.add({ anchor: "tag-risk", body: "42" });
    value.add({ anchor: "tag-risk", body: "tab\there\nnewline\r\n" });
    value.add({ anchor: "tag-risk", body: "quote \" backslash \\ contrôle \u0001 fin" });

    const { parse } = (await import("yaml")) as { parse: (text: string) => unknown };
    const fromJson = JSON.parse(value.toJson()) as unknown;
    const fromYaml = parse(value.toYaml()) as unknown;
    expect(fromYaml).toEqual(fromJson);
    // A YAML reader must not turn a body into another type on the way back.
    const drafts = (fromYaml as { drafts: { body: string }[] }).drafts;
    expect(drafts.map((draft) => draft.body)).toEqual([
      "  Résumé trop long ?  ",
      "Deuxième: avec un deux-points",
      "true",
      "- pas une liste",
      "42",
      "tab\there\nnewline\r\n",
      "quote \" backslash \\ contrôle \u0001 fin",
    ]);
  });

  it("pins the snapshot triple when asked", () => {
    const digest = `sha256:${"a".repeat(64)}`;
    const text = filled().toYaml({ id: "sentropic.focus.preact", version: "1.0.0", digest });
    expect(text).toContain('"contractSnapshot":\n  "id": "sentropic.focus.preact"\n  "version": "1.0.0"\n');
    expect(text).toContain(`  "digest": "${digest}"\n`);
    expect(filled().toJson({ id: "sentropic.focus.preact", version: "1.0.0", digest })).toContain(`"contractSnapshot": {`);
  });

  it("is byte-identical across two calls", () => {
    const value = filled();
    expect(value.toJson()).toBe(value.toJson());
    expect(value.toYaml()).toBe(value.toYaml());
  });
});

describe("the YAML emitter quotes and escapes every string", () => {
  it("quotes a string a reader could retype, and a plain one", () => {
    expect(yamlScalar("true")).toBe('"true"');
    expect(yamlScalar("null")).toBe('"null"');
    expect(yamlScalar("42")).toBe('"42"');
    expect(yamlScalar("  padded")).toBe('"  padded"');
    expect(yamlScalar("- item")).toBe('"- item"');
    expect(yamlScalar("line\nbreak")).toBe('"line\\nbreak"');
    expect(yamlScalar('say "hi"')).toBe('"say \\"hi\\""');
    expect(yamlScalar("plain text")).toBe('"plain text"');
    expect(yamlScalar("")).toBe('""');
    expect(yamlScalar(null)).toBe("null");
    expect(yamlScalar(true)).toBe("true");
    expect(yamlScalar(1.5)).toBe("1.5");
  });

  it("escapes control characters as \\u00XX instead of emitting them raw", () => {
    expect(yamlScalar("\u0000\u0001\u001f")).toBe('"\\u0000\\u0001\\u001f"');
    expect(yamlScalar("\u007f\u0085\u2028\u2029\ufeff")).toBe('"\\u007f\\u0085\\u2028\\u2029\\ufeff"');
  });

  it("emits nested objects and arrays with two-space indentation", () => {
    expect(emitYaml({ a: { b: [1, 2] }, c: [] })).toBe('"a":\n  "b":\n    - 1\n    - 2\n"c": []\n');
    expect(emitYaml({ list: [{ k: "v" }] })).toBe('"list":\n  - "k": "v"\n');
  });

  it("quotes every key, whatever it looks like", () => {
    expect(emitYaml({ "not a key": 1 })).toBe('"not a key": 1\n');
    expect(emitYaml({ "9lead": 1 })).toBe('"9lead": 1\n');
    expect(emitYaml({ plain: 1 })).toBe('"plain": 1\n');
  });
});
