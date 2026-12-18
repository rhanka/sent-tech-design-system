import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  envDir: false,
  plugins: [svelte(), {
    name: "test-shipped-viewer", enforce: "pre",
    transform(code, id) {
      if (/\/tests\/(viewer-frame\.dom|body-registry|pdf-geometry)\.spec\.ts$/.test(id))
        return code.replaceAll(/("(?:\.\.\/)?)src\//g, "$1dist/").replaceAll(/\.csv\b/g, ".st-csv");
    }
  }],
  resolve: {
    conditions: ["browser"],
    alias: [{ find: /^@sentropic\/design-system-svelte$/, replacement: new URL("./tests/controls.ts", import.meta.url).pathname }]
  },
  test: { environment: "jsdom" }
});
