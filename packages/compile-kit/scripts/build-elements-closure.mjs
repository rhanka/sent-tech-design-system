// Real Elements browser closure for the private pack (L1b).
// Bundles the same browser entry with the same settings as
// packages/elements/scripts/build-browser.mjs (part 1: the ESM bundle with
// static core plus dynamic lazy engines/themes), but stages it under the
// compile-kit dist tree instead of the elements dist tree: the pack needs
// only the entry plus its hashed chunks, not the shells, dossier kit or
// sri.json the elements script emits afterwards. Fails loudly when the
// entry is missing or the emitted graph changes shape.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

const kitRoot = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const elementsDir = join(kitRoot, "..", "elements");
const stageDir = join(kitRoot, "dist", ".elements-upstream");

const entry = join(elementsDir, "src", "element", "dom", "browser-entry.ts");
if (!existsSync(entry)) throw new Error(`elements browser entry missing: ${entry}`);

function compileSvelte() {
  return svelte({
    compilerOptions: {
      customElement: ({ filename }) => typeof filename === "string" && filename.endsWith("-element.svelte"),
      css: "injected",
    },
  });
}

const result = await build({
  configFile: false,
  root: elementsDir,
  logLevel: "warn",
  plugins: [compileSvelte()],
  build: {
    outDir: stageDir,
    target: "es2022",
    sourcemap: false,
    write: false,
    modulePreload: false,
    rollupOptions: {
      treeshake: false,
      input: entry,
      output: {
        format: "es",
        entryFileNames: "elements.js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});

const chunks = result.output.filter((item) => item.type === "chunk");
const assets = result.output.filter((item) => item.type === "asset");
const bundleEntry = chunks.find((chunk) => chunk.isEntry);
if (bundleEntry === undefined) throw new Error("the elements browser build produced no entry chunk");

// Vite leaves the directory untouched with write: false. Clear old hashed
// chunks before staging so a restored build cannot shadow the current ones.
rmSync(stageDir, { recursive: true, force: true });
mkdirSync(join(stageDir, "chunks"), { recursive: true });
for (const chunk of chunks) {
  const target = chunk.isEntry ? join(stageDir, "elements.js") : join(stageDir, "chunks", chunk.fileName.split("/").pop());
  writeFileSync(target, chunk.code);
}
// Font assets are not staged: under blob: module URLs plus a connect-less
// child the mount cannot resolve them, and the element reports the missing
// base as asset diagnostics instead of refusing the envelope.
for (const asset of assets) {
  if (!asset.fileName.startsWith("assets/")) throw new Error(`unexpected elements asset: ${asset.fileName}`);
}

const names = chunks.map((chunk) => chunk.fileName).sort();
const digest = createHash("sha256").update(names.join("\n")).digest("hex").slice(0, 12);
console.log(`elements closure staged ${String(chunks.length)} chunks + ${String(assets.length)} assets (${digest})`);
