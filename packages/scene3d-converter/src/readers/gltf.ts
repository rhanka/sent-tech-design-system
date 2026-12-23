import { parseGlbContainer } from "../checker.js";
import type { MaterialIR, MeshGeometry } from "../ir.js";
import { buildCreaseSplitGeometry } from "./stl.js";

/**
 * Zero-dependency glTF 2.0 / GLB reader for rigid exports (§5.2).
 *
 * Not covered: animations are not decoded, and a mesh whose primitives use several materials is
 * merged under the first one. Both remain available in `json`.
 */

export interface ReadGltfNode {
  index: number;
  name?: string;
  mesh?: number;
  children: number[];
  translation: [number, number, number];
  rotation: [number, number, number, number];
  scale: [number, number, number];
  matrix?: number[];
  extras?: Record<string, unknown>;
}

export interface ReadGltfMesh {
  index: number;
  name?: string;
  materialIndex?: number;
  geometry: MeshGeometry;
}

export interface ReadGltfAsset {
  json: Record<string, unknown>;
  assetExtras: Record<string, unknown>;
  materials: MaterialIR[];
  meshes: ReadGltfMesh[];
  nodes: ReadGltfNode[];
  sceneRoots: number[];
}

const COMP_SIZE: Record<number, number> = {
  5120: 1,
  5121: 1,
  5122: 2,
  5123: 2,
  5125: 4,
  5126: 4,
};

const TYPE_COUNT: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function decodeDataUri(uri: string): Uint8Array | null {
  const match = /^data:[^;,]*;base64,(.*)$/s.exec(uri);
  if (!match) return null;
  return new Uint8Array(Buffer.from(match[1]!, "base64"));
}

export function readAccessorAsFloat32(
  accessor: Record<string, unknown>,
  bufferViews: unknown[],
  buffers: Uint8Array[],
): Float32Array {
  const count = typeof accessor.count === "number" ? accessor.count : 0;
  const type = typeof accessor.type === "string" ? accessor.type : "SCALAR";
  const compType = typeof accessor.componentType === "number" ? accessor.componentType : 5126;
  const numComps = TYPE_COUNT[type] ?? 1;
  const compSize = COMP_SIZE[compType] ?? 4;
  const normalized = accessor.normalized === true;
  const out = new Float32Array(count * numComps);

  const bvIdx = accessor.bufferView;
  if (typeof bvIdx !== "number" || !isRecord(bufferViews[bvIdx])) return out;
  const bv = bufferViews[bvIdx] as Record<string, unknown>;
  const bufIdx = typeof bv.buffer === "number" ? bv.buffer : 0;
  const buf = buffers[bufIdx];
  if (!buf) throw new Error(`Missing buffer ${bufIdx} for accessor`);

  const bvOffset = typeof bv.byteOffset === "number" ? bv.byteOffset : 0;
  const accOffset = typeof accessor.byteOffset === "number" ? accessor.byteOffset : 0;
  const stride = typeof bv.byteStride === "number" && bv.byteStride > 0 ? bv.byteStride : compSize * numComps;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  for (let i = 0; i < count; i += 1) {
    const base = bvOffset + accOffset + i * stride;
    for (let c = 0; c < numComps; c += 1) {
      const pos = base + c * compSize;
      let val = 0;
      switch (compType) {
        case 5126: val = view.getFloat32(pos, true); break;
        case 5120: val = view.getInt8(pos); if (normalized) val = Math.max(val / 127, -1); break;
        case 5121: val = view.getUint8(pos); if (normalized) val = val / 255; break;
        case 5122: val = view.getInt16(pos, true); if (normalized) val = Math.max(val / 32767, -1); break;
        case 5123: val = view.getUint16(pos, true); if (normalized) val = val / 65535; break;
        case 5125: val = view.getUint32(pos, true); break;
        default: throw new Error(`Unsupported accessor componentType: ${compType}`);
      }
      out[i * numComps + c] = val;
    }
  }
  return out;
}

