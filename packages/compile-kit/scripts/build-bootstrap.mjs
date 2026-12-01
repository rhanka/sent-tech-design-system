// Two-variant bootstrap bundle (L1b). The opaque child bootstrap must stay
// free of test introspection in production: this step bundles
// src/frame-bootstrap.ts self-contained (frame.js and session.js inlined, no
// runtime imports) twice — dist/frame-bootstrap.js with __CK_TEST_HOOKS__
// false (the inspect-* handlers tree-shake away to zero bytes) and
// dist/frame-bootstrap-test.js with the flag true for the harness. The
// preview servers serve the test bytes at the same /dist/frame-bootstrap.js
// path only when the harness opts into test hooks. Fails loudly when the
// production bundle still mentions inspect-*.

import { writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");

const { buildSync } = await import("esbuild");

function bundle(testHooks) {
  const out = buildSync({
    entryPoints: [join(root, "src", "frame-bootstrap.ts")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    external: [],
    sourcemap: false,
    write: false,
    define: { __CK_TEST_HOOKS__: testHooks ? "true" : "false" },
    logLevel: "warning",
  });
  if (out.outputFiles === undefined || out.outputFiles.length !== 1 || out.outputFiles[0] === undefined) {
    throw new Error("bootstrap bundle produced no output");
  }
  return out.outputFiles[0].text.replace(/\/\/# sourceMappingURL=.*$/gm, "").trimEnd() + "\n";
}

const production = bundle(false);
if (production.includes("inspect-")) throw new Error("production bootstrap still carries test introspection");
const test = bundle(true);
if (!test.includes("inspect-query")) throw new Error("test bootstrap misses test introspection");

writeFileSync(join(dist, "frame-bootstrap.js"), production);
writeFileSync(join(dist, "frame-bootstrap-test.js"), test);
console.log(`bootstrap bundled ${production.length}o prod / ${test.length}o test`);

// Drop the tsc sidecars of the overwritten module: the shipped bootstrap is
// the bundle above, and no consumer typechecks against its declarations.
const { rmSync } = await import("node:fs");
for (const sidecar of ["frame-bootstrap.js.map", "frame-bootstrap.d.ts", "frame-bootstrap.d.ts.map"]) {
  rmSync(join(dist, sidecar), { force: true });
}
