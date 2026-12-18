// Standalone ESM for vanilla hosts. Keep this graph outside browser/ and the Focus kit.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "svelte/compiler";
import { build } from "vite";

const lib = new URL("../../components-svelte/src/lib/", import.meta.url);
const read = (file) => readFileSync(new URL(file, lib), "utf8");
// Shadow DOM scopes these rules. Reuse the actual primitive styles, including
// both focus strategies, without shipping a compiler or a component runtime.
const css = ["Button", "Link", "Divider"].map((name) => {
  const { css } = parse(read(name + ".svelte"), { modern: true });
  return css.content.styles.replaceAll(/:global\(([^)]+)\)/g, "$1");
});
css.push(read("login-screen.css"));

await build({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  envDir: false,
  define: { LOGIN_CSS: JSON.stringify(css.join("\n")) },
  build: {
    target: "es2022",
    emptyOutDir: false,
    lib: { entry: "src/element/dom/login.ts", formats: ["es"], fileName: () => "login.js" }
  }
});
