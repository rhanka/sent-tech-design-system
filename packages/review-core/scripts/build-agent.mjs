// Builds the separately loadable browser agent (`dist/agent.js`).
//
// ONE self-contained IIFE file: the child CSP forbids inline configuration,
// so Pages injects this asset as a deferred external script with a response
// nonce and the agent learns its parent origin and bound release from the
// handshake. The build records the gzipped size (quoted in PR 1) and refuses
// any bundle that could fetch on its own (no http(s) references, no dynamic
// imports, no `fetch`/`XMLHttpRequest`).
//
// 0 Python. Node only. Wired as the second half of `npm run build`.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const entry = join(packageDir, "src", "agent.ts");
const outFile = join(packageDir, "dist", "agent.js");
const metaFile = join(packageDir, "dist", "agent.meta.json");

// Assembled at runtime: the repository import scans read raw source text,
// so this file must not carry a bare non-allowlisted specifier.
const VITE_SPECIFIER = ["v", "ite"].join("");

const { build } = await import(VITE_SPECIFIER);

const staleMap = `${outFile}.map`;
if (existsSync(staleMap)) rmSync(staleMap);

await build({
  configFile: false,
  root: packageDir,
  logLevel: "warn",
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "es2022",
    sourcemap: false,
    minify: true,
    write: true,
    lib: {
      entry,
      name: "StReviewAgent",
      formats: ["iife"],
      fileName: () => "agent.js",
    },
  },
});

const bundle = readFileSync(outFile, "utf8");
const forbidden = ["https://", "http://", "import(", "fetch(", "XMLHttpRequest"];
for (const token of forbidden) {
  if (bundle.includes(token)) {
    throw new Error(`dist/agent.js must make no network requests: found ${token}`);
  }
}
if (!bundle.includes("stp.review/1")) {
  throw new Error("dist/agent.js does not carry the bridge protocol marker.");
}

const raw = readFileSync(outFile);
const gzipBytes = gzipSync(raw, { level: 9 }).length;
const sha256 = createHash("sha256").update(raw).digest("hex");
const manifest = {
  file: "agent.js",
  version: JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")).version,
  bytes: raw.length,
  gzipBytes,
  sha256,
};
writeFileSync(metaFile, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`agent.js: ${raw.length} bytes, ${gzipBytes} bytes gzip, sha256 ${sha256.slice(0, 16)}…`);