function readAccessorAsUint32(
  accessor: Record<string, unknown>,
  bufferViews: unknown[],
  buffers: Uint8Array[],
): Uint32Array {
  const count = typeof accessor.count === "number" ? accessor.count : 0;
  const compType = typeof accessor.componentType === "number" ? accessor.componentType : 5123;
  const compSize = COMP_SIZE[compType] ?? 2;
  const out = new Uint32Array(count);

  const bvIdx = accessor.bufferView;
  if (typeof bvIdx !== "number" || !isRecord(bufferViews[bvIdx])) return out;
  const bv = bufferViews[bvIdx] as Record<string, unknown>;
  const bufIdx = typeof bv.buffer === "number" ? bv.buffer : 0;
  const buf = buffers[bufIdx];
  if (!buf) throw new Error(`Missing buffer ${bufIdx} for index accessor`);

  const bvOffset = typeof bv.byteOffset === "number" ? bv.byteOffset : 0;
  const accOffset = typeof accessor.byteOffset === "number" ? accessor.byteOffset : 0;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  for (let i = 0; i < count; i += 1) {
    const pos = bvOffset + accOffset + i * compSize;
    switch (compType) {
      case 5121: out[i] = view.getUint8(pos); break;
      case 5123: out[i] = view.getUint16(pos, true); break;
      case 5125: out[i] = view.getUint32(pos, true); break;
      default: throw new Error(`Unsupported index componentType: ${compType}`);
    }
  }
  return out;
}

export function readGlb(bytes: Uint8Array): ReadGltfAsset {
  const parsed = parseGlbContainer(bytes);
  if (!parsed.json || parsed.errors.length > 0) {
    throw new Error(`Invalid GLB: ${parsed.errors.map((e) => e.message).join("; ")}`);
  }
  return readGltfAsset(parsed.json, parsed.bin);
}

