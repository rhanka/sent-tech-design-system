import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const input = ".svelte-kit/viewer";
rmSync(input, { recursive: true, force: true });
cpSync("src", input, { recursive: true });

function readChecked(path, ...anchors) {
  const source = readFileSync(path, "utf8");
  for (const anchor of anchors) {
    if (source.split(anchor).length !== 2) throw Error(`${path} expected exactly one "${anchor}"`);
  }
  return source;
}

function spacing(value) {
  const steps = [1, 2, 3, 4, 6, 8];
  const distance = step => Math.abs(step / 4 - parseFloat(value));
  const nearest = steps.reduce((a, b) => distance(a) <= distance(b) ? a : b);
  return `var(--st-spacing-${nearest})`;
}

for (const [name, props, ...anchors] of [
  ["CitedSourceViewer", "CitedSourceViewerProps"],
  ["bodies/MarkdownBody", "CitedSourceBodyProps<TextSourcePayload>", "border-radius: 2px", ".csv-mark) {"],
  ["bodies/PdfBody", "CitedSourceBodyProps<PdfSourcePayload>", "border-radius: 2px", "background: #fff"]
]) {
  const path = `${input}/${name}.svelte`;
  const source = readChecked(path, "<script>", "} = $props()", ...anchors)
    .replace("<script>", `<script lang="ts">\n  import type { ${props.match(/\w+/g).join(", ")} } from "@sentropic/design-system-citation-core";`)
    .replace("} = $props()", `}: ${props} = $props()`)
    .replaceAll(/(class="|class:|\.)csv\b/g, "$1st-csv")
    .replaceAll(/var\((--st-[\w-]+), (?:[^()]+|[^()]*rgba\([^)]+\))\)/g, "var($1)")
    .replaceAll("--st-semantic-surface-sunken", "--st-semantic-surface-subtle")
    .replaceAll("--st-shadow-sm", "--st-shadow-subtle")
    .replaceAll(/(?:margin|padding|gap)[\w-]*: [^;]+;/g, rule => rule.replaceAll(/[\d.]+rem/g, spacing))
    .replaceAll("font-size: 1rem", "font-size: var(--st-typography-field-size)")
    .replaceAll("font-size: 0.95rem", "font-size: var(--st-typography-control-size)")
    .replaceAll(/font-size: 0\.[0-9]+rem/g, "font-size: var(--st-typography-label-size)")
    .replaceAll(/font-weight: [67]00/g, "font-weight: var(--st-typography-label-weight)")
    .replaceAll(/line-height: 1\.[34]\b/g, "line-height: var(--st-typography-label-lineHeight)")
    .replaceAll(/line-height: [\d.]+/g, "line-height: var(--st-typography-field-lineHeight)")
    .replace("background: #fff", "background: var(--st-color-slate-0)")
    .replace("border-radius: 2px", "border-radius: var(--st-radius-sm)")
    .replace(".st-csv-mark) {", ".st-csv-mark) {\n    color: var(--st-semantic-text-primary);");
  writeFileSync(path, source);
}

const engine = `${input}/pdfEngine.ts`;
writeFileSync(engine, readChecked(engine, "isEvalSupported?: boolean", "isEvalSupported: false")
  .replace("isEvalSupported?: boolean", "isEvalSupported?: boolean; enableXfa?: boolean")
  .replace("isEvalSupported: false", "isEvalSupported: false, enableXfa: false"));
