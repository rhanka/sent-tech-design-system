import { gzipSync } from "node:zlib";
import { GLB_CHUNK_BIN, GLB_CHUNK_JSON, GLB_MAGIC } from "./checker.js";
import { sha256Hex } from "./ids.js";
import {
  ST_CONVENTIONS,
  ST_CONVERSION_FORM,
  ST_FORWARD_AXIS,
  classifyTier,
  roundTuple3,
  type BuildStats,
  type SceneIR,
  type SceneNodeIR,
} from "./ir.js";
import {
  cleanQuat,
  cleanVec3,
  emptyAabb,
  isValidAabb,
  mat4FromTrs,
  mat4Multiply,
  mergeAabb,
  transformAabb,
  type Mat4,
} from "./math.js";

/**
 * Deterministic glTF 2.0 binary (.glb) writer satisfying st-gltf/1 (§5.1) and all
 * lot R1 writer invariants (§5.2):
 * - min and max on every POSITION accessor and every animation input accessor
 * - NO byteStride on index or animation bufferViews
 * - 32-bit UNSIGNED_INT indices from 65_535 vertices upward
 * - 4-byte aligned chunks (JSON padded with 0x20, BIN padded with 0x00)
 * - byte-for-byte deterministic output across runs
 */

export interface WriteGlbResult {
  bytes: Uint8Array;
  json: Record<string, unknown>;
  sha256: string;
  gzipBytes: number;
  stats: BuildStats;
}

class BinaryBuilder {
  private chunks: Uint8Array[] = [];
  private offset = 0;

  appendAligned(data: Uint8Array, align = 4): { byteOffset: number; byteLength: number } {
    const pad = (align - (this.offset % align)) % align;
    if (pad > 0) {
      this.chunks.push(new Uint8Array(pad));
      this.offset += pad;
    }
    const byteOffset = this.offset;
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    this.chunks.push(copy);
    this.offset += copy.byteLength;
    return { byteOffset, byteLength: copy.byteLength };
  }

  finish(): Uint8Array {
    const pad = (4 - (this.offset % 4)) % 4;
    const total = this.offset + pad;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const c of this.chunks) {
      out.set(c, pos);
      pos += c.byteLength;
    }
    return out;
  }
}

