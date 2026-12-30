import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const packages = new URL("../../../", import.meta.url);
const ports = { react: "tsx", preact: "tsx", vue: "vue", angular: "ts" };
const read = path => readFileSync(new URL(path, packages), "utf8");
const svelte = name => read(`components-svelte/src/lib/${name}.svelte`);
const styles = framework => read(`components-${framework}/src/styles.css`);

for (const framework of ["svelte", ...Object.keys(ports)]) {
  test(`${framework} exposes the same brand badge tone and token pair`, () => {
    const source = framework === "svelte" ? svelte("Badge")
      : read(`components-${framework}/src/Badge.${ports[framework]}`);
    assert.match(source, /(?:BadgeTone[^;]+|tone\?[^;]+)["']brand["']/);
    const css = framework === "svelte" ? source : styles(framework);
    const brand = /\.st-badge--brand\s*\{([^}]+)\}/.exec(css)?.[1] ?? "";
    assert.match(brand, /--st-component-badge-brandBackground, var\(--st-semantic-action-primary\)/);
    assert.match(brand, /--st-component-badge-brandText, var\(--st-semantic-action-primaryText, #ffffff\)/);
  });
}

test("a dossier refusal centers across the available width", () => {
  assert.match(svelte("DecisionDossierDiagram"), /\.st-dossierDiagram__refusal\s*\{[^}]*justify-self:\s*stretch/);
});

const svelteActions = ["Alert", "EmptyState", "Modal", "Toast", "Notification",
  "ConfirmDialog", "ChatRequestActions", "SurveyNav"];
for (const name of svelteActions) {
  test(`${name} loads the shared phone action rules`, () => {
    assert.match(svelte(name), /import "\.\/phone-actions\.css";/);
  });
}
for (const [name, css] of [
  ["svelte", read("components-svelte/src/lib/phone-actions.css")],
  ...Object.keys(ports).map(name => [name, styles(name)])
]) {
  test(`${name} selects explicit mobile actions and preserves direction and whole words`, () => {
    assert.match(css, /:dir\(rtl\)[^{]*\{[^}]*flex-direction: row-reverse/);
    assert.match(css, /\.st-phone-action\b/);
    assert.doesNotMatch(css, /:nth-child\(3\)|direction: ltr;\s*(?:flex-wrap|width: 100%|display: grid)/);
    assert.match(css, /min-height: 48px/);
    assert.match(css, /height: auto/);
    assert.match(css, /min-inline-size: min-content/);
    assert.match(css, /overflow-wrap: normal/);
    assert.doesNotMatch(css, /max-height: 48px/);
  });
}
