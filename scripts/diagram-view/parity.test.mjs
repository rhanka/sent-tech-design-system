import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { rewriteSpecifiers } from "../../packages/components-preact/scripts/emit-react.mjs";

const read = file => readFileSync(new URL("../../packages/" + file, import.meta.url), "utf8");
const standard = ["svelte", "react", "vue", "angular"];
const frameworks = [...standard, "preact"];

test("the five public opt-in entries share one DiagramView contract", () => {
  for (const name of frameworks) {
    const pkg = "components-" + name;
    const entry = JSON.parse(read(pkg + "/package.json")).exports["./diagram-view"];
    assert.equal(entry.types, "./dist/diagram-view/index.d.ts");
    assert.equal(entry.import, "./dist/diagram-view/index.js");
    const src = pkg + (name === "svelte" ? "/src/lib/" : "/src/");
    const barrel = read(src + "diagram-view/index.ts");
    assert.match(barrel, /export \{ DiagramView[ ,}]/);
    assert.match(barrel, /DiagramViewProps/);
    for (const type of ["ViewEditingCapability", "ViewBinding", "ViewSnapshot", "EditorExitReason"])
      assert.match(barrel, new RegExp("export type \\{[^}]*\\b" + type + "\\b"));
    assert.doesNotMatch(read(src + "index.ts"), /\/diagram-view|\/DiagramView\.js/);
  }
  // The versioned component index has four native cells. Preact tracks
  // the same component in its JSX coverage manifest.
  const row = JSON.parse(read("component-index/generated/entries/diagram-view.json"));
  assert.deepEqual(row.frameworks, standard);
  const { frameworks: contracts } = JSON.parse(read("component-index/generated/contracts/diagram-view.json"));
  for (const name of standard) {
    assert.deepEqual(contracts[name].events.map(e => e.name),
      ["onCollapsedChange", "onDone", "onEditorError", "onNavigate", "onSelect", "onSnapshot"]);
    assert.ok(contracts[name].props.properties.editing);
    assert.deepEqual(Object.keys(contracts[name].props.properties), Object.keys(contracts.svelte.props.properties));
  }
  const preact = JSON.parse(read("components-preact/coverage-manifest.json")).modules;
  const module = preact.find(m => m.module === "DiagramView");
  assert.equal(module.subpath, "./diagram-view");
  assert.deepEqual(module.lazyModules, ["src/diagram-view/Tools.tsx"]);
});

test("both JSX packages bind the same props, controls and handlers", () => {
  const emitted = rewriteSpecifiers(read("components-preact/src/DiagramView.tsx"), "DiagramView.tsx").text;
  const react = read("components-react/src/DiagramView.tsx");
  const component = code => code.slice(code.indexOf("  const props: Record<string, unknown>"));
  assert.equal(component(emitted), component(react));
  const tools = "diagram-view/Tools.tsx";
  assert.equal(rewriteSpecifiers(read("components-preact/src/" + tools), tools).text,
    read("components-react/src/" + tools));
});
