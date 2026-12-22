import preact from "@preact/preset-vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

const test = { environment: "jsdom", testTimeout: 20000 };

export default defineConfig({
  test: {
    projects: [
      {
        // Preact leg. The React aliases of the preset stay off: nothing in this
        // package may reach `preact/compat` through a `react` specifier (decision K3).
        plugins: [preact({ reactAliasesEnabled: false })],
        test: { ...test, name: "preact", include: ["src/**/*.test.{ts,tsx}", "tests/diagram/figure.test.tsx", "tests/diagram/ssr.test.tsx"] },
      },
      {
        // The Svelte baseline mounted beside the port. On its own, because the
        // client build of Svelte needs the `browser` condition, under which
        // `preact` would resolve to a second copy for `@testing-library/preact`.
        plugins: [preact({ reactAliasesEnabled: false }), svelte({ configFile: false })],
        resolve: { conditions: ["browser"] },
        ssr: { noExternal: ["@lucide/svelte"] },
        test: { ...test, name: "svelte-parity", include: ["tests/diagram/parity.test.tsx", "tests/diagram/standalone.test.tsx"] },
      },
    ],
  },
});
