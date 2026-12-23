import { describe, expect, it } from "vitest";
import { checkGlb, checkGltf } from "../src/index.js";

function makeMinimalValidGltf(overrides: Record<string, unknown> = {}): {
  json: Record<string, unknown>;
  bin: Uint8Array;
} {
  // Single triangle in XY plane, right-handed CCW
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const indices = new Uint16Array([0, 1, 2]);
  const binLen = positions.byteLength + normals.byteLength + 8; // 4-byte aligned indices
  const bin = new Uint8Array(binLen);
  bin.set(new Uint8Array(positions.buffer), 0);
  bin.set(new Uint8Array(normals.buffer), 36);
  bin.set(new Uint8Array(indices.buffer), 72);

  const base: Record<string, unknown> = {
    asset: {
      version: "2.0",
      extras: {
        stConventions: "st-gltf/1",
        displayUnit: "m",
        units: "m",
        upAxis: "Y",
        forwardAxis: "+Z",
        conversionForm: "per-piece",
        handedness: "right",
      },
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      {
        name: "panel_raw_cad",
        mesh: 0,
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        extras: {
          occ: "o-0000000000000001",
          item: "i-0000000000000001",
          label: "Test panel",
        },
      },
    ],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1 },
            indices: 2,
          },
        ],
      },
    ],
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 72, byteLength: 6, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        min: [0, 0, 0],
        max: [1, 1, 0],
      },
      {
        bufferView: 1,
        componentType: 5126,
        count: 3,
        type: "VEC3",
      },
      {
        bufferView: 2,
        componentType: 5123,
        count: 3,
        type: "SCALAR",
      },
    ],
    ...overrides,
  };

  return { json: base, bin };
}

function packGlb(json: Record<string, unknown>, bin: Uint8Array): Uint8Array {
  const enc = new TextEncoder();
  const rawJson = enc.encode(JSON.stringify(json));
  const jsonPad = (4 - (rawJson.byteLength % 4)) % 4;
  const jsonLen = rawJson.byteLength + jsonPad;
  const binPad = (4 - (bin.byteLength % 4)) % 4;
  const binLen = bin.byteLength + binPad;
  const total = 12 + 8 + jsonLen + 8 + binLen;
  const buf = new ArrayBuffer(total);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonLen, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(rawJson, 20);
  for (let i = 0; i < jsonPad; i += 1) out[20 + rawJson.byteLength + i] = 0x20;
  const binOff = 20 + jsonLen;
  view.setUint32(binOff, binLen, true);
  view.setUint32(binOff + 4, 0x004e4942, true);
  out.set(bin, binOff + 8);
  return out;
}

