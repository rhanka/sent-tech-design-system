import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

function readText(relative: string): string {
  return readFileSync(join(packageDir, relative), "utf8");
}

describe("browser agent asset", () => {
  it("exposes the agent as a script asset, never as an ESM import", () => {
    const pkg = JSON.parse(readText("package.json")) as {
      exports: Record<string, unknown>;
    };
    const agent = pkg.exports["./agent"] as Record<string, string>;
    // No `import` condition: the bundle is a classic IIFE, importing it
    // would yield no named exports and a second start would duplicate
    // the agent. `default` documents the script-asset path.
    expect(agent).toBeDefined();
    expect(agent).not.toHaveProperty("import");
    expect(agent["default"]).toBe("./dist/agent.js");
    // The plain `./agent.js` subpath is the same asset file.
    expect(pkg.exports["./agent.js"]).toBe("./dist/agent.js");
    // Types are kept for the `StReviewAgent` global shape only.
    expect(agent["types"]).toBe("./dist/agent.d.ts");
  });

  it("self-starts the IIFE agent exactly once behind the window guard", () => {
    // Source level: a single self-start call, guarded so library/SSR
    // imports (including jsdom-free unit tests) never start an agent.
    const source = readText("src/agent.ts");
    const guardIndex = source.indexOf('typeof window !== "undefined"');
    expect(guardIndex).toBeGreaterThan(-1);
    expect(source).toContain('typeof document !== "undefined"');
    // The single self-start is the evaluation-owned one: it passes the
    // handoff explicitly (P1-1) and is the only start behind the guard.
    const selfStarts = source.match(/createAgent\(\{\}, handoff\)/g) ?? [];
    expect(selfStarts).toHaveLength(1);
    const startIndex = source.search(/createAgent\(\{\}, handoff\)/);
    expect(startIndex).toBeGreaterThan(guardIndex);
    // The public starter delegates with no evaluation state at all (P1-1):
    // no public invocation can reach the token or the early slot.
    const publicStarts = source.match(/createAgent\(options, null\)/g) ?? [];
    expect(publicStarts).toHaveLength(1);
    expect(source).not.toContain("startReviewAgent({ docToken })");
    // 0.3.0: the token is captured once at evaluation time and handed to
    // that single start through the evaluation closure — never through a
    // new exported option, and never through module-scope state a public
    // starter invocation could reach.
    expect(source.match(/captureReaderToken\(document\)/g) ?? []).toHaveLength(1);
    expect(source.indexOf("captureReaderToken(document)")).toBeGreaterThan(guardIndex);
    expect(source.indexOf("const handoff: EvaluationHandoff")).toBeGreaterThan(guardIndex);

    // Bundle level: one `StReviewAgent` global, one window/document
    // guard, the bridge marker, and no ESM export surface.
    const bundle = readText("dist/agent.js");
    expect(bundle).toContain("stp.review/1");
    expect(bundle.match(/var StReviewAgent/g) ?? []).toHaveLength(1);
    expect(bundle.match(/typeof window/g) ?? []).toHaveLength(1);
    expect(bundle.match(/typeof document/g) ?? []).toHaveLength(1);
    expect(bundle).not.toContain("export");
  });

  it("ships bytes safe to inline in a <head> script block", () => {
    // 0.2.2: pages inline dist/agent.js in <head> while the document is
    // still loading (the agent defers its start to DOMContentLoaded), so
    // the bundle must carry no tag-breakout sequence. 0.3.0: the scan is
    // ASCII-case-insensitive — the HTML parser matches `</SCRIPT` too — and
    // the bytes stay pure ASCII with no NUL.
    const bundle = readText("dist/agent.js");
    const folded = bundle.toLowerCase();
    expect(folded).not.toContain("</script");
    expect(folded).not.toContain("<script");
    expect(folded).not.toContain("<!--");
    expect(bundle).not.toContain("\u0000");
    for (const char of bundle) {
      expect(char.charCodeAt(0)).toBeLessThan(0x80);
    }
  });

  it("yields no named ESM exports when imported", async () => {
    const namespace = (await import("../dist/agent.js")) as Record<
      string,
      unknown
    >;
    expect(Object.keys(namespace)).toEqual([]);
  });
});
