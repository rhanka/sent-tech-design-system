import { describe, expect, it } from "vitest";
import {
  buildBoxGeometry,
  buildFrameWindowGeometry,
  buildManifest,
  decodePngRgba,
  encodeFlatIdPng,
  encodePngRgba,
  hitRegionsToSvg,
  rasterizeScene,
  registerMesh,
  sha256Hex,
  traceHitRegions,
  writeGlb,
  type CameraSpec,
  type SceneIR,
} from "../src/index.js";

function makeWindowAndBackScene(): SceneIR {
  const scene: SceneIR = {
    documentId: "oracle-test",
    displayUnit: "m",
    sourceDigest: "a".repeat(64),
    sourceFormat: "synthetic",
    licence: "MIT",
    materials: [
      { name: "frame", baseColorFactor: [0.3, 0.5, 0.8, 1], metallicFactor: 0, roughnessFactor: 1 },
      { name: "back", baseColorFactor: [0.9, 0.4, 0.2, 1], metallicFactor: 0, roughnessFactor: 1 },
      { name: "hidden", baseColorFactor: [0.2, 0.8, 0.3, 1], metallicFactor: 0, roughnessFactor: 1 },
    ],
    meshes: [],
    roots: [],
    views: [],
    animations: [],
    diagnostics: [],
  };

  const frameMesh = registerMesh(scene, "frame", buildFrameWindowGeometry(1.0, 1.0, 0.5, 0.5, 0.08), 0);
  const backMesh = registerMesh(scene, "back", buildBoxGeometry(0.4, 0.4, 0.08), 1);
  const hiddenMesh = registerMesh(scene, "hidden", buildBoxGeometry(0.05, 0.05, 0.05), 2);

  scene.roots.push({
    path: ["root"],
    occ: "o-root",
    item: "i-root",
    label: "Test assembly",
    translation: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    children: [
      {
        path: ["root", "frame"],
        occ: "o-frame",
        item: "i-frame",
        label: "Window frame",
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        meshIndex: frameMesh,
        children: [],
      },
      {
        path: ["root", "back"],
        occ: "o-back",
        item: "i-back",
        label: "Back plate",
        translation: [0, 0, -0.3],
        rotation: [0, 0, 0, 1],
        meshIndex: backMesh,
        children: [],
      },
      {
        path: ["root", "hidden"],
        occ: "o-hidden",
        item: "i-hidden",
        label: "Occluded pin",
        // Completely behind the top frame rail
        translation: [0, 0.38, -0.4],
        rotation: [0, 0, 0, 1],
        meshIndex: hiddenMesh,
        children: [],
      },
    ],
  });

  return scene;
}

