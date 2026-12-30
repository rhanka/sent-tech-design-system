// Run after graph and Svelte package builds. Keep temporary consumers in this worktree.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdirSync, symlinkSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { compile } from "svelte/compiler";

const workspace = fileURLToPath(new URL("../../", import.meta.url));
const app = mkdtempSync(join(workspace, "..", ".studio-consumer-"));
try {
  for (const [pkg, cwd] of [["graph", join(workspace, "../graph")], ["design-system-svelte", workspace]]) {
    const dir = join(app, "node_modules/@sentropic", pkg);
    mkdirSync(dir, { recursive: true });
    const tgz = execFileSync("npm", ["pack", "--silent", "--ignore-scripts", "--pack-destination", app],
      { cwd, encoding: "utf8" }).trim();
    execFileSync("tar", ["xzf", join(app, tgz), "--strip-components=1", "-C", dir]);
  }
  const review = "node_modules/@sentropic/design-system-review-core";
  symlinkSync(join(workspace, review), join(app, review), "dir");
  for (const name of ["Button", "OntologyStudio", "StudioNavigator"]) {
    const studio = name !== "Button";
    const pkg = "@sentropic/design-system-svelte" + (studio ? "/ontology-studio" : "");
    const result = await build({
      absWorkingDir: app,
      stdin: { contents: 'export { ' + name + ' } from "' + pkg + '"', resolveDir: app },
      bundle: true, write: false, outdir: "out", format: "esm", platform: "browser", metafile: true,
      loader: { ".svg": "dataurl" },
      plugins: [{ name: "svelte", setup(builder) {
        builder.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
          contents: compile(readFileSync(path, "utf8"), { filename: path, css: "injected" }).js.code,
          loader: "js", resolveDir: dirname(path),
        }));
      } }],
    });
    const inputs = Object.values(result.metafile.outputs).flatMap(o => Object.keys(o.inputs));
    assert(inputs.some(p => p.includes("node_modules/@sentropic/design-system-svelte/dist/")));
    assert.equal(inputs.some(p => p.includes("/ontology-studio/")), studio);
    assert.deepEqual(inputs.filter(p => /pdfjs|rich-text-editor|tiptap|citation-svelte/.test(p)), []);
    if (!studio) assert.deepEqual(inputs.filter(p => /graph\/dist\/(scene|studio)/.test(p)), []);
    if (name === "StudioNavigator") {
      const graph = inputs.filter(path => path.includes("/@sentropic/graph/dist/"));
      assert(graph.some(path => path.endsWith("/studio/navigator/index.js")));
      assert(graph.every(path => path.endsWith("/studio/navigator/index.js")), graph.join("\n"));
    }
    console.log(name, inputs.length, "modules");
  }
  const ssr = join(app, "ssr.mjs");
  await build({
    absWorkingDir: app, outfile: ssr, bundle: true, platform: "node", format: "esm",
    stdin: {
      contents: `
        import { render } from "svelte/server";
        import { StudioNavigator } from "@sentropic/design-system-svelte/ontology-studio";
        export function body(dataSource, locale) {
          const config = { schema: "studio-config/1", entry: "types", types: {}, fields: {}, links: {}, views: [] };
          return render(StudioNavigator, { props: { dataSource, config, locale } }).body;
        }
      `,
      resolveDir: app,
    },
    loader: { ".svg": "dataurl" },
    plugins: [{ name: "svelte-server", setup(builder) {
      builder.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
        contents: compile(readFileSync(path, "utf8"), { filename: path, generate: "server" }).js.code,
        loader: "js", resolveDir: dirname(path),
      }));
    } }],
  });
  const { body } = await import(pathToFileURL(ssr));
  let reads = 0;
  const source = { open() { reads++; throw new Error("Server read"); } };
  assert.match(body(source, "fr"), /st-navigator[\s\S]*Chargement/);
  assert.match(body(source, "en"), /st-navigator[\s\S]*Loading/);
  assert.equal(reads, 0);
} finally {
  rmSync(app, { recursive: true, force: true });
}
