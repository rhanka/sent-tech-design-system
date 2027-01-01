import { createHash } from "node:crypto";
import { ST_CONVENTIONS, ST_CONVERSION_FORM, ST_FORWARD_AXIS, isNumber6, isQuat, isVec3 } from "./ir.js";
import { Z_UP_TO_Y_UP_QUAT, mat4Determinant3, mat4ScaleFactors, quatNormalize, vec3Length } from "./math.js";

/**
 * st-gltf/1 conventions & writer-invariants checker (§5.1, §5.2).
 * Fails closed on:
 * - invalid GLB header / truncated chunks / invalid JSON
 * - missing or wrong asset.extras.stConventions, forwardAxis, conversionForm
 * - wrong asset.extras.units, upAxis, handedness
 * - a root node with the abandoned root-only Z-up -> Y-up rotation, which contradicts "per-piece"
 * - unknown required extensions or any compressed-format extension (Draco, meshopt, KTX2, etc.)
 * - forbidden image MIME types (anything outside image/png, image/jpeg)
 * - missing or blank extras.occ / extras.item / extras.label, or duplicate extras.occ
 * - non-unit scale on instance nodes, or dequantisation scale outside a childless geometry holder
 * - invalid joint / explode / inertial extras
 * - missing min/max on POSITION or animation input accessors
 * - byteStride on index or animation bufferViews
 * - 16-bit indices when vertex count >= 65_535
 * - hierarchy cycles or duplicate child links
 */

export const GLB_MAGIC = 0x46546c67; // "glTF"
export const GLB_CHUNK_JSON = 0x4e4f534a; // "JSON"
export const GLB_CHUNK_BIN = 0x004e4942; // "BIN\0"

export const ALLOWED_REQUIRED_EXTENSIONS: ReadonlySet<string> = new Set([
  "KHR_mesh_quantization",
]);

export const FORBIDDEN_COMPRESSED_EXTENSIONS: ReadonlySet<string> = new Set([
  "KHR_draco_mesh_compression",
  "EXT_meshopt_compression",
  "KHR_texture_basisu",
  "KHR_texture_webp",
  "EXT_texture_webp",
  "MSFT_texture_dds",
  "KHR_meshopt_compression",
]);

export const ALLOWED_IMAGE_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
]);

const VALID_JOINT_TYPES = new Set(["hinge", "slide", "fixed", "ball", "free"]);

const COMPONENT_BYTE_SIZE: Record<number, number> = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4, // FLOAT
};

const TYPE_COMPONENT_COUNT: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

export type CheckSeverity = "error" | "warning";

export interface CheckIssue {
  code: string;
  severity: CheckSeverity;
  message: string;
  path?: string;
}

export interface CheckOptions {
  /** Reject mesh-bearing nodes without extras.occ unless decorative or a valid dequant holder. Default: true. */
  requireAllMeshNodesIdentified?: boolean;
  /** Treat unknown non-compressed extensionsUsed as errors instead of warnings. Default: false. */
  strictUnknownUsedExtensions?: boolean;
  /** Verify accessor min/max against actual BIN data when available. Default: true. */
  verifyAccessorBounds?: boolean;
}

export interface CheckStats {
  nodes: number;
  identifiedNodes: number;
  decorativeNodes: number;
  dequantHolders: number;
  meshes: number;
  meshInstances: number;
  duplicateMeshes: number;
  storedTriangles: number;
  renderedTriangles: number;
  vertices: number;
  extensionsUsed: string[];
  extensionsRequired: string[];
  joints: number;
  explodeVectors: number;
  inertialNodes: number;
}

export interface CheckReport {
  ok: boolean;
  errors: CheckIssue[];
  warnings: CheckIssue[];
  stats: CheckStats;
}

export interface ParsedGlbContainer {
  json: Record<string, unknown> | null;
  bin: Uint8Array | undefined;
  errors: CheckIssue[];
}

function emptyStats(): CheckStats {
  return {
    nodes: 0,
    identifiedNodes: 0,
    decorativeNodes: 0,
    dequantHolders: 0,
    meshes: 0,
    meshInstances: 0,
    duplicateMeshes: 0,
    storedTriangles: 0,
    renderedTriangles: 0,
    vertices: 0,
    extensionsUsed: [],
    extensionsRequired: [],
    joints: 0,
    explodeVectors: 0,
    inertialNodes: 0,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isUnitScale(scale: unknown, tol = 1e-6): boolean {
  if (!Array.isArray(scale) || scale.length !== 3) return false;
  return scale.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v - 1) <= tol);
}

