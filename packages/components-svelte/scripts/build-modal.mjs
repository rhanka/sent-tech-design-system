// A browser entry for consumers without a Svelte compiler, runtime or CSS pipeline.
import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { fileURLToPath } from "node:url";

await build({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  envDir: false,
  publicDir: false,
  plugins: [svelte({ configFile: false, emitCss: false })],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "dist/browser",
    emptyOutDir: false,
    rolldownOptions: { output: { minify: true } },
    lib: { entry: "src/lib/modal-mount.ts", formats: ["es"], fileName: () => "modal-dom.js" },
  },
});
