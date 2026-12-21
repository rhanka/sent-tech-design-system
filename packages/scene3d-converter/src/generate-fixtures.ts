import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createArticulatedStandFixture } from "./fixtures.js";
import { checkGlb } from "./checker.js";
import { hitRegionsToSvg, traceHitRegions } from "./hit-regions.js";
import { buildManifest, type ManifestFileInput, type ManifestViewEntry } from "./manifest.js";
import { encodeFlatIdPng, encodePngRgba } from "./png.js";
import { rasterizeScene } from "./rasterizer.js";
import { writeGlb } from "./writer.js";

/**
 * Generates the small committed synthetic articulated fixture kit into fixtures/articulated-stand/.
 */
const outDir = resolve(process.argv[2] ?? "fixtures/articulated-stand");
mkdirSync(outDir, { recursive: true });

const scene = createArticulatedStandFixture();
const glb = writeGlb(scene);
const check = checkGlb(glb.bytes);
if (!check.ok) {
  throw new Error(`Fixture failed st-gltf/1 check: ${check.errors.map((e) => e.message).join("; ")}`);
}

writeFileSync(join(outDir, "model.glb"), glb.bytes);
const files: ManifestFileInput[] = [
  { path: "model.glb", role: "glb", bytes: glb.bytes, mediaType: "model/gltf-binary" },
];
const views: ManifestViewEntry[] = [];

const width = 200;
const height = 200;
for (const view of scene.views) {
  const render = rasterizeScene(scene, view.camera, { width, height, outlines: false });
  const poster = encodePngRgba(render.rgba, width, height);
  const flat = encodeFlatIdPng(render.idBuffer, width, height);
  const regions = traceHitRegions(render.idBuffer, width, height, render.instances);
  const svg = new TextEncoder().encode(hitRegionsToSvg(regions, width, height));

  const pName = `poster-${view.name}.png`;
  const fName = `flat-${view.name}.png`;
  const hName = `hit-${view.name}.svg`;
  writeFileSync(join(outDir, pName), poster);
  writeFileSync(join(outDir, fName), flat);
  writeFileSync(join(outDir, hName), svg);

  files.push(
    { path: pName, role: "poster", bytes: poster, mediaType: "image/png", view: view.name },
    { path: fName, role: "flatIds", bytes: flat, mediaType: "image/png", view: view.name },
    { path: hName, role: "hitRegions", bytes: svg, mediaType: "image/svg+xml", view: view.name },
  );

  const visible = new Set(regions.map((r) => r.occ));
  views.push({
    name: view.name,
    camera: view.camera,
    width,
    height,
    visibleOccurrences: [...visible],
    hiddenOccurrences: render.instances.filter((i) => !visible.has(i.occ)).map((i) => i.occ),
  });
}

const manifest = buildManifest({ scene, glb, files, views });
writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Generated ${outDir}: ${glb.bytes.byteLength} bytes GLB (${glb.gzipBytes} gzip), ${glb.stats.triangles.rendered} rendered tris (${glb.stats.triangles.stored} stored), tier ${glb.stats.tier}`);