describe("deterministic software rasteriser, PNG, hit regions & manifest", () => {
  const camera: CameraSpec = {
    position: [0, 0, 2.2],
    target: [0, 0, 0],
    up: [0, 1, 0],
    projection: { fovY: Math.PI / 4 },
    near: 0.1,
    far: 10,
  };

  it("produces byte-for-byte deterministic poster PNG, flat-id buffer, and shading", () => {
    const scene = makeWindowAndBackScene();
    const r1 = rasterizeScene(scene, camera, { width: 96, height: 96 });
    const r2 = rasterizeScene(scene, camera, { width: 96, height: 96 });

    expect(r1.idBuffer).toEqual(r2.idBuffer);
    expect(r1.rgba).toEqual(r2.rgba);

    const png1 = encodePngRgba(r1.rgba, 96, 96);
    const png2 = encodePngRgba(r2.rgba, 96, 96);
    expect(sha256Hex(png1)).toBe(sha256Hex(png2));

    // PNG round-trip check
    const decoded = decodePngRgba(png1);
    expect(decoded.width).toBe(96);
    expect(decoded.height).toBe(96);
    expect(decoded.rgba).toEqual(r1.rgba);

    // Flat-id PNG encodes instance index + 1 in 24-bit RGB (red low byte)
    const flatPng = encodeFlatIdPng(r1.idBuffer, 96, 96);
    const flatDecoded = decodePngRgba(flatPng);
    const center = (48 * 96 + 48);
    const centerId = r1.idBuffer[center]!;
    expect(centerId).toBeGreaterThan(0);
    expect(flatDecoded.rgba[center * 4]).toBe(centerId & 0xff);
    expect(flatDecoded.rgba[center * 4 + 1]).toBe((centerId >> 8) & 0xff);
    expect(flatDecoded.rgba[center * 4 + 2]).toBe((centerId >> 16) & 0xff);
    expect(flatDecoded.rgba[center * 4 + 3]).toBe(255);
  });

  it("sees back plate through the window hole, hides fully occluded pin, and traces even-odd hole path", () => {
    const scene = makeWindowAndBackScene();
    const r = rasterizeScene(scene, camera, { width: 120, height: 120 });

    const frameInst = r.instances.find((i) => i.occ === "o-frame")!;
    const backInst = r.instances.find((i) => i.occ === "o-back")!;
    const hiddenInst = r.instances.find((i) => i.occ === "o-hidden")!;

    // Center pixel sees back plate through the frame opening
    expect(r.idBuffer[60 * 120 + 60]).toBe(backInst.id);
    // Rail pixel sees the frame
    expect(r.idBuffer[60 * 120 + 36]).toBe(frameInst.id);

    const regions = traceHitRegions(r.idBuffer, 120, 120, r.instances);
    expect(regions.some((reg) => reg.occ === frameInst.occ)).toBe(true);
    expect(regions.some((reg) => reg.occ === backInst.occ)).toBe(true);
    // Hidden instance has NO hit region (§5.5)
    expect(regions.some((reg) => reg.occ === hiddenInst.occ)).toBe(false);

    const frameRegion = regions.find((reg) => reg.occ === frameInst.occ)!;
    // Outer ring + inner hole ring = at least 2 closed subpaths ("M ... Z ... M ... Z")
    const moveCount = (frameRegion.path.match(/M/g) ?? []).length;
    expect(moveCount).toBeGreaterThanOrEqual(2);
    // Anchor must lie strictly on a visible pixel belonging to the frame!
    const [ax, ay] = frameRegion.anchor;
    expect(r.idBuffer[Math.floor(ay) * 120 + Math.floor(ax)]).toBe(frameInst.id);

    const svg = hitRegionsToSvg(regions, 120, 120);
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg).toContain(`data-occ="${frameInst.occ}"`);
  });

  it("supports orthographic projection and 4x4 reveal screen-door pattern", () => {
    const scene = makeWindowAndBackScene();
    const orthoCam: CameraSpec = {
      position: [0, 0, 2],
      target: [0, 0, 0],
      up: [0, 1, 0],
      projection: { orthoHeight: 1.4 },
      near: 0.1,
      far: 10,
    };
    const r = rasterizeScene(scene, orthoCam, { width: 80, height: 80 });
    expect(r.idBuffer[40 * 80 + 40]).toBeGreaterThan(0);

    // Put a dimmed/ghost occluder in front of reveal target
    const frameInst = r.instances.find((i) => i.occ === "o-frame")!;
    const hiddenInst = r.instances.find((i) => i.occ === "o-hidden")!;
    const revealed = rasterizeScene(scene, orthoCam, {
      width: 80,
      height: 80,
      instanceStates: {
        [frameInst.index]: 5, // ghost
        [hiddenInst.index]: 1 | 8, // normal + reveal bit
      },
    });
    // With screen-door discard on ghost occluder, the hidden pin gets visible pixels!
    let hiddenPixels = 0;
    for (let i = 0; i < revealed.idBuffer.length; i += 1) {
      if (revealed.idBuffer[i] === hiddenInst.id) hiddenPixels += 1;
    }
    expect(hiddenPixels).toBeGreaterThan(0);
  });

  it("emits a complete manifest with sha256, triangles, bytes, source digest, and licence", () => {
    const scene = makeWindowAndBackScene();
    const glb = writeGlb(scene);
    const render = rasterizeScene(scene, camera, { width: 64, height: 64 });
    const posterPng = encodePngRgba(render.rgba, 64, 64);
    const flatPng = encodeFlatIdPng(render.idBuffer, 64, 64);
    const regions = traceHitRegions(render.idBuffer, 64, 64, render.instances);
    const svg = hitRegionsToSvg(regions, 64, 64);

    const manifest = buildManifest({
      scene,
      glb,
      files: [
        { path: "model.glb", role: "glb", bytes: glb.bytes, mediaType: "model/gltf-binary" },
        { path: "poster-front.png", role: "poster", bytes: posterPng, mediaType: "image/png", view: "front" },
        { path: "flat-front.png", role: "flatIds", bytes: flatPng, mediaType: "image/png", view: "front" },
        { path: "hit-front.svg", role: "hitRegions", bytes: new TextEncoder().encode(svg), mediaType: "image/svg+xml", view: "front" },
      ],
      views: [
        {
          name: "front",
          camera,
          width: 64,
          height: 64,
          visibleOccurrences: regions.map((r) => r.occ),
          hiddenOccurrences: render.instances.filter((i) => !regions.some((r) => r.occ === i.occ)).map((i) => i.occ),
        },
      ],
    });

    expect(manifest.schema).toBe("st-asset-manifest/1");
    expect(manifest.source.licence).toBe("MIT");
    expect(manifest.source.digest).toBe("a".repeat(64));
    expect(manifest.files[0]?.sha256).toBe(glb.sha256);
    expect(manifest.triangles.rendered).toBe(glb.stats.triangles.rendered);
    expect(manifest.triangles.stored).toBe(glb.stats.triangles.stored);
  });
});
