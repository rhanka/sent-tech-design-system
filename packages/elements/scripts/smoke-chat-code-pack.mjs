// Pack the Elements tarball, then import the packed chat-code entry twice from
// a clean directory: once as published, once more as a second module instance.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "chat-code-pack-"));
try {
  // --ignore-scripts: the build ran already; prepack only re-checks the explorer bundle.
  const [{ filename, files }] = JSON.parse(execFileSync("npm",
    ["pack", "--json", "--ignore-scripts", "--pack-destination", work], { cwd: root, encoding: "utf8" }));
  const paths = new Set(files.map((file) => file.path));
  for (const file of ["dist/chat-code.js", "dist/chat-code.d.ts", "dist/chat-code.css",
    "dist/chat-code/elements/src/element/dom/chat-code.d.ts"]) assert(paths.has(file), "tarball misses " + file);
  execFileSync("tar", ["-xzf", join(work, filename), "-C", work]);
  const pkg = JSON.parse(readFileSync(join(work, "package/package.json"), "utf8"));
  assert.equal(pkg.exports["./chat-code.css"], "./dist/chat-code.css");
  const entry = pathToFileURL(join(work, "package", pkg.exports["./chat-code"].import)).href;
  for (const url of [entry, entry + "?again"]) {
    const module = await import(url);
    assert(Object.keys(module.chatCodeElements).includes("st-chat-tool-call"));
  }
  console.log(`ok - packed ${filename} and imported chat-code twice`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
