import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { styleBlocks, INTERNAL_PARTS } from "../packages/components-preact/scripts/build-styles.mjs";

// Native framework styles plus the exact diagram rules used by the JSX host.
const lib = resolve(import.meta.dirname, "../packages/components-svelte/src/lib");
const rules = ["DiagramCard", "DiagramZone", "DiagramSceneFigure"]
  .flatMap(name => [name, ...INTERNAL_PARTS[name]])
  .flatMap(name => styleBlocks(readFileSync(resolve(lib, name + ".svelte"), "utf8"), name, lib));
mkdirSync("dist", { recursive: true });
writeFileSync("dist/styles.css", [readFileSync("src/styles.css", "utf8"), ...rules].join("\n\n") + "\n");
