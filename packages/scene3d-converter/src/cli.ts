import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { buildSceneFromGltf, buildSceneFromUrdf, buildSingleMeshScene, sha256Hex } from "./builder.js";
import { checkGlb } from "./checker.js";
import { hitRegionsToSvg, traceHitRegions } from "./hit-regions.js";
import { aabbCenter, aabbSize, vec3Length } from "./math.js";
import { buildManifest, type ManifestFileInput, type ManifestViewEntry } from "./manifest.js";
import { encodeFlatIdPng, encodePngRgba } from "./png.js";
import { rasterizeScene } from "./rasterizer.js";
import { readGlb } from "./readers/gltf.js";
import { verifyReplayBundle } from "./replay-bundle.js";
import { parseStl } from "./readers/stl.js";
import { parseUrdf, resolveUrdfMeshPath } from "./readers/urdf.js";
import { simplifyGeometry } from "./simplify.js";
import { writeGlb } from "./writer.js";
import type { CameraSpec, SceneIR } from "./ir.js";

/**
 * CLI entry point for @sentropic/scene3d-converter (zero external dependencies).
 *
 * Usage:
 *   node dist/cli.js urdf <file.urdf> --out <dir> [--id <id>] [--licence <lic>] [--max-tris <n>] [--views] [--width <w>] [--height <h>] [--explode]
 *   node dist/cli.js stl <file.stl> --out <dir> [--id <id>] [--licence <lic>] [--scale <s>] [--max-tris <n>] [--views]
 *   node dist/cli.js glb <file.glb> --out <dir> [--id <id>] [--licence <lic>] [--views]
 *   node dist/cli.js check <file.glb>
 *   node dist/cli.js bundle <dir with scene.glb and trajectory.v1.json>
 */

function argValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function defaultIsoCamera(sceneBounds: { min: [number, number, number]; max: [number, number, number] }): CameraSpec {
  const center = aabbCenter(sceneBounds);
  const size = aabbSize(sceneBounds);
  const radius = Math.max(0.05, vec3Length(size) * 0.5);
  const dist = radius * 3.1;
  return {
    position: [center[0] + dist * 0.68, center[1] + dist * 0.52, center[2] + dist * 0.72],
    target: center,
    up: [0, 1, 0],
    projection: { fovY: Math.PI / 5 },
    near: Math.max(0.005, dist * 0.05),
    far: Math.max(2, dist * 4),
  };
}

function writeAssetBundle(
  scene: SceneIR,
  outDir: string,
  options: { renderViews: boolean; width: number; height: number },
): void {
  const tStart = performance.now();
  const glb = writeGlb(scene);
  const tWrite = performance.now();

  const report = checkGlb(glb.bytes);
  if (!report.ok) {
    console.error("st-gltf/1 check FAILED:");
    for (const err of report.errors) {
      console.error(`  [${err.code}] ${err.message}`);
    }
    process.exit(1);
  }

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "model.glb"), glb.bytes);

  const files: ManifestFileInput[] = [
    { path: "model.glb", role: "glb", bytes: glb.bytes, mediaType: "model/gltf-binary" },
  ];
  const views: ManifestViewEntry[] = [];

  if (options.renderViews) {
    const viewList =
      scene.views.length > 0
        ? scene.views
        : [{ name: "iso", camera: defaultIsoCamera(glb.stats.bounds) }];

    for (const v of viewList) {
      const render = rasterizeScene(scene, v.camera, {
        width: options.width,
        height: options.height,
        outlines: true,
      });
      const posterBytes = encodePngRgba(render.rgba, options.width, options.height);
      const flatBytes = encodeFlatIdPng(render.idBuffer, options.width, options.height);
      const regions = traceHitRegions(render.idBuffer, options.width, options.height, render.instances);
      const svgBytes = new TextEncoder().encode(hitRegionsToSvg(regions, options.width, options.height));

      const posterPath = `poster-${v.name}.png`;
      const flatPath = `flat-${v.name}.png`;
      const hitPath = `hit-${v.name}.svg`;
      writeFileSync(join(outDir, posterPath), posterBytes);
      writeFileSync(join(outDir, flatPath), flatBytes);
      writeFileSync(join(outDir, hitPath), svgBytes);

      files.push(
        { path: posterPath, role: "poster", bytes: posterBytes, mediaType: "image/png", view: v.name },
        { path: flatPath, role: "flatIds", bytes: flatBytes, mediaType: "image/png", view: v.name },
        { path: hitPath, role: "hitRegions", bytes: svgBytes, mediaType: "image/svg+xml", view: v.name },
      );

      const visibleSet = new Set(regions.map((r) => r.occ));
      views.push({
        name: v.name,
        camera: v.camera,
        width: options.width,
        height: options.height,
        visibleOccurrences: [...visibleSet],
        hiddenOccurrences: render.instances.filter((i) => !visibleSet.has(i.occ)).map((i) => i.occ),
      });
    }
  }

  const tRender = performance.now();
  const manifest = buildManifest({
    scene,
    glb,
    files,
    views,
    extraDiagnostics: report.warnings.map((w) => `[${w.code}] ${w.message}`),
  });
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  console.log(
    JSON.stringify(
      {
        ok: true,
        outDir,
        tier: glb.stats.tier,
        instances: glb.stats.instances,
        meshes: glb.stats.meshes,
        reusedMeshInstances: glb.stats.reusedMeshInstances,
        storedTriangles: glb.stats.triangles.stored,
        renderedTriangles: glb.stats.triangles.rendered,
        glbBytes: glb.bytes.byteLength,
        glbGzipBytes: glb.gzipBytes,
        glbSha256: glb.sha256,
        warnings: report.warnings.length,
        timingsMs: {
          writeAndCheck: Math.round((tWrite - tStart) * 10) / 10,
          renderViews: Math.round((tRender - tWrite) * 10) / 10,
        },
      },
      null,
      2,
    ),
  );
}

