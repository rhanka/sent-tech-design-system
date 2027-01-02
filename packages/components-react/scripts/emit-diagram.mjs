// Build the React figure with the same emitter and adapters as the JSX parity tests.
// Keep its private card, zone and worker together. Controls come from this package.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { rewriteSpecifiers } from "../../components-preact/scripts/emit-react.mjs";

const source = resolve(import.meta.dirname, "../../components-preact");
const target = resolve(import.meta.dirname, "../src/diagram-port");
mkdirSync(join(target, "diagram"), { recursive: true });
const files = ["DiagramSceneFigure.tsx", "DiagramCard.tsx", "DiagramZone.tsx",
  ...readdirSync(join(source, "src/diagram")).filter(file => /\.tsx?$/.test(file)).map(file => "diagram/" + file)];
for (const file of files) {
  const input = readFileSync(join(source, "src", file), "utf8");
  writeFileSync(join(target, file), rewriteSpecifiers(input, file).text);
}
for (const file of ["runtime.ts", "signals.ts"]) {
  writeFileSync(join(target, file), readFileSync(join(source, "react", file)));
}
for (const name of ["Button", "IconButton", "classNames"]) {
  writeFileSync(join(target, name + ".ts"), 'export { ' + name + ' } from "../' + name + '.js";\n');
}

const carouselTarget = resolve(import.meta.dirname, "../src/carousel-port");
mkdirSync(carouselTarget, { recursive: true });
const carousel = readFileSync(join(source, "src/Carousel.tsx"), "utf8");
writeFileSync(join(carouselTarget, "Carousel.tsx"), rewriteSpecifiers(carousel, "Carousel.tsx").text);
writeFileSync(join(carouselTarget, "runtime.ts"), readFileSync(join(source, "react/runtime.ts")));
