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
    const selfStarts = source.match(/^\s*startReviewAgent\(\);/gm) ?? [];
    expect(selfStarts).toHaveLength(1);
    expect(source.indexOf("startReviewAgent();")).toBeGreaterThan(guardIndex);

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
    // the bundle must carry no tag-breakout sequence.
    const bundle = readText("dist/agent.js");
    expect(bundle).not.toContain("</script");
    expect(bundle).not.toContain("<script");
    expect(bundle).not.toContain("<!--");
  });

  it("yields no named ESM exports when imported", async () => {
    const namespace = (await import("../dist/agent.js")) as Record<
      string,
      unknown
    >;
    expect(Object.keys(namespace)).toEqual([]);
  });
});
