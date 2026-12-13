/**
 * Offline comment drafts (owner OD3).
 *
 * Drafts live in memory, are indexed by an existing anchor, and leave through
 * an explicit, deterministic JSON or YAML export. Nothing is persisted, nothing
 * is sent: a fresh store is empty and the emitter is a pure function.
 */

import { describe, expect, it } from "vitest";
import { COMMENT_LIMITS, COMMENTS_FORMAT, CommentStore, emitYaml, yamlScalar } from "../src/comments.js";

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

describe("drafts stay in memory (OD3)", () => {
  it("stores a trimmed draft with a monotonic sequence and an injected clock", () => {
    const value = filled();
    expect(value.size).toBe(2);
    expect(value.list()).toEqual([
      { seq: 1, anchor: "card-decision", component: "Card", body: "Résumé trop long ?", at: CLOCK },
      { seq: 2, anchor: "tag-risk", component: null, body: "Deuxième: avec un deux-points", at: CLOCK },
    ]);
  });

  it("does not leak between stores: no global registry, no persistence", () => {
    filled();
    expect(store().size).toBe(0);
    expect(store().toJson()).toBe(`{\n  "format": "${COMMENTS_FORMAT}",\n  "count": 0,\n  "drafts": []\n}\n`);
  });

  it("returns copies, removes by sequence and clears", () => {
    const value = filled();
    (value.list()[0] as { body: string }).body = "mutated";
    expect(value.list()[0]!.body).toBe("Résumé trop long ?");
    expect(value.remove(1)).toBe(true);
    expect(value.remove(1)).toBe(false);
    expect(value.list().map((draft) => draft.seq)).toEqual([2]);
    value.clear();
    expect(value.size).toBe(0);
    expect(value.add({ anchor: "tag-risk", body: "après clear" }).ok && value.list()[0]!.seq).toBe(1);
  });
});

describe("draft refusals are typed", () => {
  it("refuses an anchor the document does not declare", () => {
    const result = store().add({ anchor: "ghost", body: "x" });
    expect(result).toEqual({
      ok: false,
      refusal: { code: "COMMENT_ANCHOR_UNKNOWN", path: "/drafts/0/anchor", detail: "ghost is not an anchor of this dossier" },
    });
  });

  it("refuses an empty body and an oversized body", () => {
    const empty = store().add({ anchor: "tag-risk", body: "   \n  " });
    expect(empty.ok).toBe(false);
    expect(!empty.ok && empty.refusal.code).toBe("COMMENT_BODY_INVALID");
    const long = store().add({ anchor: "tag-risk", body: "x".repeat(COMMENT_LIMITS.body + 1) });
    expect(!long.ok && long.refusal.code).toBe("COMMENT_BODY_INVALID");
  });

  it("refuses beyond the draft count limit", () => {
    const value = store();
    for (let index = 0; index < COMMENT_LIMITS.drafts; index += 1) {
      expect(value.add({ anchor: "tag-risk", body: `draft ${index}` }).ok).toBe(true);
    }
    const overflow = value.add({ anchor: "tag-risk", body: "one too many" });
    expect(!overflow.ok && overflow.refusal.code).toBe("COMMENT_LIMIT_EXCEEDED");
    expect(value.size).toBe(COMMENT_LIMITS.drafts);
  });
});

describe("explicit, deterministic exports", () => {
  it("exports JSON with a stable key order and a trailing newline", () => {
    expect(filled().toJson()).toBe(`{
  "format": "focus-comments/v1",
  "count": 2,
  "drafts": [
    {
      "seq": 1,
      "anchor": "card-decision",
      "component": "Card",
      "at": "2024-01-01T00:00:00.000Z",
      "body": "Résumé trop long ?"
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

  it("exports YAML with the same value, without a dependency", () => {
    expect(filled().toYaml()).toBe(`format: focus-comments/v1
count: 2
drafts:
  - seq: 1
    anchor: card-decision
    component: Card
    at: 2024-01-01T00:00:00.000Z
    body: "Résumé trop long ?"
  - seq: 2
    anchor: tag-risk
    component: null
    at: 2024-01-01T00:00:00.000Z
    body: "Deuxième: avec un deux-points"
`);
  });

  it("pins the snapshot triple when asked", () => {
    const digest = `sha256:${"a".repeat(64)}`;
    const text = filled().toYaml({ id: "sentropic.focus.preact", version: "1.0.0", digest });
    expect(text).toContain("contractSnapshot:\n  id: sentropic.focus.preact\n  version: 1.0.0\n");
    expect(text).toContain(`  digest: ${digest}\n`);
    expect(filled().toJson({ id: "sentropic.focus.preact", version: "1.0.0", digest })).toContain(`"contractSnapshot": {`);
  });

  it("is byte-identical across two calls", () => {
    const value = filled();
    expect(value.toJson()).toBe(value.toJson());
    expect(value.toYaml()).toBe(value.toYaml());
  });
});

describe("the YAML emitter keeps types readable", () => {
  it("quotes every scalar a reader could retype", () => {
    expect(yamlScalar("true")).toBe('"true"');
    expect(yamlScalar("null")).toBe('"null"');
    expect(yamlScalar("42")).toBe('"42"');
    expect(yamlScalar("  padded")).toBe('"  padded"');
    expect(yamlScalar("- item")).toBe('"- item"');
    expect(yamlScalar("line\nbreak")).toBe('"line\\nbreak"');
    expect(yamlScalar('say "hi"')).toBe('"say \\"hi\\""');
    expect(yamlScalar("plain text")).toBe("plain text");
    expect(yamlScalar("")).toBe('""');
    expect(yamlScalar(null)).toBe("null");
    expect(yamlScalar(true)).toBe("true");
    expect(yamlScalar(1.5)).toBe("1.5");
  });

  it("emits nested objects and arrays with two-space indentation", () => {
    expect(emitYaml({ a: { b: [1, 2] }, c: [] })).toBe("a:\n  b:\n    - 1\n    - 2\nc: []\n");
    expect(emitYaml({ list: [{ k: "v" }] })).toBe("list:\n  - k: v\n");
  });

  it("quotes keys that are not plain identifiers", () => {
    expect(emitYaml({ "not a key": 1 })).toBe('"not a key": 1\n');
    expect(emitYaml({ "9lead": 1 })).toBe('"9lead": 1\n');
  });
});
