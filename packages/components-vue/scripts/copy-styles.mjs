import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const source = resolve("src/styles.css");
const target = resolve("dist/styles.css");

mkdirSync(dirname(target), { recursive: true });
function readSfcStyles(file) {
  return [...readFileSync(file, "utf8").matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]);
}

function sfcStyles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) return sfcStyles(path);
    if (!path.endsWith('.vue')) return [];
    return readSfcStyles(path);
  });
}
writeFileSync(target, [readFileSync(source, 'utf8'), ...sfcStyles(resolve('src'))].join('\n'));
const timelineStyles = ["StatusMatrixTimeline.vue", "SwimlaneTimeline.vue"]
  .flatMap(file => readSfcStyles(resolve("src", file)));
writeFileSync(resolve("dist/timelines.css"), timelineStyles.join("\n"));

mkdirSync(resolve("dist/rich-text-editor"), { recursive: true });
copyFileSync(resolve("src/rich-text-editor/rich-text-editor.css"), resolve("dist/rich-text-editor/rich-text-editor.css"));
