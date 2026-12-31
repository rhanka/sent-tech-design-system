import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const packages = new URL("../../../", import.meta.url);
const ports = { react: "tsx", preact: "tsx", vue: "vue", angular: "ts" };
const read = path => readFileSync(new URL(path, packages), "utf8");
const svelte = name => read(`components-svelte/src/lib/${name}.svelte`);
const styles = framework => read(`components-${framework}/src/styles.css`);
const phoneMedia = css => Array.from(
  css.matchAll(/^([ \t]*)@media \(width < 600px\) \{([\s\S]*?)^\1\}/gm),
  match => match[2]
).join("\n");

for (const framework of ["svelte", ...Object.keys(ports)]) {
  const phone = phoneMedia(framework === "svelte" ? svelte("Notification") : styles(framework));

  test(`${framework} should reserve side padding when a phone notification has a close button`, () => {
    assert.match(phone, /\.st-notification:has\(\.st-notification__close\) \.st-notification__content\s*\{\s*padding-inline: 2\.75rem;/);
  });

  test(`${framework} should give the phone notification close button a 44 by 44 pixel target`, () => {
    assert.match(phone, /\.st-notification__close\s*\{\s*width: 44px;\s*height: 44px;/);
  });
}

test("ChatRequestActions should size direct host buttons on a phone", () => {
  const css = read("components-svelte/src/lib/phone-actions.css");
  const phone = phoneMedia(css);
  const hostButton = String.raw`:where\(\.st-chatRequest__actions\) > button`;

  assert.match(phone, new RegExp(String.raw`\.st-phone-actions\):has\(\s*> :is\([^\n]*${hostButton}\)\s*\):not\(`));
  assert.match(phone, new RegExp(String.raw`:has\(> :not\(:is\([^\n]*${hostButton}\)\)`));
  assert.match(phone, new RegExp(String.raw`:nth-child\(3 of :is\([^\n]*${hostButton}\)\)`));
  assert.match(phone, new RegExp(String.raw`& > :is\([^\n]*${hostButton}\)\s*\{[^}]*flex: 1 0 44px;[^}]*min-height: 48px;`));
});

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
