import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import preact from "@preact/preset-vite";
import { defineConfig } from "vitest/config";

const here = fileURLToPath(new URL(".", import.meta.url));
const worktreeRoot = resolve(here, "../..");
const graphSrc = resolve(worktreeRoot, "packages/graph/src");
const nodeModulesReal = realpathSync(resolve(worktreeRoot, "node_modules"));

export default defineConfig({
  cacheDir: resolve(worktreeRoot, "tmp/vite-studio-cache"),
  plugins: [preact({ reactAliasesEnabled: false })],
  server: {
    fs: {
      allow: [worktreeRoot, nodeModulesReal],
    },
  },
  resolve: {
    alias: [
      { find: /^@sentropic\/graph\/studio\/canvas$/, replacement: resolve(graphSrc, "studio/canvas/mount.js") },
      { find: /^@sentropic\/graph\/studio\.css$/, replacement: resolve(graphSrc, "studio/studio.css") },
      { find: /^@sentropic\/graph\/studio$/, replacement: resolve(graphSrc, "studio/index.ts") },
      { find: /^@sentropic\/graph\/scene$/, replacement: resolve(graphSrc, "scene/index.ts") },
      { find: /^@sentropic\/graph\/layout-client$/, replacement: resolve(graphSrc, "layout-client.ts") },
      { find: /^@sentropic\/graph$/, replacement: resolve(graphSrc, "index.ts") },
    ],
  },
  test: {
    environment: "jsdom",
    testTimeout: 20000,
    include: ["src/ontology-studio/**/*.test.{ts,tsx}"],
  },
});