describe("st-gltf/1 checker (§5.1 & §5.2)", () => {
  it("accepts a valid minimal st-gltf/1 GLB", () => {
    const { json, bin } = makeMinimalValidGltf();
    const report = checkGlb(packGlb(json, bin));
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.stats.identifiedNodes).toBe(1);
    expect(report.stats.storedTriangles).toBe(1);
    expect(report.stats.renderedTriangles).toBe(1);
  });

  it("fails closed on invalid GLB magic, version, or truncation", () => {
    const badMagic = new Uint8Array(12);
    expect(checkGlb(badMagic).ok).toBe(false);
    expect(checkGlb(new Uint8Array(4)).ok).toBe(false);
  });

  it("fails closed on missing or wrong stConventions", () => {
    const { json, bin } = makeMinimalValidGltf({ asset: { version: "2.0" } });
    const report = checkGltf(json, bin);
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.code === "ASSET_CONVENTIONS")).toBe(true);
  });

  it("fails closed on wrong units or axis", () => {
    const { json, bin } = makeMinimalValidGltf({
      asset: {
        version: "2.0",
        extras: { stConventions: "st-gltf/1", units: "mm", upAxis: "Z", handedness: "left" },
      },
    });
    const report = checkGltf(json, bin);
    expect(report.ok).toBe(false);
    const codes = new Set(report.errors.map((e) => e.code));
    expect(codes.has("ASSET_UNITS")).toBe(true);
    expect(codes.has("ASSET_AXIS")).toBe(true);
    expect(codes.has("ASSET_HANDEDNESS")).toBe(true);
  });

  it("fails closed on missing or wrong forwardAxis and conversionForm", () => {
    const codesFor = (declared: Record<string, unknown>) => {
      const extras = { stConventions: "st-gltf/1", units: "m", upAxis: "Y", handedness: "right", ...declared };
      const { json, bin } = makeMinimalValidGltf({ asset: { version: "2.0", extras } });
      const report = checkGlb(packGlb(json, bin));
      expect(report.ok).toBe(report.errors.length === 0);
      return report.errors.map((e) => e.code);
    };
    expect(codesFor({})).toEqual(["ASSET_FORWARD_AXIS", "ASSET_CONVERSION_FORM"]);
    expect(codesFor({ forwardAxis: "+Z" })).toEqual(["ASSET_CONVERSION_FORM"]);
    expect(codesFor({ conversionForm: "per-piece" })).toEqual(["ASSET_FORWARD_AXIS"]);
    expect(codesFor({ forwardAxis: "+X", conversionForm: "root-rotation" })).toEqual([
      "ASSET_FORWARD_AXIS",
      "ASSET_CONVERSION_FORM",
    ]);
    expect(codesFor({ forwardAxis: "+Z", conversionForm: "per-piece" })).toEqual([]);
  });

  it("refuses a root with the abandoned root-only rotation, but not a child with the same rotation", () => {
    const extras = (n: number) => ({ occ: `o-${n}`, item: `i-${n}`, label: `Part ${n}` });
    for (const rotation of [[-0.5, -0.5, -0.5, 0.5], [0.5, 0.5, 0.5, -0.5]]) {
      const root = makeMinimalValidGltf({ nodes: [{ mesh: 0, rotation, extras: extras(1) }] });
      expect(checkGltf(root.json, root.bin).errors.map((e) => e.code)).toEqual(["ROOT_ONLY_ROTATION"]);

      const child = makeMinimalValidGltf({
        nodes: [{ children: [1], extras: extras(1) }, { mesh: 0, rotation, extras: extras(2) }],
      });
      expect(checkGltf(child.json, child.bin).errors).toEqual([]);
    }
  });

  it("fails closed on unknown required extensions and compressed-format extensions", () => {
    const { json, bin } = makeMinimalValidGltf({
      extensionsRequired: ["VENDOR_mystery_ext", "KHR_draco_mesh_compression"],
      extensionsUsed: ["VENDOR_mystery_ext", "KHR_draco_mesh_compression", "EXT_meshopt_compression", "KHR_texture_basisu"],
    });
    const report = checkGltf(json, bin);
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.code === "UNKNOWN_REQUIRED_EXTENSION")).toBe(true);
    expect(report.errors.filter((e) => e.code === "FORBIDDEN_EXTENSION").length).toBeGreaterThanOrEqual(3);
  });

  it("allows KHR_mesh_quantization and rejects KTX2 image mime types", () => {
    const { json, bin } = makeMinimalValidGltf({
      extensionsRequired: ["KHR_mesh_quantization"],
      extensionsUsed: ["KHR_mesh_quantization"],
      images: [{ mimeType: "image/ktx2", bufferView: 0 }],
    });
    const report = checkGltf(json, bin);
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.code === "UNKNOWN_REQUIRED_EXTENSION")).toBe(false);
    expect(report.errors.some((e) => e.code === "FORBIDDEN_IMAGE_MIME")).toBe(true);
  });

  it("fails closed on missing extras.occ, missing extras.item, missing/blank extras.label, and duplicate occ", () => {
    const noOcc = makeMinimalValidGltf({
      nodes: [{ mesh: 0, extras: { item: "i-1", label: "Part" } }],
    });
    expect(checkGltf(noOcc.json, noOcc.bin).errors.some((e) => e.code === "MISSING_OCC")).toBe(true);

    const noLabel = makeMinimalValidGltf({
      nodes: [{ mesh: 0, extras: { occ: "o-1", item: "i-1", label: "   " } }],
    });
    expect(checkGltf(noLabel.json, noLabel.bin).errors.some((e) => e.code === "MISSING_LABEL")).toBe(true);

    const noItem = makeMinimalValidGltf({
      nodes: [{ mesh: 0, extras: { occ: "o-1", label: "Part" } }],
    });
    expect(checkGltf(noItem.json, noItem.bin).errors.some((e) => e.code === "MISSING_ITEM")).toBe(true);

    const unidMesh = makeMinimalValidGltf({
      nodes: [{ mesh: 0 }],
    });
    expect(checkGltf(unidMesh.json, unidMesh.bin).errors.some((e) => e.code === "MISSING_OCC")).toBe(true);

    const dupOcc = makeMinimalValidGltf({
      scenes: [{ nodes: [0, 1] }],
      nodes: [
        { mesh: 0, extras: { occ: "o-dup", item: "i-1", label: "A" } },
        { mesh: 0, extras: { occ: "o-dup", item: "i-1", label: "B" } },
      ],
    });
    expect(checkGltf(dupOcc.json, dupOcc.bin).errors.some((e) => e.code === "DUPLICATE_OCC")).toBe(true);
  });

  it("rejects scale on instance nodes, allows dequantisation scale only on childless geometry holder", () => {
    const scaledInstance = makeMinimalValidGltf({
      nodes: [{ mesh: 0, scale: [2, 2, 2], extras: { occ: "o-1", item: "i-1", label: "Bad" } }],
    });
    expect(checkGltf(scaledInstance.json, scaledInstance.bin).errors.some((e) => e.code === "INSTANCE_SCALE")).toBe(true);

    const validHolder = makeMinimalValidGltf({
      nodes: [
        { children: [1], extras: { occ: "o-1", item: "i-1", label: "Quantized part" } },
        { mesh: 0, scale: [0.001, 0.001, 0.001] },
      ],
    });
    const report = checkGltf(validHolder.json, validHolder.bin);
    expect(report.ok).toBe(true);
    expect(report.stats.dequantHolders).toBe(1);

    const badHolderWithChild = makeMinimalValidGltf({
      scenes: [{ nodes: [0] }],
      nodes: [
        { children: [1], extras: { occ: "o-1", item: "i-1", label: "Root" } },
        { mesh: 0, scale: [0.5, 0.5, 0.5], children: [2] },
        { extras: { decorative: true } },
      ],
    });
    expect(checkGltf(badHolderWithChild.json, badHolderWithChild.bin).errors.some((e) => e.code === "DEQUANT_HOLDER_INVALID")).toBe(true);
  });

  it("enforces writer invariants: min/max on POSITION and animation input, no byteStride on index/anim bufferViews", () => {
    const noMinMax = makeMinimalValidGltf();
    const acc = (noMinMax.json.accessors as Record<string, unknown>[])[0]!;
    delete acc.min;
    expect(checkGltf(noMinMax.json, noMinMax.bin).errors.some((e) => e.code === "MISSING_POSITION_BOUNDS")).toBe(true);

    const indexStride = makeMinimalValidGltf();
    const idxBv = (indexStride.json.bufferViews as Record<string, unknown>[])[2]!;
    idxBv.byteStride = 4;
    expect(checkGltf(indexStride.json, indexStride.bin).errors.some((e) => e.code === "INDEX_BUFFER_STRIDE")).toBe(true);

    const animBad = makeMinimalValidGltf({
      animations: [{ name: "spin", channels: [{ sampler: 0, target: { node: 0, path: "rotation" } }], samplers: [{ input: 3, output: 1 }] }],
    });
    const times = new Float32Array([0, 1, 2]);
    const bigBin = new Uint8Array(animBad.bin.byteLength + times.byteLength);
    bigBin.set(animBad.bin, 0);
    bigBin.set(new Uint8Array(times.buffer), animBad.bin.byteLength);
    (animBad.json.buffers as Record<string, unknown>[])[0]!.byteLength = bigBin.byteLength;
    (animBad.json.bufferViews as Record<string, unknown>[]).push({ buffer: 0, byteOffset: animBad.bin.byteLength, byteLength: times.byteLength, byteStride: 4 });
    (animBad.json.accessors as Record<string, unknown>[]).push({ bufferView: 3, componentType: 5126, count: 3, type: "SCALAR" });
    const animReport = checkGltf(animBad.json, bigBin);
    expect(animReport.errors.some((e) => e.code === "MISSING_ANIMATION_INPUT_BOUNDS")).toBe(true);
    expect(animReport.errors.some((e) => e.code === "ANIMATION_BUFFER_STRIDE")).toBe(true);
  });

  it("validates joint, explode and inertial extras", () => {
    const bad = makeMinimalValidGltf({
      nodes: [
        {
          mesh: 0,
          extras: {
            occ: "o-1",
            item: "i-1",
            label: "Link",
            joint: { type: "hinge", axis: [0, 0, 0], anchor: [0, 0, 0], range: [2, 1] },
            explode: [0, "bad"],
            inertial: { mass: -1, centreOfMass: [0, 0, 0], inertia: [1, 2] },
          },
        },
      ],
    });
    const codes = new Set(checkGltf(bad.json, bad.bin).errors.map((e) => e.code));
    expect(codes.has("INVALID_JOINT")).toBe(true);
    expect(codes.has("INVALID_EXPLODE")).toBe(true);
    expect(codes.has("INVALID_INERTIAL")).toBe(true);
  });

  it("detects un-reused duplicate mesh geometry as a warning", () => {
    const { json, bin } = makeMinimalValidGltf({
      scenes: [{ nodes: [0, 1] }],
      nodes: [
        { mesh: 0, extras: { occ: "o-1", item: "i-1", label: "First" } },
        { mesh: 1, extras: { occ: "o-2", item: "i-1", label: "Second" } },
      ],
      meshes: [
        { primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] },
        { primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] },
      ],
    });
    const report = checkGltf(json, bin);
    expect(report.ok).toBe(true);
    expect(report.stats.duplicateMeshes).toBe(1);
    expect(report.warnings.some((w) => w.code === "DUPLICATE_MESH_GEOMETRY")).toBe(true);
  });
});
