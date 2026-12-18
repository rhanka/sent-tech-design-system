import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    conditions: ["browser"],
    alias: [{ find: /^@sentropic\/design-system-svelte$/, replacement: new URL("./tests/controls.ts", import.meta.url).pathname }]
  },
  test: { environment: "jsdom" }
});