function main(): void {
  const [, , cmd, inputArg, ...rest] = process.argv;
  if (!cmd || !inputArg) {
    console.error("Usage: st-gltf-convert <urdf|stl|glb|check|bundle> <input> [--out <dir>] [--id <id>] [--licence <lic>] [--max-tris <n>] [--scale <s>] [--views] [--width <w>] [--height <h>] [--explode]");
    process.exit(1);
  }

  const inputPath = resolve(inputArg);
  if (cmd === "check") {
    const bytes = readFileSync(inputPath);
    const report = checkGlb(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.ok ? 0 : 1);
  }

  if (cmd === "bundle") {
    const glb = readFileSync(join(inputPath, "scene.glb"));
    const trajectory: unknown = JSON.parse(readFileSync(join(inputPath, "trajectory.v1.json"), "utf8"));
    const report = verifyReplayBundle(new Uint8Array(glb.buffer, glb.byteOffset, glb.byteLength), trajectory);
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.ok ? 0 : 1);
  }

  const outDir = resolve(argValue(rest, "--out") ?? "out");
  const docId = argValue(rest, "--id") ?? "asset";
  const licence = argValue(rest, "--licence") ?? "unspecified";
  const maxTrisRaw = argValue(rest, "--max-tris");
  const maxTris = maxTrisRaw !== undefined ? Number(maxTrisRaw) : undefined;
  const renderViews = rest.includes("--views");
  const width = Number(argValue(rest, "--width") ?? "390");
  const height = Number(argValue(rest, "--height") ?? "390");
  const computeExplode = rest.includes("--explode");

  if (cmd === "urdf") {
    const baseDir = dirname(inputPath);
    const urdfText = readFileSync(inputPath, "utf8");
    const model = parseUrdf(urdfText);
    const meshCache = new Map<string, ReturnType<typeof parseStl> | null>();
    const scene = buildSceneFromUrdf(model, {
      documentId: docId,
      licence,
      sourceDigest: sha256Hex(urdfText),
      computeExplode,
      ...(maxTris !== undefined ? { maxTrianglesPerMesh: maxTris } : {}),
      loadMesh: (filename) => {
        if (meshCache.has(filename)) return meshCache.get(filename)!;
        if (!/\.stl$/i.test(filename)) {
          meshCache.set(filename, null);
          return null;
        }
        const meshPath = resolveUrdfMeshPath(filename, baseDir, { allowedRoot: baseDir });
        const raw = readFileSync(meshPath);
        const geom = parseStl(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
        meshCache.set(filename, geom);
        return geom;
      },
    });
    writeAssetBundle(scene, outDir, { renderViews, width, height });
  } else if (cmd === "stl") {
    const raw = readFileSync(inputPath);
    const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    const scale = Number(argValue(rest, "--scale") ?? "1");
    let geom = parseStl(bytes, { scale });
    const diags: string[] = [];
    if (maxTris !== undefined && geom.indices.length / 3 > maxTris) {
      const s = simplifyGeometry(geom, { targetTriangles: maxTris });
      geom = s.geometry;
      diags.push(`Simplified STL: ${s.inputTriangles} -> ${s.outputTriangles} tris (quality: unknown).`);
    }
    const scene = buildSingleMeshScene(geom, {
      documentId: docId,
      label: docId,
      sourceDigest: sha256Hex(bytes),
      sourceFormat: "stl",
      licence,
    });
    scene.diagnostics.push(...diags);
    writeAssetBundle(scene, outDir, { renderViews, width, height });
  } else if (cmd === "glb") {
    const raw = readFileSync(inputPath);
    const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    const asset = readGlb(bytes);
    const scene = buildSceneFromGltf(asset, {
      documentId: docId,
      licence,
      sourceDigest: sha256Hex(bytes),
      computeExplode,
    });
    writeAssetBundle(scene, outDir, { renderViews, width, height });
  } else {
    console.error(`Unknown subcommand: ${cmd}`);
    process.exit(1);
  }
}

main();
