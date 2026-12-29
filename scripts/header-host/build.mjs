import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { compile, compileModule } from "svelte/compiler";
import { compileScript, parse, registerTS } from "@vue/compiler-sfc";

const require = createRequire(import.meta.url);
registerTS(() => require("typescript"));
const dir = import.meta.dirname;
const source = (name, file) => `../../packages/components-${name}/src/${name === "svelte" ? "lib/" : ""}${file}`;

function jsxEntry(name) {
  const react = name === "react";
  return `
    import { ${react ? "createElement as h" : "h, render"} } from "${name}";
    ${react ? 'import { createRoot } from "react-dom/client"; import { flushSync } from "react-dom";' : ""}
    import { Header } from "${source(name, "Header.tsx")}";
    import { hostReady } from "${source(name, "host-bridge.ts")}";
    import { start, links } from "./fixture.js";
    start((target, initial) => {
      const opts = { ...initial };
      ${react ? "const root = createRoot(target);" : ""}
      const draw = () => {
        const actions = opts.content === "all" ? [
          h("input", { key: "field", "aria-label": "Page field", placeholder: "Find in guide" }),
          h("button", { key: "button", type: "button", "data-open-dialog": "" }, "Settings")
        ] : opts.content === "empty-action" ? false : undefined;
        const children = opts.content === "children" ? h("input", { "aria-label": "Page field" }) : undefined;
        const header = opts.hidden ? null : h(Header, {
          key: opts.key,
          id: opts.id, brand: "DS", title: "Field guide", sticky: opts.sticky, hostMode: opts.hostMode,
          navigation: opts.content === "all" ? links.map(label => ({ label, href: "#section-1" })) : [],
          account: opts.content === "account" ? { name: "Editor" } : undefined, actions
        }, children);
        ${react ? "flushSync(() => root.render(header));" : "render(header, target);"}
      };
      draw();
      return {
        update(props) { Object.assign(opts, props); draw(); },
        destroy() { ${react ? "root.unmount();" : "render(null, target);"} }
      };
    }, hostReady);
  `;
}

const entries = {
  svelte: 'import "./svelte-entry.svelte.js";',
  react: jsxEntry("react"),
  preact: jsxEntry("preact"),
  vue: `
    import { createApp, h, reactive } from "vue";
    import Header from "${source("vue", "Header.vue")}";
    import { hostReady } from "${source("vue", "host-bridge.ts")}";
    import { start, links } from "./fixture.js";
    start((target, initial) => {
      const opts = reactive({ ...initial });
      const app = createApp(() => {
        const slots = {};
        if (opts.content === "all") slots.actions = () => [
          h("input", { "aria-label": "Page field", placeholder: "Find in guide" }),
          h("button", { type: "button", "data-open-dialog": "" }, "Settings")
        ];
        if (opts.content === "empty-action") slots.actions = () => [];
        if (opts.content === "children") slots.default = () => h("input", { "aria-label": "Page field" });
        return opts.hidden ? null : h(Header, {
          key: opts.key,
          id: opts.id, brand: "DS", title: "Field guide", sticky: opts.sticky, hostMode: opts.hostMode,
          navigation: opts.content === "all" ? links.map(label => ({ label, href: "#section-1" })) : [],
          account: opts.content === "account" ? { name: "Editor" } : undefined
        }, slots);
      });
      app.mount(target);
      return { update(props) { Object.assign(opts, props); }, destroy() { app.unmount(); } };
    }, hostReady);
  `,
  angular: 'import "./angular.ts";',
};

export async function buildFixture(name) {
  const result = await build({
    stdin: { resolveDir: dir, contents: entries[name], loader: "js" },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    jsxImportSource: name === "preact" ? "preact" : "react",
    conditions: ["browser", "svelte"],
    define: { "process.env.NODE_ENV": '"production"' },
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
    loader: { ".css": "empty" },
    alias: name === "vue" && process.env.HEADER_VUE_RUNTIME ? { vue: resolve(process.env.HEADER_VUE_RUNTIME) } : {},
    plugins: [{
      name: "framework fixtures",
      setup(plugin) {
        plugin.onResolve({ filter: /\?copy$/ }, (args) => ({
          path: resolve(args.resolveDir, args.path.replace(/\?copy$/, "")),
          namespace: "copy",
        }));
        plugin.onResolve({ filter: /(?:Header\.svelte|header-host\.js|host-bridge\.js)$/ }, (args) => {
          if (args.namespace !== "copy") return;
          return { path: resolve(args.resolveDir, args.path.replace(/\.js$/, ".ts")), namespace: "copy" };
        });
        plugin.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
          contents: compile(readFileSync(path, "utf8"), { filename: path, css: "injected" }).js.code,
          resolveDir: resolve(path, ".."),
        }));
        plugin.onLoad({ filter: /\.ts$/, namespace: "copy" }, ({ path }) => ({
          contents: readFileSync(path, "utf8"), loader: "ts", resolveDir: resolve(path, ".."),
        }));
        plugin.onLoad({ filter: /\.vue$/ }, ({ path }) => {
          const { descriptor } = parse(readFileSync(path, "utf8"), { filename: path });
          const { content } = compileScript(descriptor, {
            id: path, inlineTemplate: true,
            fs: { fileExists: (file) => { try { readFileSync(file); return true; } catch { return false; } },
              readFile: (file) => readFileSync(file, "utf8") },
          });
          return { contents: content, loader: "ts" };
        });
        plugin.onLoad({ filter: /\.svelte\.js$/ }, ({ path }) => ({
          contents: compileModule(readFileSync(path, "utf8"), { filename: path }).js.code,
        }));
      },
    }],
  });
  return result.outputFiles[0].text;
}
