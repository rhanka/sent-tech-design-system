// Run after graph and Svelte package builds. Keep temporary consumers in this worktree.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdirSync, symlinkSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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
  for (const studio of [false, true]) {
    const name = studio ? "OntologyStudio" : "Button";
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
    console.log(name, inputs.length, "modules");
  }
} finally {
  rmSync(app, { recursive: true, force: true });
}