export function writeGlb(scene: SceneIR): WriteGlbResult {
  const binBuilder = new BinaryBuilder();
  const bufferViews: Record<string, unknown>[] = [];
  const accessors: Record<string, unknown>[] = [];
  const meshesJson: Record<string, unknown>[] = [];

  const pushBufferView = (bytes: Uint8Array, target?: number): number => {
    const { byteOffset, byteLength } = binBuilder.appendAligned(bytes, 4);
    const bv: Record<string, unknown> = { buffer: 0, byteOffset, byteLength };
    if (target !== undefined) bv.target = target;
    bufferViews.push(bv);
    return bufferViews.length - 1;
  };

  let storedTriangles = 0;
  for (const mesh of scene.meshes) {
    const { positions, normals, indices } = mesh.geometry;
    const vertCount = positions.length / 3;
    storedTriangles += Math.floor(indices.length / 3);

    // Exact POSITION bounds
    const b = emptyAabb();
    for (let i = 0; i < vertCount; i += 1) {
      const x = positions[i * 3]!;
      const y = positions[i * 3 + 1]!;
      const z = positions[i * 3 + 2]!;
      if (x < b.min[0]) b.min[0] = x; if (x > b.max[0]) b.max[0] = x;
      if (y < b.min[1]) b.min[1] = y; if (y > b.max[1]) b.max[1] = y;
      if (z < b.min[2]) b.min[2] = z; if (z > b.max[2]) b.max[2] = z;
    }
    if (!isValidAabb(b)) {
      b.min = [0, 0, 0];
      b.max = [0, 0, 0];
    }

    const posBv = pushBufferView(
      new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength),
      34962,
    );
    const posAccIdx = accessors.length;
    accessors.push({
      bufferView: posBv,
      componentType: 5126,
      count: vertCount,
      type: "VEC3",
      min: cleanVec3(b.min),
      max: cleanVec3(b.max),
    });

    const normBv = pushBufferView(
      new Uint8Array(normals.buffer, normals.byteOffset, normals.byteLength),
      34962,
    );
    const normAccIdx = accessors.length;
    accessors.push({
      bufferView: normBv,
      componentType: 5126,
      count: vertCount,
      type: "VEC3",
    });

    // 32-bit indices from 65_535 vertices upward (§5.2 invariant)
    const useUint32 = vertCount >= 65535;
    const idxArray = useUint32 ? indices : new Uint16Array(indices);
    const idxBv = pushBufferView(
      new Uint8Array(idxArray.buffer, idxArray.byteOffset, idxArray.byteLength),
      34963,
    );
    const idxAccIdx = accessors.length;
    accessors.push({
      bufferView: idxBv,
      componentType: useUint32 ? 5125 : 5123,
      count: indices.length,
      type: "SCALAR",
    });

    const primitive: Record<string, unknown> = {
      attributes: {
        POSITION: posAccIdx,
        NORMAL: normAccIdx,
      },
      indices: idxAccIdx,
    };
    if (mesh.materialIndex !== undefined) {
      primitive.material = mesh.materialIndex;
    }
    meshesJson.push({
      name: mesh.key,
      primitives: [primitive],
    });
  }

  // Materials
  const materialsJson = scene.materials.map((m) => ({
    name: m.name,
    pbrMetallicRoughness: {
      baseColorFactor: m.baseColorFactor,
      metallicFactor: m.metallicFactor,
      roughnessFactor: m.roughnessFactor,
    },
  }));

  // Flatten node tree deterministically (pre-order)
  const nodesJson: Record<string, unknown>[] = [];
  const nodeIndexByRef = new Map<SceneNodeIR, number>();
  let instances = 0;
  let renderedTriangles = 0;
  const meshUsageCount = new Map<number, number>();
  const worldBounds = emptyAabb();

  const emitNode = (node: SceneNodeIR, parentMat: Mat4): number => {
    const idx = nodesJson.length;
    nodeIndexByRef.set(node, idx);
    const entry: Record<string, unknown> = {};
    nodesJson.push(entry);

    if (node.name) entry.name = node.name;
    if (node.translation[0] !== 0 || node.translation[1] !== 0 || node.translation[2] !== 0) {
      entry.translation = cleanVec3(node.translation);
    }
    if (node.rotation[0] !== 0 || node.rotation[1] !== 0 || node.rotation[2] !== 0 || node.rotation[3] !== 1) {
      entry.rotation = cleanQuat(node.rotation);
    }
    if (node.scale) {
      entry.scale = cleanVec3(node.scale);
    }

    const localMat = mat4FromTrs(node.translation, node.rotation, node.scale ?? [1, 1, 1]);
    const worldMat = mat4Multiply(parentMat, localMat);

    if (node.meshIndex !== undefined) {
      entry.mesh = node.meshIndex;
      const m = scene.meshes[node.meshIndex];
      if (m) {
        renderedTriangles += m.triangleCount;
        meshUsageCount.set(node.meshIndex, (meshUsageCount.get(node.meshIndex) ?? 0) + 1);
        if (isValidAabb(m.bounds)) {
          mergeAabb(worldBounds, transformAabb(m.bounds, worldMat));
        }
      }
    }

    const extras: Record<string, unknown> = {};
    if (node.occ !== undefined) {
      extras.occ = node.occ;
      instances += 1;
    }
    if (node.item !== undefined) extras.item = node.item;
    if (node.label !== undefined) extras.label = node.label;
    if (node.provisional) extras.provisional = true;
    if (node.anonymous) extras.anonymous = true;
    if (node.decorative) extras.decorative = true;
    if (node.explode) extras.explode = roundTuple3(node.explode, 6);
    if (node.joint) {
      const j: Record<string, unknown> = {
        type: node.joint.type,
        axis: roundTuple3(node.joint.axis, 7),
        anchor: roundTuple3(node.joint.anchor, 7),
        unit: node.joint.unit,
        rest: node.joint.rest,
      };
      if (node.joint.id !== undefined) j.id = node.joint.id;
      if (node.joint.range !== undefined) j.range = [node.joint.range[0], node.joint.range[1]];
      if (node.joint.limits !== undefined) j.limits = [node.joint.limits[0], node.joint.limits[1]];
      extras.joint = j;
    }
    if (node.inertial) {
      const inr: Record<string, unknown> = {
        mass: node.inertial.mass,
        centreOfMass: roundTuple3(node.inertial.centreOfMass, 7),
      };
      if (node.inertial.inertia) {
        inr.inertia = node.inertial.inertia.map((v) => (v === 0 ? 0 : v));
      }
      extras.inertial = inr;
    }
    if (Object.keys(extras).length > 0) entry.extras = extras;

    if (node.children.length > 0) {
      entry.children = node.children.map((c) => emitNode(c, worldMat));
    }
    return idx;
  };

  const identity = mat4FromTrs([0, 0, 0], [0, 0, 0, 1]);
  const rootIndices = scene.roots.map((r) => emitNode(r, identity));

  // Animations (exact min/max on input, NO byteStride on bufferViews)
  const animationsJson: Record<string, unknown>[] = [];
  for (const anim of scene.animations) {
    const samplers: Record<string, unknown>[] = [];
    const channels: Record<string, unknown>[] = [];
    for (const ch of anim.channels) {
      const targetIdx = nodeIndexByRef.get(ch.node);
      if (targetIdx === undefined) continue;
      const times = ch.sampler.times;
      let tMin = Infinity;
      let tMax = -Infinity;
      for (let i = 0; i < times.length; i += 1) {
        const t = times[i]!;
        if (t < tMin) tMin = t;
        if (t > tMax) tMax = t;
      }
      const inBv = pushBufferView(new Uint8Array(times.buffer, times.byteOffset, times.byteLength));
      const inAcc = accessors.length;
      accessors.push({
        bufferView: inBv,
        componentType: 5126,
        count: times.length,
        type: "SCALAR",
        min: [Number.isFinite(tMin) ? tMin : 0],
        max: [Number.isFinite(tMax) ? tMax : 0],
      });

      const vals = ch.sampler.values;
      const outBv = pushBufferView(new Uint8Array(vals.buffer, vals.byteOffset, vals.byteLength));
      const outAcc = accessors.length;
      accessors.push({
        bufferView: outBv,
        componentType: 5126,
        count: times.length,
        type: ch.path === "rotation" ? "VEC4" : "VEC3",
      });

      const samplerIdx = samplers.length;
      samplers.push({
        input: inAcc,
        output: outAcc,
        interpolation: ch.sampler.interpolation ?? "LINEAR",
      });
      channels.push({
        sampler: samplerIdx,
        target: { node: targetIdx, path: ch.path },
      });
    }
    if (channels.length > 0) {
      animationsJson.push({ name: anim.name, samplers, channels });
    }
  }

  const binBytes = binBuilder.finish();
  const estGzip = gzipSync(binBytes, { level: 6 }).byteLength;
  const tier = classifyTier(renderedTriangles, estGzip);

  const assetExtras: Record<string, unknown> = {
    stConventions: ST_CONVENTIONS,
    displayUnit: scene.displayUnit,
    units: "m",
    upAxis: "Y",
    forwardAxis: ST_FORWARD_AXIS,
    conversionForm: ST_CONVERSION_FORM,
    handedness: "right",
    tier,
    source: {
      digest: scene.sourceDigest,
      format: scene.sourceFormat,
      licence: scene.licence,
    },
  };
  if (scene.views.length > 0) {
    assetExtras.views = scene.views;
  }
  if (scene.registration) {
    assetExtras.registration = scene.registration;
  }

  const json: Record<string, unknown> = {
    asset: {
      version: "2.0",
      generator: "@sentropic/scene3d-converter@0.1.0",
      extras: assetExtras,
    },
    scene: 0,
    scenes: [{ nodes: rootIndices }],
    nodes: nodesJson,
    meshes: meshesJson,
    buffers: binBytes.byteLength > 0 ? [{ byteLength: binBytes.byteLength }] : [],
    bufferViews,
    accessors,
  };
  if (materialsJson.length > 0) json.materials = materialsJson;
  if (animationsJson.length > 0) json.animations = animationsJson;

  // Pack GLB 2.0 binary container
  const rawJson = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (rawJson.byteLength % 4)) % 4;
  const jsonLen = rawJson.byteLength + jsonPad;
  const hasBin = binBytes.byteLength > 0;
  const totalLen = 12 + 8 + jsonLen + (hasBin ? 8 + binBytes.byteLength : 0);

  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);

  view.setUint32(12, jsonLen, true);
  view.setUint32(16, GLB_CHUNK_JSON, true);
  out.set(rawJson, 20);
  for (let i = 0; i < jsonPad; i += 1) out[20 + rawJson.byteLength + i] = 0x20;

  if (hasBin) {
    const binHeaderOff = 20 + jsonLen;
    view.setUint32(binHeaderOff, binBytes.byteLength, true);
    view.setUint32(binHeaderOff + 4, GLB_CHUNK_BIN, true);
    out.set(binBytes, binHeaderOff + 8);
  }

  let reusedMeshInstances = 0;
  for (const count of meshUsageCount.values()) {
    if (count > 1) reusedMeshInstances += count - 1;
  }

  const gzipBytes = gzipSync(out, { level: 6 }).byteLength;
  const finalTier = classifyTier(renderedTriangles, gzipBytes);
  const stats: BuildStats = {
    nodes: nodesJson.length,
    instances,
    meshes: meshesJson.length,
    reusedMeshInstances,
    triangles: { stored: storedTriangles, rendered: renderedTriangles },
    tier: finalTier,
    bounds: isValidAabb(worldBounds) ? worldBounds : { min: [0, 0, 0], max: [0, 0, 0] },
  };

  return {
    bytes: out,
    json,
    sha256: sha256Hex(out),
    gzipBytes,
    stats,
  };
}
