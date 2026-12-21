import { describe, expect, it } from "vitest";
import {
  checkGlb,
  createArticulatedStandFixture,
  encodeFlatIdPng,
  encodePngRgba,
  parseGlbContainer,
  rasterizeScene,
  sha256Hex,
  traceHitRegions,
  writeGlb,
} from "../src/index.js";

describe("synthetic articulated fixture kit (§22.3.5)", () => {
  it("passes st-gltf/1 checker with zero errors/warnings and exposes all R2a.1 catalogue extras", () => {
    const scene = createArticulatedStandFixture();
    const glb = writeGlb(scene);
    const report = checkGlb(glb.bytes);

    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(glb.stats.tier).toBe("S");
    expect(glb.stats.reusedMeshInstances).toBe(1); // fastener-bolt-b reuses fastener-bolt-a mesh
    expect(report.stats.joints).toBe(3); // turret yaw, arm pitch, carriage slide
    expect(report.stats.explodeVectors).toBeGreaterThanOrEqual(6);
    expect(report.stats.inertialNodes).toBe(4);

    const container = parseGlbContainer(glb.bytes);
    const assetExtras = (container.json!.asset as Record<string, unknown>).extras as Record<string, unknown>;
    expect(Array.isArray(assetExtras.views)).toBe(true);
    expect((assetExtras.views as unknown[]).length).toBe(2);
    expect(assetExtras.registration).toBeDefined();
  });

  it("renders deterministic iso and front oracle buffers with visible window and rear module", () => {
    const scene = createArticulatedStandFixture();
    const iso = scene.views.find((v) => v.name === "iso")!;
    const front = scene.views.find((v) => v.name === "front")!;

    const rIso1 = rasterizeScene(scene, iso.camera, { width: 160, height: 160 });
    const rIso2 = rasterizeScene(scene, iso.camera, { width: 160, height: 160 });
    expect(sha256Hex(encodePngRgba(rIso1.rgba, 160, 160))).toBe(sha256Hex(encodePngRgba(rIso2.rgba, 160, 160)));
    expect(sha256Hex(encodeFlatIdPng(rIso1.idBuffer, 160, 160))).toBe(sha256Hex(encodeFlatIdPng(rIso2.idBuffer, 160, 160)));

    const regionsFront = traceHitRegions(
      rasterizeScene(scene, front.camera, { width: 160, height: 160 }).idBuffer,
      160,
      160,
      rIso1.instances,
    );
    const labels = new Set(regionsFront.map((r) => r.label));
    expect(labels.has("Base plinth")).toBe(true);
    expect(labels.has("Aperture frame")).toBe(true);
    expect(labels.has("Rear module")).toBe(true);
    expect(labels.has("Fastener bolt A")).toBe(true);
    expect(labels.has("Fastener bolt B")).toBe(true);

    // Frame has outer + hole ring in front view
    const frameReg = regionsFront.find((r) => r.label === "Aperture frame")!;
    expect((frameReg.path.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
