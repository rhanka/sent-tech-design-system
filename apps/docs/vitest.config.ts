import { svelteTesting } from "@testing-library/svelte/vite";
import { configDefaults, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

// Les îlots Angular chargent le design system entier. Ils passent en premier et
// seuls : sinon ils attendent derrière les compilations Svelte des autres tests.
const islands = "src/lib/framework/{angular-island,dataviz-islands}.test.ts";

export default mergeConfig(viteConfig, {
  plugins: [svelteTesting()],
  test: {
    projects: [
      { extends: true, test: { name: "islands", include: [islands], fileParallelism: false, sequence: { groupOrder: 1 } } },
      { extends: true, test: { name: "unit", exclude: [...configDefaults.exclude, islands], sequence: { groupOrder: 2 } } }
    ],
    // Paquets Angular en compilation partielle : Vitest doit les faire passer
    // par Vite (et donc par le linker) au lieu de les laisser à Node tels quels.
    server: {
      deps: {
        inline: [/[\\/]node_modules[\\/]@angular[\\/](?:common|platform-browser)[\\/]/],
        // Ces dist sont du JavaScript déjà compilé : Node les charge tels quels.
        // Sinon les liens du workspace font passer plus de mille modules par
        // Vite avant le premier test des îlots.
        external: [/[\\/]packages[\\/](?:components-(?:react|vue|preact)|dataviz-(?:react|vue|preact|core)|diagram-(?:canvas|core))[\\/]dist[\\/].*\.js$/]
      }
    }
  }
});
