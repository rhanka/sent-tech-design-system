// Vendor the pinned renderer bytes for the private pack (L1b).
// Prefers the workspace node_modules after install; otherwise fetches the
// exact lockfile-resolved tarballs and verifies integrity. Writes the five
// ESM inputs under dist/.runtime (gitignored, never a public asset).

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const repo = join(root, "..", "..");
const outDir = join(root, "dist", ".runtime");

const WANTED = [
  { file: "preact.js", inner: "package/dist/preact.mjs", tarball: "node_modules/preact" },
  { file: "preact-hooks.js", inner: "package/hooks/dist/hooks.module.js", tarball: "node_modules/preact" },
  { file: "jsx-runtime.js", inner: "package/jsx-runtime/dist/jsxRuntime.mjs", tarball: "node_modules/preact" },
  { file: "signals-core.js", inner: "package/dist/signals-core.mjs", tarball: "node_modules/@preact/signals-core" },
  { file: "signals.js", inner: "package/dist/signals.mjs", tarball: "node_modules/@preact/signals" },
  { file: "htm.js", inner: "package/dist/htm.mjs", tarball: "node_modules/htm" },
];

const DIRECT = {
  "preact.js": "node_modules/preact/dist/preact.mjs",
  "preact-hooks.js": "node_modules/preact/hooks/dist/hooks.module.js",
  "jsx-runtime.js": "node_modules/preact/jsx-runtime/dist/jsxRuntime.mjs",
  "signals-core.js": "node_modules/@preact/signals-core/dist/signals-core.mjs",
  "signals.js": "node_modules/@preact/signals/dist/signals.mjs",
  "htm.js": "node_modules/htm/dist/htm.mjs",
};

function lockEntry(name) {
  const lock = JSON.parse(readFileSync(join(repo, "package-lock.json"), "utf8"));
  const entry = lock.packages[name];
  if (!entry?.resolved || !entry?.integrity) throw new Error(`no lock entry for ${name}`);
  return entry;
}

async function fetchVerified(url, integrity) {
  const dash = integrity.indexOf("-");
  const algo = integrity.slice(0, dash);
  const expected = integrity.slice(dash + 1);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`fetch ${url}: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const digest = createHash(algo).update(bytes).digest("base64");
  if (digest !== expected) throw new Error(`integrity mismatch for ${url}`);
  return bytes;
}

mkdirSync(outDir, { recursive: true });
for (const { file, inner, tarball } of WANTED) {
  const direct = join(repo, DIRECT[file]);
  if (existsSync(direct)) {
    writeFileSync(join(outDir, file), readFileSync(direct));
    console.log(`runtime ${file} from workspace install`);
    continue;
  }
  const entry = lockEntry(tarball);
  const bytes = await fetchVerified(entry.resolved, entry.integrity);
  const stage = join(tmpdir(), `ckrt-${Date.now()}-${file.replace(/[^a-z]+/g, "")}`);
  mkdirSync(stage, { recursive: true });
  writeFileSync(join(stage, "pack.tgz"), bytes);
  execFileSync("tar", ["-xzf", join(stage, "pack.tgz"), "-C", stage]);
  writeFileSync(join(outDir, file), readFileSync(join(stage, inner)));
  console.log(`runtime ${file} fetched ${entry.resolved}`);
}
