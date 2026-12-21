import { gzipSync } from "node:zlib";
import { sha256Hex } from "./ids.js";
import { ST_CONVENTIONS, type CameraSpec, type ModelTier, type SceneIR, type TriangleStats } from "./ir.js";
import type { WriteGlbResult } from "./writer.js";

/**
 * Asset manifest emitter (§5.2):
 * sha256 per file, stored & rendered triangle counts, raw & gzip bytes, source digest, licence.
 */

export type ManifestFileRole = "glb" | "poster" | "flatIds" | "hitRegions" | "manifest";

export interface ManifestFileInput {
  path: string;
  role: ManifestFileRole;
  bytes: Uint8Array;
  mediaType: string;
  view?: string;
}

export interface ManifestFileEntry {
  path: string;
  role: ManifestFileRole;
  sha256: string;
  bytes: number;
  gzipBytes: number;
  mediaType: string;
  view?: string;
}

export interface ManifestViewEntry {
  name: string;
  camera: CameraSpec;
  width: number;
  height: number;
  visibleOccurrences: string[];
  hiddenOccurrences: string[];
}

export interface AssetManifest {
  schema: "st-asset-manifest/1";
  conventions: typeof ST_CONVENTIONS;
  documentId: string;
  tier: ModelTier;
  source: {
    digest: string;
    format: string;
    licence: string;
  };
  triangles: TriangleStats;
  instances: number;
  meshes: number;
  reusedMeshInstances: number;
  files: ManifestFileEntry[];
  views: ManifestViewEntry[];
  diagnostics: string[];
}

export interface BuildManifestInput {
  scene: SceneIR;
  glb: WriteGlbResult;
  files: readonly ManifestFileInput[];
  views: readonly ManifestViewEntry[];
  extraDiagnostics?: readonly string[];
}

export function buildManifest(input: BuildManifestInput): AssetManifest {
  const files: ManifestFileEntry[] = input.files.map((f) => {
    const entry: ManifestFileEntry = {
      path: f.path,
      role: f.role,
      sha256: sha256Hex(f.bytes),
      bytes: f.bytes.byteLength,
      gzipBytes: gzipSync(f.bytes, { level: 6 }).byteLength,
      mediaType: f.mediaType,
    };
    if (f.view !== undefined) entry.view = f.view;
    return entry;
  });

  return {
    schema: "st-asset-manifest/1",
    conventions: ST_CONVENTIONS,
    documentId: input.scene.documentId,
    tier: input.glb.stats.tier,
    source: {
      digest: input.scene.sourceDigest,
      format: input.scene.sourceFormat,
      licence: input.scene.licence,
    },
    triangles: { ...input.glb.stats.triangles },
    instances: input.glb.stats.instances,
    meshes: input.glb.stats.meshes,
    reusedMeshInstances: input.glb.stats.reusedMeshInstances,
    files,
    views: [...input.views],
    diagnostics: [
      ...input.scene.diagnostics,
      ...(input.extraDiagnostics ?? []),
    ],
  };
}