export function readGltfAsset(
  json: Record<string, unknown>,
  bin?: Uint8Array,
  resolveUri?: (uri: string) => Uint8Array,
): ReadGltfAsset {
  const rawBuffers = Array.isArray(json.buffers) ? json.buffers : [];
  const buffers: Uint8Array[] = rawBuffers.map((raw, idx) => {
    if (!isRecord(raw)) throw new Error(`Invalid buffers[${idx}]`);
    if (typeof raw.uri === "string") {
      const data = decodeDataUri(raw.uri);
      if (data) return data;
      if (resolveUri) return resolveUri(raw.uri);
      throw new Error(`External glTF buffer URI cannot be resolved without resolveUri: ${raw.uri}`);
    }
    if (idx === 0 && bin !== undefined) return bin;
    throw new Error(`Missing BIN chunk for buffers[${idx}]`);
  });

  const bufferViews = Array.isArray(json.bufferViews) ? json.bufferViews : [];
  const accessors = Array.isArray(json.accessors) ? json.accessors : [];

  const materials: MaterialIR[] = (Array.isArray(json.materials) ? json.materials : []).map((raw, idx) => {
    const m = isRecord(raw) ? raw : {};
    const pbr = isRecord(m.pbrMetallicRoughness) ? m.pbrMetallicRoughness : {};
    const bcf = Array.isArray(pbr.baseColorFactor) && pbr.baseColorFactor.length === 4
      ? (pbr.baseColorFactor.map(Number) as [number, number, number, number])
      : ([0.75, 0.77, 0.8, 1] as [number, number, number, number]);
    return {
      name: typeof m.name === "string" ? m.name : `material-${idx}`,
      baseColorFactor: bcf,
      metallicFactor: typeof pbr.metallicFactor === "number" ? pbr.metallicFactor : 0,
      roughnessFactor: typeof pbr.roughnessFactor === "number" ? pbr.roughnessFactor : 0.8,
    };
  });

  const meshes: ReadGltfMesh[] = [];
  (Array.isArray(json.meshes) ? json.meshes : []).forEach((rawMesh, meshIdx) => {
    if (!isRecord(rawMesh) || !Array.isArray(rawMesh.primitives) || rawMesh.primitives.length === 0) return;

    // Merge multiple primitives of the same glTF mesh into one MeshGeometry for the IR.
    const posChunks: Float32Array[] = [];
    const normChunks: Float32Array[] = [];
    const idxChunks: Uint32Array[] = [];
    let vertexOffset = 0;
    let firstMaterial: number | undefined;

    for (const rawPrim of rawMesh.primitives) {
      if (!isRecord(rawPrim) || !isRecord(rawPrim.attributes)) continue;
      if (firstMaterial === undefined && typeof rawPrim.material === "number") {
        firstMaterial = rawPrim.material;
      }
      const posIdx = rawPrim.attributes.POSITION;
      if (typeof posIdx !== "number" || !isRecord(accessors[posIdx])) continue;
      const positions = readAccessorAsFloat32(accessors[posIdx] as Record<string, unknown>, bufferViews, buffers);
      const vertexCount = positions.length / 3;

      let indices: Uint32Array;
      if (typeof rawPrim.indices === "number" && isRecord(accessors[rawPrim.indices])) {
        indices = readAccessorAsUint32(accessors[rawPrim.indices] as Record<string, unknown>, bufferViews, buffers);
      } else {
        indices = new Uint32Array(vertexCount);
        for (let i = 0; i < vertexCount; i += 1) indices[i] = i;
      }

      let normals: Float32Array;
      const normIdx = rawPrim.attributes.NORMAL;
      if (typeof normIdx === "number" && isRecord(accessors[normIdx])) {
        normals = readAccessorAsFloat32(accessors[normIdx] as Record<string, unknown>, bufferViews, buffers);
        posChunks.push(positions);
        normChunks.push(normals);
        const shifted = new Uint32Array(indices.length);
        for (let i = 0; i < indices.length; i += 1) shifted[i] = indices[i]! + vertexOffset;
        idxChunks.push(shifted);
        vertexOffset += vertexCount;
      } else {
        const rebuilt = buildCreaseSplitGeometry(positions, indices, 35);
        posChunks.push(rebuilt.positions);
        normChunks.push(rebuilt.normals);
        const shifted = new Uint32Array(rebuilt.indices.length);
        for (let i = 0; i < rebuilt.indices.length; i += 1) shifted[i] = rebuilt.indices[i]! + vertexOffset;
        idxChunks.push(shifted);
        vertexOffset += rebuilt.positions.length / 3;
      }
    }

    const totalPos = posChunks.reduce((s, c) => s + c.length, 0);
    const totalIdx = idxChunks.reduce((s, c) => s + c.length, 0);
    const positions = new Float32Array(totalPos);
    const normals = new Float32Array(totalPos);
    const indices = new Uint32Array(totalIdx);
    let po = 0;
    let io = 0;
    for (let i = 0; i < posChunks.length; i += 1) {
      positions.set(posChunks[i]!, po);
      normals.set(normChunks[i]!, po);
      po += posChunks[i]!.length;
      indices.set(idxChunks[i]!, io);
      io += idxChunks[i]!.length;
    }

    const entry: ReadGltfMesh = {
      index: meshIdx,
      geometry: { positions, normals, indices },
    };
    if (typeof rawMesh.name === "string") entry.name = rawMesh.name;
    if (firstMaterial !== undefined) entry.materialIndex = firstMaterial;
    meshes.push(entry);
  });

  const nodes: ReadGltfNode[] = (Array.isArray(json.nodes) ? json.nodes : []).map((raw, idx) => {
    const n = isRecord(raw) ? raw : {};
    const node: ReadGltfNode = {
      index: idx,
      children: Array.isArray(n.children) ? n.children.filter((x): x is number => typeof x === "number") : [],
      translation: Array.isArray(n.translation) && n.translation.length === 3
        ? [Number(n.translation[0]), Number(n.translation[1]), Number(n.translation[2])]
        : [0, 0, 0],
      rotation: Array.isArray(n.rotation) && n.rotation.length === 4
        ? [Number(n.rotation[0]), Number(n.rotation[1]), Number(n.rotation[2]), Number(n.rotation[3])]
        : [0, 0, 0, 1],
      scale: Array.isArray(n.scale) && n.scale.length === 3
        ? [Number(n.scale[0]), Number(n.scale[1]), Number(n.scale[2])]
        : [1, 1, 1],
    };
    if (typeof n.name === "string") node.name = n.name;
    if (typeof n.mesh === "number") node.mesh = n.mesh;
    if (Array.isArray(n.matrix) && n.matrix.length === 16) node.matrix = n.matrix.map(Number);
    if (isRecord(n.extras)) node.extras = n.extras;
    return node;
  });

  const scenes = Array.isArray(json.scenes) ? json.scenes : [];
  const defaultSceneIdx = typeof json.scene === "number" ? json.scene : 0;
  const sceneObj = scenes[defaultSceneIdx];
  const sceneRoots = isRecord(sceneObj) && Array.isArray(sceneObj.nodes)
    ? sceneObj.nodes.filter((x): x is number => typeof x === "number")
    : [];

  const assetObj = isRecord(json.asset) ? json.asset : {};
  const assetExtras = isRecord(assetObj.extras) ? assetObj.extras : {};

  return { json, assetExtras, materials, meshes, nodes, sceneRoots };
}
