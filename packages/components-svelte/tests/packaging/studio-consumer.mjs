// Smoke-test the locally packed @sentropic/graph and
// @sentropic/design-system-svelte tarballs in a fresh consumer under D/tmp.
// Fails if any forbidden dependency enters Studio's base bundle, if any
// graph/svelte module resolves through a shared symlink outside the consumer,
// or if rendering the three views issues any network request.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { compile } from "svelte/compiler";

const pkgDir = fileURLToPath(new URL("../../", import.meta.url));
const worktreeRoot = resolve(pkgDir, "../..");
const packDir = resolve(
  process.argv[2] ??
    process.env.STUDIO_PACK_DIR ??
    join(worktreeRoot, "tmp/studio-packs/first"),
);

const archives = [
  ["graph", join(packDir, "sentropic-graph-0.6.0.tgz")],
  ["design-system-svelte", join(packDir, "sentropic-design-system-svelte-0.79.0.tgz")],
];

for (const [, archive] of archives) {
  assert(existsSync(archive), `Missing archive: ${archive}`);
}

const tmpRoot = join(worktreeRoot, "tmp");
mkdirSync(tmpRoot, { recursive: true });
const app = mkdtempSync(join(tmpRoot, "studio-consumer-"));
const appReal = realpathSync(app);

const forbiddenPattern = /pdfjs|rich-text-editor|tiptap|citation-svelte|cited-source-viewer/i;
const foreignPkgPattern = /[/\\]packages[/\\](graph|components-svelte)([/\\]|$)/;

function realInputPath(input) {
  const full = isAbsolute(input) ? input : resolve(app, input);
  return existsSync(full) ? realpathSync(full) : null;
}

function assertIsolatedInputs(metafile, label) {
  const inputs = Object.keys(metafile.inputs);
  const graphHits = [];
  const svelteHits = [];
  const foreignSharedHits = [];

  for (const input of inputs) {
    if (input.startsWith("<") || input.includes("node:builtin")) continue;
    assert(!forbiddenPattern.test(input), `${label}: forbidden module in base bundle: ${input}`);
    const real = realInputPath(input);
    if (!real) continue;
    assert(!forbiddenPattern.test(real), `${label}: forbidden real path in base bundle: ${real}`);

    const inApp = real.startsWith(appReal + "/");
    if (!inApp && foreignPkgPattern.test(real)) {
      foreignSharedHits.push(real);
    }
    if (real.startsWith(join(appReal, "node_modules/@sentropic/graph") + "/")) {
      graphHits.push(real);
    }
    if (real.startsWith(join(appReal, "node_modules/@sentropic/design-system-svelte") + "/")) {
      svelteHits.push(real);
    }
  }

  assert.deepEqual(
    foreignSharedHits,
    [],
    `${label}: resolved graph/components-svelte outside extracted consumer:\n${foreignSharedHits.join("\n")}`,
  );
  assert(
    svelteHits.some((p) => p.includes("/dist/ontology-studio/")),
    `${label}: expected @sentropic/design-system-svelte/dist/ontology-studio/ in bundle`,
  );
  assert(
    graphHits.some((p) => p.includes("/dist/studio/")),
    `${label}: expected @sentropic/graph/dist/studio/ in bundle`,
  );
  assert(
    graphHits.some((p) => p.includes("/dist/studio/canvas.js")),
    `${label}: expected @sentropic/graph/dist/studio/canvas.js in bundle`,
  );
  return { total: inputs.length, graphCount: graphHits.length, svelteCount: svelteHits.length, graphHits };
}