/** Parse and strictly validate the 12-byte GLB header and its JSON/BIN chunks. */
export function parseGlbContainer(bytes: Uint8Array): ParsedGlbContainer {
  const errors: CheckIssue[] = [];
  if (bytes.byteLength < 12) {
    errors.push({ code: "GLB_TRUNCATED", severity: "error", message: `GLB header truncated (${bytes.byteLength} < 12 bytes)` });
    return { json: null, bin: undefined, errors };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC) {
    errors.push({ code: "GLB_MAGIC", severity: "error", message: `Invalid GLB magic: 0x${magic.toString(16)}` });
    return { json: null, bin: undefined, errors };
  }
  const version = view.getUint32(4, true);
  if (version !== 2) {
    errors.push({ code: "GLB_VERSION", severity: "error", message: `Unsupported GLB version: ${version} (expected 2)` });
    return { json: null, bin: undefined, errors };
  }
  const declaredLength = view.getUint32(8, true);
  if (declaredLength !== bytes.byteLength) {
    errors.push({
      code: "GLB_LENGTH",
      severity: "error",
      message: `GLB length mismatch: header declares ${declaredLength}, buffer has ${bytes.byteLength}`,
    });
    return { json: null, bin: undefined, errors };
  }

  let offset = 12;
  let json: Record<string, unknown> | null = null;
  let bin: Uint8Array | undefined;
  let chunkIndex = 0;

  while (offset < bytes.byteLength) {
    if (offset + 8 > bytes.byteLength) {
      errors.push({ code: "GLB_CHUNK_TRUNCATED", severity: "error", message: `Truncated chunk header at byte ${offset}` });
      break;
    }
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    offset += 8;

    if (chunkLength % 4 !== 0) {
      errors.push({ code: "GLB_CHUNK_ALIGNMENT", severity: "error", message: `Chunk ${chunkIndex} length ${chunkLength} is not 4-byte aligned` });
    }
    if (offset + chunkLength > bytes.byteLength) {
      errors.push({ code: "GLB_CHUNK_TRUNCATED", severity: "error", message: `Chunk ${chunkIndex} extends past EOF` });
      break;
    }
    const chunkBytes = bytes.subarray(offset, offset + chunkLength);
    offset += chunkLength;

    if (chunkIndex === 0) {
      if (chunkType !== GLB_CHUNK_JSON) {
        errors.push({ code: "GLB_FIRST_CHUNK", severity: "error", message: `First GLB chunk must be JSON (got 0x${chunkType.toString(16)})` });
        break;
      }
      try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(chunkBytes);
        const parsed: unknown = JSON.parse(text);
        if (!isRecord(parsed)) {
          errors.push({ code: "GLB_JSON_INVALID", severity: "error", message: "GLB JSON chunk root must be an object" });
        } else {
          json = parsed;
        }
      } catch (err) {
        errors.push({
          code: "GLB_JSON_INVALID",
          severity: "error",
          message: `Invalid GLB JSON chunk: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    } else if (chunkType === GLB_CHUNK_BIN) {
      if (bin !== undefined) {
        errors.push({ code: "GLB_DUPLICATE_BIN", severity: "error", message: "Multiple BIN chunks are not allowed in GLB 2.0" });
      } else {
        bin = chunkBytes;
      }
    }
    chunkIndex += 1;
  }

  if (!json && errors.length === 0) {
    errors.push({ code: "GLB_MISSING_JSON", severity: "error", message: "GLB has no JSON chunk" });
  }
  return { json, bin, errors };
}

function readAccessorFloatComponent(
  accessor: Record<string, unknown>,
  bv: Record<string, unknown>,
  bin: Uint8Array,
  elementIndex: number,
  compIndex: number,
): number | null {
  const componentType = accessor.componentType;
  const type = accessor.type;
  if (typeof componentType !== "number" || typeof type !== "string") return null;
  const compSize = COMPONENT_BYTE_SIZE[componentType];
  const compCount = TYPE_COMPONENT_COUNT[type];
  if (!compSize || !compCount) return null;

  const bvOffset = typeof bv.byteOffset === "number" ? bv.byteOffset : 0;
  const accOffset = typeof accessor.byteOffset === "number" ? accessor.byteOffset : 0;
  const stride = typeof bv.byteStride === "number" && bv.byteStride > 0 ? bv.byteStride : compSize * compCount;
  const bytePos = bvOffset + accOffset + elementIndex * stride + compIndex * compSize;
  if (bytePos + compSize > bin.byteLength) return null;
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  switch (componentType) {
    case 5126:
      return view.getFloat32(bytePos, true);
    case 5120:
      return view.getInt8(bytePos);
    case 5121:
      return view.getUint8(bytePos);
    case 5122:
      return view.getInt16(bytePos, true);
    case 5123:
      return view.getUint16(bytePos, true);
    case 5125:
      return view.getUint32(bytePos, true);
    default:
      return null;
  }
}

export function checkGlb(bytes: Uint8Array, options: CheckOptions = {}): CheckReport {
  const parsed = parseGlbContainer(bytes);
  if (!parsed.json || parsed.errors.length > 0) {
    return { ok: false, errors: parsed.errors, warnings: [], stats: emptyStats() };
  }
  return checkGltf(parsed.json, parsed.bin, options);
}

export function checkGltf(
  json: Record<string, unknown>,
  bin?: Uint8Array,
  options: CheckOptions = {},
): CheckReport {
  const requireAllMeshNodesIdentified = options.requireAllMeshNodesIdentified ?? true;
  const strictUnknownUsedExtensions = options.strictUnknownUsedExtensions ?? false;
  const verifyAccessorBounds = options.verifyAccessorBounds ?? true;

  const errors: CheckIssue[] = [];
  const warnings: CheckIssue[] = [];
  const stats = emptyStats();

  const pushError = (code: string, message: string, path?: string) => {
    const issue: CheckIssue = { code, severity: "error", message };
    if (path !== undefined) issue.path = path;
    errors.push(issue);
  };
  const pushWarning = (code: string, message: string, path?: string) => {
    const issue: CheckIssue = { code, severity: "warning", message };
    if (path !== undefined) issue.path = path;
    warnings.push(issue);
  };

  // 1. Asset header, conventions, units, axis, handedness (§5.1 rule 1)
  const asset = isRecord(json.asset) ? json.asset : null;
  if (!asset || asset.version !== "2.0") {
    pushError("ASSET_VERSION", `asset.version must be "2.0"`, "asset.version");
  }
  const assetExtras = asset && isRecord(asset.extras) ? asset.extras : null;
  if (!assetExtras || assetExtras.stConventions !== ST_CONVENTIONS) {
    pushError(
      "ASSET_CONVENTIONS",
      `asset.extras.stConventions must be "${ST_CONVENTIONS}"`,
      "asset.extras.stConventions",
    );
  }
  if (assetExtras) {
    if (assetExtras.units !== undefined && assetExtras.units !== "m") {
      pushError(
        "ASSET_UNITS",
        `Geometry units must be "m" (got ${JSON.stringify(assetExtras.units)}); use displayUnit for UI display`,
        "asset.extras.units",
      );
    }
    if (
      assetExtras.upAxis !== undefined &&
      assetExtras.upAxis !== "Y" &&
      assetExtras.upAxis !== "+Y"
    ) {
      pushError(
        "ASSET_AXIS",
        `Up axis must be "Y" / "+Y" (got ${JSON.stringify(assetExtras.upAxis)})`,
        "asset.extras.upAxis",
      );
    }
    if (assetExtras.forwardAxis !== ST_FORWARD_AXIS) {
      pushError(
        "ASSET_FORWARD_AXIS",
        `asset.extras.forwardAxis must be "${ST_FORWARD_AXIS}" (got ${JSON.stringify(assetExtras.forwardAxis)})`,
        "asset.extras.forwardAxis",
      );
    }
    if (assetExtras.conversionForm !== ST_CONVERSION_FORM) {
      pushError(
        "ASSET_CONVERSION_FORM",
        `asset.extras.conversionForm must be "${ST_CONVERSION_FORM}" (got ${JSON.stringify(assetExtras.conversionForm)})`,
        "asset.extras.conversionForm",
      );
    }
    if (assetExtras.handedness !== undefined && assetExtras.handedness !== "right") {
      pushError(
        "ASSET_HANDEDNESS",
        `Handedness must be "right" (got ${JSON.stringify(assetExtras.handedness)})`,
        "asset.extras.handedness",
      );
    }
    if (assetExtras.displayUnit !== undefined && !isNonEmptyString(assetExtras.displayUnit)) {
      pushError(
        "ASSET_DISPLAY_UNIT",
        "asset.extras.displayUnit must be a non-empty string when present",
        "asset.extras.displayUnit",
      );
    }
  }

  // 2. Extensions — fail closed on unknown required and any compressed-format extension (§5.1 rule 7)
  const extensionsRequired = Array.isArray(json.extensionsRequired)
    ? json.extensionsRequired.filter((x): x is string => typeof x === "string")
    : [];
  const extensionsUsed = Array.isArray(json.extensionsUsed)
    ? json.extensionsUsed.filter((x): x is string => typeof x === "string")
    : [];
  stats.extensionsRequired = [...extensionsRequired];
  stats.extensionsUsed = [...extensionsUsed];

  for (const ext of extensionsRequired) {
    if (FORBIDDEN_COMPRESSED_EXTENSIONS.has(ext)) {
      pushError(
        "FORBIDDEN_EXTENSION",
        `Compressed extension "${ext}" is forbidden in ${ST_CONVENTIONS} (no WASM decoders)`,
        "extensionsRequired",
      );
    } else if (!ALLOWED_REQUIRED_EXTENSIONS.has(ext)) {
      pushError(
        "UNKNOWN_REQUIRED_EXTENSION",
        `Unknown required extension "${ext}" is not allowed in ${ST_CONVENTIONS}`,
        "extensionsRequired",
      );
    }
  }
  for (const ext of extensionsUsed) {
    if (FORBIDDEN_COMPRESSED_EXTENSIONS.has(ext)) {
      if (!extensionsRequired.includes(ext)) {
        pushError(
          "FORBIDDEN_EXTENSION",
          `Compressed extension "${ext}" is forbidden in ${ST_CONVENTIONS} (no WASM decoders)`,
          "extensionsUsed",
        );
      }
    } else if (!ALLOWED_REQUIRED_EXTENSIONS.has(ext)) {
      if (strictUnknownUsedExtensions) {
        pushError(
          "UNKNOWN_USED_EXTENSION",
          `Unknown extension "${ext}" in extensionsUsed is rejected in strict mode`,
          "extensionsUsed",
        );
      } else {
        pushWarning(
          "UNKNOWN_USED_EXTENSION",
          `Extension "${ext}" in extensionsUsed is not in the ${ST_CONVENTIONS} allow-list`,
          "extensionsUsed",
        );
      }
    }
  }

  // 3. Images — PNG or JPEG only (§5.1 rule 7)
  const images = Array.isArray(json.images) ? json.images : [];
  images.forEach((rawImg, idx) => {
    if (!isRecord(rawImg)) return;
    if (rawImg.mimeType !== undefined) {
      if (typeof rawImg.mimeType !== "string" || !ALLOWED_IMAGE_MIME_TYPES.has(rawImg.mimeType)) {
        pushError(
          "FORBIDDEN_IMAGE_MIME",
          `Image ${idx} uses disallowed mimeType ${JSON.stringify(rawImg.mimeType)} (only image/png, image/jpeg allowed)`,
          `images[${idx}].mimeType`,
        );
      }
    } else if (typeof rawImg.uri === "string" && /\.(ktx2?|dds|webp)(\?|$)/i.test(rawImg.uri)) {
      pushError(
        "FORBIDDEN_IMAGE_MIME",
        `Image ${idx} URI "${rawImg.uri}" appears to be a disallowed compressed format`,
        `images[${idx}].uri`,
      );
    }
  });

  // 4. Buffers, bufferViews, accessors, meshes & writer invariants (§5.2)
  const buffers = Array.isArray(json.buffers) ? json.buffers : [];
  const bufferViews = Array.isArray(json.bufferViews) ? json.bufferViews : [];
  const accessors = Array.isArray(json.accessors) ? json.accessors : [];
  const meshes = Array.isArray(json.meshes) ? json.meshes : [];
  const nodes = Array.isArray(json.nodes) ? json.nodes : [];
  const animations = Array.isArray(json.animations) ? json.animations : [];

  stats.nodes = nodes.length;
  stats.meshes = meshes.length;

  // Validate bufferView bounds against BIN when provided
  bufferViews.forEach((rawBv, idx) => {
    if (!isRecord(rawBv)) {
      pushError("INVALID_BUFFER_VIEW", `bufferViews[${idx}] must be an object`, `bufferViews[${idx}]`);
      return;
    }
    const bufIdx = typeof rawBv.buffer === "number" ? rawBv.buffer : -1;
    const byteOffset = typeof rawBv.byteOffset === "number" ? rawBv.byteOffset : 0;
    const byteLength = typeof rawBv.byteLength === "number" ? rawBv.byteLength : -1;
    if (bufIdx < 0 || bufIdx >= buffers.length) {
      pushError("INVALID_BUFFER_VIEW", `bufferViews[${idx}] references invalid buffer ${bufIdx}`, `bufferViews[${idx}]`);
    }
    if (byteOffset < 0 || byteLength < 0) {
      pushError("INVALID_BUFFER_VIEW", `bufferViews[${idx}] has negative offset or length`, `bufferViews[${idx}]`);
    }
    if (bufIdx === 0 && bin !== undefined && byteOffset + byteLength > bin.byteLength) {
      pushError(
        "BUFFER_VIEW_OOB",
        `bufferViews[${idx}] (${byteOffset}+${byteLength}) exceeds BIN length (${bin.byteLength})`,
        `bufferViews[${idx}]`,
      );
    }
  });

  const meshTriangles: number[] = [];
  const meshHashes = new Map<string, number>();

  meshes.forEach((rawMesh, meshIdx) => {
    if (!isRecord(rawMesh) || !Array.isArray(rawMesh.primitives)) {
      pushError("INVALID_MESH", `meshes[${meshIdx}] must contain a primitives array`, `meshes[${meshIdx}]`);
      meshTriangles.push(0);
      return;
    }
    let trisForMesh = 0;
    const hasher = createHash("sha256");

    rawMesh.primitives.forEach((rawPrim, primIdx) => {
      const pPath = `meshes[${meshIdx}].primitives[${primIdx}]`;
      if (!isRecord(rawPrim) || !isRecord(rawPrim.attributes)) {
        pushError("INVALID_PRIMITIVE", `${pPath} missing attributes object`, pPath);
        return;
      }
      const mode = rawPrim.mode === undefined ? 4 : rawPrim.mode;
      const posIdx = rawPrim.attributes.POSITION;
      if (typeof posIdx !== "number" || !isRecord(accessors[posIdx])) {
        pushError("MISSING_POSITION", `${pPath} missing valid POSITION accessor`, pPath);
        return;
      }
      const posAcc = accessors[posIdx] as Record<string, unknown>;
      const vertexCount = typeof posAcc.count === "number" ? posAcc.count : 0;
      stats.vertices += vertexCount;

      // POSITION min/max invariant (§5.2)
      if (!isVec3(posAcc.min) || !isVec3(posAcc.max)) {
        pushError(
          "MISSING_POSITION_BOUNDS",
          `POSITION accessor ${posIdx} (${pPath}) must carry finite 3-element min and max`,
          `accessors[${posIdx}]`,
        );
      } else if (bin !== undefined && verifyAccessorBounds && typeof posAcc.bufferView === "number") {
        const bv = bufferViews[posAcc.bufferView];
        if (isRecord(bv) && vertexCount > 0) {
          let minX = Infinity, minY = Infinity, minZ = Infinity;
          let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
          for (let i = 0; i < vertexCount; i += 1) {
            const x = readAccessorFloatComponent(posAcc, bv, bin, i, 0);
            const y = readAccessorFloatComponent(posAcc, bv, bin, i, 1);
            const z = readAccessorFloatComponent(posAcc, bv, bin, i, 2);
            if (x === null || y === null || z === null) {
              pushError("ACCESSOR_OOB", `POSITION accessor ${posIdx} extends past BIN buffer`, `accessors[${posIdx}]`);
              break;
            }
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
          }
          const tol = 1e-4;
          if (
            Number.isFinite(minX) &&
            (Math.abs(posAcc.min[0] - minX) > tol ||
              Math.abs(posAcc.min[1] - minY) > tol ||
              Math.abs(posAcc.min[2] - minZ) > tol ||
              Math.abs(posAcc.max[0] - maxX) > tol ||
              Math.abs(posAcc.max[1] - maxY) > tol ||
              Math.abs(posAcc.max[2] - maxZ) > tol)
          ) {
            pushError(
              "POSITION_BOUNDS_MISMATCH",
              `POSITION accessor ${posIdx} min/max does not match vertex data`,
              `accessors[${posIdx}]`,
            );
          }
        }
      }

      // Hash geometry for duplicate mesh detection
      hasher.update(`${mode}:${vertexCount}:`);
      if (bin !== undefined && typeof posAcc.bufferView === "number") {
        const bv = bufferViews[posAcc.bufferView];
        if (isRecord(bv)) {
          const bo = typeof bv.byteOffset === "number" ? bv.byteOffset : 0;
          const bl = typeof bv.byteLength === "number" ? bv.byteLength : 0;
          if (bo + bl <= bin.byteLength) hasher.update(bin.subarray(bo, bo + bl));
        }
      } else {
        hasher.update(`posAcc=${posIdx}:`);
      }

      const normIdx = rawPrim.attributes.NORMAL;
      if (typeof normIdx === "number" && isRecord(accessors[normIdx])) {
        const normAcc = accessors[normIdx] as Record<string, unknown>;
        if (bin !== undefined && typeof normAcc.bufferView === "number") {
          const bv = bufferViews[normAcc.bufferView];
          if (isRecord(bv)) {
            const bo = typeof bv.byteOffset === "number" ? bv.byteOffset : 0;
            const bl = typeof bv.byteLength === "number" ? bv.byteLength : 0;
            if (bo + bl <= bin.byteLength) hasher.update(bin.subarray(bo, bo + bl));
          }
        } else {
          hasher.update(`normAcc=${normIdx}:`);
        }
      }

      // Indices invariants (§5.2)
      if (typeof rawPrim.indices === "number") {
        const idxAcc = accessors[rawPrim.indices];
        if (!isRecord(idxAcc)) {
          pushError("INVALID_INDEX_ACCESSOR", `${pPath} indices accessor ${rawPrim.indices} missing`, pPath);
        } else {
          const count = typeof idxAcc.count === "number" ? idxAcc.count : 0;
          if (mode === 4) trisForMesh += Math.floor(count / 3);
          const compType = idxAcc.componentType;
          if (vertexCount >= 65535 && compType !== 5125) {
            pushError(
              "INDEX_WIDTH_TOO_SMALL",
              `${pPath} has ${vertexCount} vertices (>= 65535) and must use UNSIGNED_INT (5125) indices`,
              `accessors[${rawPrim.indices}]`,
            );
          }
          if (typeof idxAcc.bufferView === "number") {
            const bv = bufferViews[idxAcc.bufferView];
            if (isRecord(bv) && bv.byteStride !== undefined) {
              pushError(
                "INDEX_BUFFER_STRIDE",
                `Index bufferView ${idxAcc.bufferView} (${pPath}) must not define byteStride`,
                `bufferViews[${idxAcc.bufferView}]`,
              );
            }
            if (bin !== undefined && isRecord(bv)) {
              const bo = typeof bv.byteOffset === "number" ? bv.byteOffset : 0;
              const bl = typeof bv.byteLength === "number" ? bv.byteLength : 0;
              if (bo + bl <= bin.byteLength) hasher.update(bin.subarray(bo, bo + bl));
            }
          }
        }
      } else if (mode === 4) {
        trisForMesh += Math.floor(vertexCount / 3);
      }
    });

    meshTriangles.push(trisForMesh);
    stats.storedTriangles += trisForMesh;

    const digest = hasher.digest("hex");
    if (meshHashes.has(digest)) {
      stats.duplicateMeshes += 1;
      pushWarning(
        "DUPLICATE_MESH_GEOMETRY",
        `meshes[${meshIdx}] duplicates meshes[${meshHashes.get(digest)}]; reuse one mesh index`,
        `meshes[${meshIdx}]`,
      );
    } else {
      meshHashes.set(digest, meshIdx);
    }
  });

  // Animation invariants (§5.2)
  animations.forEach((rawAnim, animIdx) => {
    if (!isRecord(rawAnim)) return;
    const samplers = Array.isArray(rawAnim.samplers) ? rawAnim.samplers : [];
    samplers.forEach((rawSampler, sIdx) => {
      if (!isRecord(rawSampler)) return;
      const aPath = `animations[${animIdx}].samplers[${sIdx}]`;
      const inputIdx = rawSampler.input;
      const outputIdx = rawSampler.output;

      if (typeof inputIdx === "number" && isRecord(accessors[inputIdx])) {
        const acc = accessors[inputIdx] as Record<string, unknown>;
        const minArr = acc.min;
        const maxArr = acc.max;
        if (
          !Array.isArray(minArr) || minArr.length !== 1 || typeof minArr[0] !== "number" || !Number.isFinite(minArr[0]) ||
          !Array.isArray(maxArr) || maxArr.length !== 1 || typeof maxArr[0] !== "number" || !Number.isFinite(maxArr[0])
        ) {
          pushError(
            "MISSING_ANIMATION_INPUT_BOUNDS",
            `Animation input accessor ${inputIdx} (${aPath}) must define finite 1-element min and max`,
            `accessors[${inputIdx}]`,
          );
        }
        if (typeof acc.bufferView === "number") {
          const bv = bufferViews[acc.bufferView];
          if (isRecord(bv) && bv.byteStride !== undefined) {
            pushError(
              "ANIMATION_BUFFER_STRIDE",
              `Animation input bufferView ${acc.bufferView} (${aPath}) must not define byteStride`,
              `bufferViews[${acc.bufferView}]`,
            );
          }
        }
      }
      if (typeof outputIdx === "number" && isRecord(accessors[outputIdx])) {
        const acc = accessors[outputIdx] as Record<string, unknown>;
        if (typeof acc.bufferView === "number") {
          const bv = bufferViews[acc.bufferView];
          if (isRecord(bv) && bv.byteStride !== undefined) {
            pushError(
              "ANIMATION_BUFFER_STRIDE",
              `Animation output bufferView ${acc.bufferView} (${aPath}) must not define byteStride`,
              `bufferViews[${acc.bufferView}]`,
            );
          }
        }
      }
    });
  });

  // 5. Node graph: parent map, cycles, identity, labels, scale, dequant holder, extras (§5.1)
  const parentOf = new Map<number, number>();
  nodes.forEach((rawNode, nodeIdx) => {
    if (!isRecord(rawNode)) {
      pushError("INVALID_NODE", `nodes[${nodeIdx}] must be an object`, `nodes[${nodeIdx}]`);
      return;
    }
    if (Array.isArray(rawNode.children)) {
      for (const child of rawNode.children) {
        if (typeof child !== "number" || child < 0 || child >= nodes.length || !Number.isInteger(child)) {
          pushError("INVALID_CHILD", `nodes[${nodeIdx}] references invalid child ${String(child)}`, `nodes[${nodeIdx}]`);
          continue;
        }
        if (parentOf.has(child)) {
          pushError("MULTIPLE_PARENTS", `nodes[${child}] has multiple parents`, `nodes[${child}]`);
        } else {
          parentOf.set(child, nodeIdx);
        }
      }
    }
  });

  // Cycle check
  const visitState = new Uint8Array(nodes.length); // 0=unvisited, 1=visiting, 2=done
  const checkCycle = (idx: number) => {
    if (visitState[idx] === 2) return;
    if (visitState[idx] === 1) {
      pushError("NODE_CYCLE", `Cycle detected in node hierarchy at nodes[${idx}]`, `nodes[${idx}]`);
      return;
    }
    visitState[idx] = 1;
    const rawNode = nodes[idx];
    if (isRecord(rawNode) && Array.isArray(rawNode.children)) {
      for (const child of rawNode.children) {
        if (typeof child === "number" && child >= 0 && child < nodes.length) checkCycle(child);
      }
    }
    visitState[idx] = 2;
  };
  for (let i = 0; i < nodes.length; i += 1) checkCycle(i);

  const seenOcc = new Map<string, number>();

  nodes.forEach((rawNode, nodeIdx) => {
    if (!isRecord(rawNode)) return;
    const nPath = `nodes[${nodeIdx}]`;
    const extras = isRecord(rawNode.extras) ? rawNode.extras : {};
    const hasMesh = typeof rawNode.mesh === "number";
    const children = Array.isArray(rawNode.children) ? rawNode.children : [];
    const isDecorative = extras.decorative === true;
    const hasOcc = extras.occ !== undefined;
    const hasItem = extras.item !== undefined;
    const hasLabel = extras.label !== undefined;
    const hasIdentityMetadata =
      hasOcc ||
      hasItem ||
      hasLabel ||
      extras.joint !== undefined ||
      extras.explode !== undefined ||
      extras.inertial !== undefined;

    const parentIdx = parentOf.get(nodeIdx);
    const parentRaw = parentIdx !== undefined ? nodes[parentIdx] : undefined;

    // A root carrying the change of basis itself means local axes were left Z-up.
    if (parentIdx === undefined && isQuat(rawNode.rotation)) {
      const q = quatNormalize(rawNode.rotation);
      if (q.every((v, i) => Math.abs(v - Z_UP_TO_Y_UP_QUAT[i]!) <= 1e-5)) {
        pushError(
          "ROOT_ONLY_ROTATION",
          `${nPath} is a root with the Z-up -> Y-up rotation; ${ST_CONVENTIONS} requires the "${ST_CONVERSION_FORM}" conversion`,
          `${nPath}.rotation`,
        );
      }
    }

    const parentExtras = isRecord(parentRaw) && isRecord(parentRaw.extras) ? parentRaw.extras : undefined;
    const parentIsIdentified = parentExtras !== undefined && isNonEmptyString(parentExtras.occ);

    const hasNonUnitScale =
      (rawNode.scale !== undefined && !isUnitScale(rawNode.scale)) ||
      (Array.isArray(rawNode.matrix) &&
        rawNode.matrix.length === 16 &&
        (() => {
          const m = rawNode.matrix.map(Number);
          if (m.some((v) => !Number.isFinite(v))) return true;
          const [sx, sy, sz] = mat4ScaleFactors(m);
          const det = mat4Determinant3(m);
          return (
            Math.abs(sx - 1) > 1e-5 ||
            Math.abs(sy - 1) > 1e-5 ||
            Math.abs(sz - 1) > 1e-5 ||
            Math.abs(det - 1) > 1e-5
          );
        })());

    // Is this a childless geometry-holder node for dequantisation (§5.1 rule 8)?
    const isCandidateHolder = hasMesh && !hasOcc && !hasIdentityMetadata && !isDecorative;
    const isValidDequantHolder =
      isCandidateHolder && children.length === 0 && (parentIsIdentified || extras.dequantHolder === true);

    if (isValidDequantHolder && hasNonUnitScale) {
      stats.dequantHolders += 1;
    }

    if (hasMesh) {
      const mIdx = rawNode.mesh as number;
      if (mIdx < 0 || mIdx >= meshes.length) {
        pushError("INVALID_MESH_REF", `${nPath} references invalid mesh ${mIdx}`, nPath);
      } else {
        stats.meshInstances += 1;
        stats.renderedTriangles += meshTriangles[mIdx] ?? 0;
      }
    }

    if (isDecorative && !hasIdentityMetadata) {
      stats.decorativeNodes += 1;
      return;
    }

    // Check scale rules
    if (hasOcc || hasIdentityMetadata) {
      if (hasNonUnitScale) {
        pushError(
          "INSTANCE_SCALE",
          `${nPath} is an identified instance node and must not carry non-unit scale`,
          nPath,
        );
      }
    } else if (hasNonUnitScale) {
      if (!isValidDequantHolder) {
        pushError(
          "DEQUANT_HOLDER_INVALID",
          `${nPath} has non-unit scale without extras.occ; scale is only permitted on a childless geometry-holder node under an identified parent`,
          nPath,
        );
      }
    }

    // Check mandatory identity & label fields (§5.1 rule 2)
    if (hasIdentityMetadata) {
      stats.identifiedNodes += 1;
      if (!isNonEmptyString(extras.occ)) {
        pushError("MISSING_OCC", `${nPath} must carry a non-empty string extras.occ`, `${nPath}.extras.occ`);
      } else {
        const prev = seenOcc.get(extras.occ);
        if (prev !== undefined) {
          pushError(
            "DUPLICATE_OCC",
            `${nPath} duplicates extras.occ "${extras.occ}" already used on nodes[${prev}]`,
            `${nPath}.extras.occ`,
          );
        } else {
          seenOcc.set(extras.occ, nodeIdx);
        }
      }
      if (!isNonEmptyString(extras.item)) {
        pushError("MISSING_ITEM", `${nPath} must carry a non-empty string extras.item`, `${nPath}.extras.item`);
      }
      if (!isNonEmptyString(extras.label)) {
        pushError("MISSING_LABEL", `${nPath} must carry a non-empty string extras.label`, `${nPath}.extras.label`);
      }
    } else if (hasMesh && requireAllMeshNodesIdentified && !isValidDequantHolder) {
      pushError(
        "MISSING_OCC",
        `${nPath} carries mesh ${rawNode.mesh} without extras.occ (mark extras.decorative: true if non-pickable decoration)`,
        `${nPath}.extras.occ`,
      );
    }

    // Validate extras.joint (§5.1 rule 4, §22.3.1)
    if (extras.joint !== undefined) {
      const j = extras.joint;
      if (!isRecord(j)) {
        pushError("INVALID_JOINT", `${nPath}.extras.joint must be an object`, `${nPath}.extras.joint`);
      } else {
        stats.joints += 1;
        if (typeof j.type !== "string" || !VALID_JOINT_TYPES.has(j.type)) {
          pushError("INVALID_JOINT", `${nPath}.extras.joint.type is invalid (${String(j.type)})`, `${nPath}.extras.joint.type`);
        } else if (j.type === "hinge" || j.type === "slide") {
          if (!isVec3(j.axis) || vec3Length(j.axis) <= 1e-6) {
            pushError("INVALID_JOINT", `${nPath}.extras.joint.axis must be a non-zero 3-vector`, `${nPath}.extras.joint.axis`);
          }
        }
        if (j.anchor !== undefined && !isVec3(j.anchor)) {
          pushError("INVALID_JOINT", `${nPath}.extras.joint.anchor must be a finite 3-vector`, `${nPath}.extras.joint.anchor`);
        }
        const range = j.range ?? j.limits;
        if (range !== undefined) {
          if (
            !Array.isArray(range) ||
            range.length !== 2 ||
            typeof range[0] !== "number" ||
            typeof range[1] !== "number" ||
            !Number.isFinite(range[0]) ||
            !Number.isFinite(range[1]) ||
            range[0] > range[1]
          ) {
            pushError("INVALID_JOINT", `${nPath}.extras.joint.range must be [min, max] with min <= max`, `${nPath}.extras.joint.range`);
          }
        }
      }
    }

    // Validate extras.explode (§5.1 rule 5)
    if (extras.explode !== undefined) {
      if (!isVec3(extras.explode)) {
        pushError("INVALID_EXPLODE", `${nPath}.extras.explode must be a finite 3-vector`, `${nPath}.extras.explode`);
      } else {
        stats.explodeVectors += 1;
      }
    }

    // Validate extras.inertial (§22.3.1, §24.3)
    if (extras.inertial !== undefined) {
      const inr = extras.inertial;
      if (!isRecord(inr)) {
        pushError("INVALID_INERTIAL", `${nPath}.extras.inertial must be an object`, `${nPath}.extras.inertial`);
      } else {
        stats.inertialNodes += 1;
        if (typeof inr.mass !== "number" || !Number.isFinite(inr.mass) || inr.mass < 0) {
          pushError("INVALID_INERTIAL", `${nPath}.extras.inertial.mass must be a non-negative finite number`, `${nPath}.extras.inertial.mass`);
        }
        if (!isVec3(inr.centreOfMass)) {
          pushError("INVALID_INERTIAL", `${nPath}.extras.inertial.centreOfMass must be a finite 3-vector`, `${nPath}.extras.inertial.centreOfMass`);
        }
        if (inr.inertia !== undefined && !isNumber6(inr.inertia)) {
          pushError(
            "INVALID_INERTIAL",
            `${nPath}.extras.inertial.inertia must be a finite 6-tuple [Ixx, Iyy, Izz, Ixy, Ixz, Iyz]`,
            `${nPath}.extras.inertial.inertia`,
          );
        }
      }
    }
  });

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats,
  };
}
