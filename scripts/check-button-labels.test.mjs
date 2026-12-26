import assert from "node:assert/strict";
import test from "node:test";
import { auditButtonLabels, buttonLabels, labelViolation, maxButtonLabelLength } from "./check-button-labels.mjs";

const labels = (file, source) => buttonLabels(file, source).map(entry => entry.label);

test("reads Svelte slots, locale alternatives and neighboring inline text", () => {
  const source = `<script lang="ts">
    const copy = { fr: { action: "Supprimer le fichier" }, en: { action: "Delete the file" } } as const;
    const text = () => copy[locale];
  </script>
  <Button><span aria-hidden="true">→</span>{text().action}</Button>
  <Button>{fr("Configurer le service", "Configure service")}</Button>
  <Button>Save your draft</Button>
  <Button>Save your drafts</Button>
  <Button>{#if saved}Saved{:else}Save <strong>the &amp; file</strong>{/if}</Button>`;
  assert.deepEqual(labels("Example.svelte", source), [
    "Supprimer le fichier", "Delete the file", "Configurer le service", "Configure service", "Save your draft", "Save your drafts", "Saved", "Save the & file",
  ]);
  const over = buttonLabels("Example.svelte", source).filter(label => label.length > maxButtonLabelLength);
  assert.deepEqual(over.map(labelViolation), [
    'Example.svelte:5: "Supprimer le fichier" (20/15)',
    'Example.svelte:6: "Configurer le service" (21/15)',
    'Example.svelte:6: "Configure service" (17/15)',
    'Example.svelte:8: "Save your drafts" (16/15)',
  ]);
});

test("reads JSX, Vue slots, Angular templates, Markdown and NodeSpec demos", () => {
  assert.deepEqual(labels("Demo.tsx", `const demo = <Button onClick={() => run(v => v)}>Go <span>now</span></Button>;`), ["Go now"]);
  assert.deepEqual(labels("Demo.tsx", `import { Button as Action } from "@sentropic/design-system-react";
    const demo = <><Action children="Save &amp; close" /><Action>Save<span aria-hidden="true">decorative</span></Action></>;`), ["Save & close", "Save"]);
  assert.deepEqual(labels("Demo.vue", `<template><Button>{{ condition ? 'Save now' : 'Save later' }}</Button></template>`), ["Save now", "Save later"]);
  assert.deepEqual(labels("demo.html", `<st-button aria-label="Name used by assistive technology">OK &amp; go</st-button>`), ["OK & go"]);
  assert.deepEqual(labels("demo.md", '```tsx\nexport const demo = <Button onClick={() => run(v => v)}>Go now</Button>;\n```'), ["Go now"]);
  assert.deepEqual(labels("demo.ts", `const demo = { comp: "Button", children: [fr("Envoyer", "Send")] };`), ["Envoyer", "Send"]);
  assert.deepEqual(labels("demo.ts", `h(Button as never, {}, { default: () => tr("Ouvrir", "Open") });`), ["Ouvrir", "Open"]);
  assert.deepEqual(labels("demo.ts", `React.createElement(Button, null, "Open pane");`), ["Open pane"]);
  assert.deepEqual(labels("demo.ts", `const html = "<button>"; const example = "This is some unrelated prose";`), []);
});

test("reads hardcoded text assignments to native Focus renderer buttons", () => {
  const source = `const fold = owner.createElement("button");
    fold.textContent = expanded ? "Hide details" : "Show details";
    content.textContent = "This is some unrelated body content";`;
  assert.deepEqual(labels("focus-renderer.ts", source), ["Hide details", "Show details"]);
});

test("docs, demos and dossier renderers keep static Button labels within 15 characters", () => {
  const entries = auditButtonLabels();
  assert.ok(entries.some(entry => entry.file.startsWith("apps/docs/")), "Docs were scanned");
  assert.ok(entries.some(entry => entry.file.startsWith("examples/")), "Demos were scanned");
  assert.ok(entries.some(entry => entry.file.endsWith("/focus-renderer.ts")), "Focus was scanned");
  assert.ok(entries.some(entry => entry.file.endsWith("/dossier-diagrams.ts")), "Dossier renderers were scanned");
  const over = entries.filter(entry => entry.length > maxButtonLabelLength);
  assert.equal(over.length, 0, `\n${over.map(labelViolation).join("\n")}`);
});