try {
  for (const [name, archive] of archives) {
    const dir = join(app, "node_modules/@sentropic", name);
    mkdirSync(dir, { recursive: true });
    execFileSync("tar", ["xzf", archive, "--strip-components=1", "-C", dir]);
    assert(
      realpathSync(dir).startsWith(appReal + "/"),
      `Extracted package escaped consumer directory: ${dir}`,
    );
  }

  for (const rel of [
    "node_modules/@sentropic/graph/dist/worker.js",
    "node_modules/@sentropic/graph/dist/layout-client.js",
    "node_modules/@sentropic/graph/dist/scene/index.js",
    "node_modules/@sentropic/graph/dist/studio/index.js",
    "node_modules/@sentropic/graph/dist/studio/canvas.js",
    "node_modules/@sentropic/graph/src/studio/studio.css",
    "node_modules/@sentropic/design-system-svelte/dist/ontology-studio/index.js",
  ]) {
    assert(existsSync(join(app, rel)), `Missing packaged file: ${rel}`);
  }

  // 1. Browser bundle of the named subpath (checks loaded paths, CSS and forbidden deps).
  const browserBuild = await build({
    absWorkingDir: app,
    stdin: {
      contents: `
        export { OntologyStudio } from "@sentropic/design-system-svelte/ontology-studio";
      `,
      resolveDir: app,
      sourcefile: "entry.js",
    },
    bundle: true,
    write: false,
    outdir: "out",
    format: "esm",
    platform: "browser",
    metafile: true,
    loader: { ".svg": "dataurl" },
    plugins: [
      {
        name: "svelte-client",
        setup(builder) {
          builder.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
            contents: compile(readFileSync(path, "utf8"), { filename: path, css: "injected" }).js.code,
            loader: "js",
            resolveDir: dirname(path),
          }));
        },
      },
    ],
  });

  const browserStats = assertIsolatedInputs(browserBuild.metafile, "browser");
  assert(
    browserStats.graphHits.some((p) => p.endsWith("/src/studio/studio.css")),
    "browser: expected @sentropic/graph/src/studio/studio.css in bundle",
  );
  const cssOutputs = browserBuild.outputFiles.filter((f) => f.path.endsWith(".css"));
  assert(cssOutputs.length > 0, "browser: expected emitted CSS output");
  const cssText = cssOutputs.map((f) => f.text).join("\n");
  assert(cssText.includes(".st-studio"), "browser: emitted CSS missing .st-studio");
  assert(cssText.includes(".st-studio__host"), "browser: emitted CSS missing .st-studio__host");

  // 2. SSR render and controller smoke test with network disabled.
  const ssrBuild = await build({
    absWorkingDir: app,
    stdin: {
      contents: `
        import { render } from "svelte/server";
        export { createStudio } from "@sentropic/graph/studio";
        export { buildWindowScene } from "@sentropic/graph/scene";
        import { OntologyStudio } from "@sentropic/design-system-svelte/ontology-studio";
        export const show = (props) => render(OntologyStudio, { props }).body;
      `,
      resolveDir: app,
      sourcefile: "ssr-entry.js",
    },
    bundle: true,
    write: false,
    outdir: "ssr-out",
    format: "esm",
    platform: "node",
    metafile: true,
    loader: { ".css": "empty", ".svg": "dataurl" },
    plugins: [
      {
        name: "svelte-server",
        setup(builder) {
          builder.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
            contents: compile(readFileSync(path, "utf8"), { filename: path, generate: "server" }).js.code,
            loader: "js",
            resolveDir: dirname(path),
          }));
        },
      },
    ],
  });

  const ssrStats = assertIsolatedInputs(ssrBuild.metafile, "ssr");
  assert(
    ssrStats.graphHits.some((p) => p.includes("/dist/scene/")),
    "ssr: expected @sentropic/graph/dist/scene/ in bundle",
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("unexpected request");
  };
  try {
    const jsOutput = ssrBuild.outputFiles.find((f) => f.path.endsWith(".js"));
    assert(jsOutput, "ssr: missing JS output");
    const { show, createStudio, buildWindowScene } = await import(
      "data:text/javascript;base64," + Buffer.from(jsOutput.contents).toString("base64")
    );
    assert.equal(typeof buildWindowScene, "function");

    const dataset = {
      id: "demo",
      label: "Atelier",
      revision: "1",
      graph: {
        nodes: [
          { id: "a", label: "Bouton", type: "Component", x: 0, y: 0, attributes: { size: "compact" } },
          { id: "b", label: "Taille", type: "Prop", x: 60, y: 20 },
        ],
        links: [{ source: "a", target: "b", relation: "expose" }],
      },
    };

    for (const activeView of ["workspace", "answer", "reconciliation"]) {
      const html = show({
        dataset,
        embedded: true,
        locale: "fr",
        state: {
          activeView,
          focusId: "a",
          selection: { types: [], communities: [], entities: ["a"] },
        },
      });
      assert(html.includes('data-view="' + activeView + '"'), `missing data-view=${activeView}`);
      assert(html.includes("Atelier"), `missing label on ${activeView}`);
      if (activeView === "workspace") {
        for (const s of ["Bouton", "Taille", "expose", "st-studio__host"]) {
          assert(html.includes(s), `workspace missing ${s}`);
        }
      }
      if (activeView === "answer") {
        assert(html.includes("Index indisponible"), "answer missing Index indisponible");
      }
      if (activeView === "reconciliation") {
        assert(
          html.includes("Liste de candidats indisponible"),
          "reconciliation missing Liste de candidats indisponible",
        );
      }
    }

    const c = createStudio({
      dataset: {
        ...dataset,
        queue: { total: 1, items: [{ rowId: "pair", leftId: "a", rightId: "b", score: 0.9 }] },
        search: async (q) => ({ results: [{ id: "a", label: "Bouton", excerpt: q }] }),
      },
    });
    try {
      c.dispatch({ type: "view", value: "reconciliation" });
      assert.equal(c.model.comparison.active.rowId, "pair");
      assert.equal(c.model.decision.submit, null);
      c.dispatch({ type: "view", value: "answer" });
      c.dispatch({ type: "question", value: "Quelle taille ?" });
      c.dispatch({ type: "search" });
      await Promise.resolve();
      const hit = c.model.answer.results[0];
      assert.equal(hit.excerpt, "Quelle taille ?");
      c.dispatch({ type: "open", value: hit.id });
      assert.equal(c.model.state.activeView, "workspace");
      assert.equal(c.model.state.focusId, "a");
    } finally {
      c.destroy();
    }
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Record any external @sentropic packages resolved from outside the consumer.
  const externalSentropic = new Set();
  for (const input of Object.keys(browserBuild.metafile.inputs)) {
    const real = realInputPath(input);
    if (!real || real.startsWith(appReal + "/")) continue;
    const match = real.match(/packages[/\\]([^/\\]+)/);
    if (match) externalSentropic.add(match[1]);
  }

  console.log(
    `studio-consumer OK: browser=${browserStats.total} modules (graph=${browserStats.graphCount}, svelte=${browserStats.svelteCount}, css=${cssText.length}B), ssr=${ssrStats.total} modules, views=workspace/answer/reconciliation, foreign_graph_or_svelte=0, other_workspace_deps=[${[...externalSentropic].sort().join(",")}]`,
  );
} finally {
  rmSync(app, { recursive: true, force: true });
}
