// Keep the registered sources pristine. svelte-package derives the declarations
// and the published components from the same annotated, themed input.
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const input = ".svelte-kit/viewer";
rmSync(input, { recursive: true, force: true });
cpSync("src", input, { recursive: true });

// Map the original rem spacing to the nearest step in the DS spacing scale.
function spacing(value) {
  const steps = [1, 2, 3, 4, 6, 8];
  const distance = step => Math.abs(step / 4 - parseFloat(value));
  const nearest = steps.reduce((a, b) => distance(a) <= distance(b) ? a : b);
  return `var(--st-spacing-${nearest})`;
}

for (const [name, props] of [
  ["CitedSourceViewer", "CitedSourceViewerProps"],
  ["bodies/MarkdownBody", "CitedSourceBodyProps<TextSourcePayload>"],
  ["bodies/PdfBody", "CitedSourceBodyProps<PdfSourcePayload>"]
]) {
  const path = `${input}/${name}.svelte`;
  const source = readFileSync(path, "utf8")
    .replace("<script>", `<script lang="ts">\n  import type { ${props.match(/\w+/g).join(", ")} } from "@sentropic/design-system-citation-core";`)
    .replace("} = $props()", `}: ${props} = $props()`)
    .replaceAll(/(class="|class:|\.)csv\b/g, "$1st-csv")
    .replaceAll(/var\((--st-[\w-]+), (?:[^()]+|[^()]*rgba\([^)]+\))\)/g, "var($1)")
    .replaceAll("--st-semantic-surface-sunken", "--st-semantic-surface-subtle")
    .replaceAll("--st-shadow-sm", "--st-shadow-subtle")
    .replaceAll(/(?:margin(?:-left)?|padding|gap): [^;]+;/g, rule => rule.replaceAll(/[\d.]+r?em/g, spacing))
    .replaceAll("font-size: 1rem", "font-size: var(--st-typography-field-size)")
    .replaceAll(/font-size: 0\.[0-9]+rem/g, "font-size: var(--st-typography-label-size)")
    .replaceAll(/font-weight: [67]00/g, "font-weight: var(--st-typography-label-weight)")
    .replaceAll(/line-height: [\d.]+/g, "line-height: var(--st-typography-field-lineHeight)")
    .replace("background: #fff", "background: var(--st-color-slate-0)")
    .replace("border-radius: 2px", "border-radius: var(--st-radius-sm)")
    .replace(".st-csv-mark) {", ".st-csv-mark) {\n    color: var(--st-semantic-text-primary);");
  writeFileSync(path, source);
}

const engine = `${input}/pdfEngine.ts`;
writeFileSync(engine, readFileSync(engine, "utf8")
  .replace("isEvalSupported?: boolean", "isEvalSupported?: boolean; enableXfa?: boolean")
  .replace("isEvalSupported: false", "isEvalSupported: false, enableXfa: false"));
