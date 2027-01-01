import type { Aabb, Quat, Vec3 } from "./math.js";

/**
 * Intermediate scene representation shared across readers, builder, writer,
 * checker, rasteriser and manifest generator.
 * Strictly engine-independent: plain typed arrays and plain objects only.
 */

export const ST_CONVENTIONS = "st-gltf/1" as const;
/** Forward axis of the model frame and of the local frame of every piece. */
export const ST_FORWARD_AXIS = "+Z" as const;
/** Every node pose, vertex and normal is in the target axes; no root rotation stands in for it. */
export const ST_CONVERSION_FORM = "per-piece" as const;

export type ModelTier = "S" | "M" | "L";

export type JointType = "hinge" | "slide" | "fixed" | "ball" | "free";

export interface JointExtra {
  id?: string;
  type: JointType;
  axis: [number, number, number];
  anchor: [number, number, number];
  range?: [number, number];
  /** Optional alias carried in §5.1 rule 4 notes. */
  limits?: [number, number];
  unit: "rad" | "m";
  rest: number;
}

export interface InertialExtra {
  mass: number;
  centreOfMass: [number, number, number];
  /** [Ixx, Iyy, Izz, Ixy, Ixz, Iyz] in kg*m^2 about centreOfMass, instance frame. */
  inertia?: [number, number, number, number, number, number];
}

export interface CameraProjectionFov {
  fovY: number; // radians
}

export interface CameraProjectionOrtho {
  orthoHeight: number; // metres
}

export interface CameraProjectionMatrix {
  matrix: readonly number[]; // 16 column-major
}

export type CameraProjection =
  | CameraProjectionFov
  | CameraProjectionOrtho
  | CameraProjectionMatrix;

export interface CameraSpec {
  position: [number, number, number];
  target: [number, number, number];
  up: [number, number, number];
  projection: CameraProjection;
  near: number;
  far: number;
}

export interface NamedView {
  name: string;
  camera: CameraSpec;
}

export interface RegistrationPoint {
  id: string;
  label: string;
  position: [number, number, number];
}

export interface RegistrationExtra {
  points: RegistrationPoint[];
}

export interface MaterialIR {
  name: string;
  baseColorFactor: [number, number, number, number]; // linear or sRGB? Stored as linear RGBA per glTF spec!
  metallicFactor: number;
  roughnessFactor: number;
}

export interface MeshGeometry {
  /** Flat xyz Float32Array (length = vertexCount * 3). */
  positions: Float32Array;
  /** Flat xyz Float32Array (length = vertexCount * 3). */
  normals: Float32Array;
  /** Triangle indices (length = triangleCount * 3). */
  indices: Uint32Array;
}

export interface MeshIR {
  key: string;
  contentHash: string;
  materialIndex?: number;
  geometry: MeshGeometry;
  bounds: Aabb;
  triangleCount: number;
}

export interface SceneNodeIR {
  /** Source tree path (used for identity derivation). */
  path: string[];
  occ?: string;
  item?: string;
  label?: string;
  provisional?: true;
  anonymous?: true;
  decorative?: true;
  /** Human/debug glTF node name (never used as identity). */
  name?: string;
  translation: [number, number, number];
  rotation: [number, number, number, number]; // unit quat xyzw
  /** Only allowed on a childless geometry-holder node without extras.occ. */
  scale?: [number, number, number];
  meshIndex?: number;
  explode?: [number, number, number];
  joint?: JointExtra;
  inertial?: InertialExtra;
  children: SceneNodeIR[];
}

export interface AnimationSamplerIR {
  /** Monotonically increasing keyframe times in seconds. */
  times: Float32Array;
  /** Translation (3*N) or rotation xyzw (4*N) values. */
  values: Float32Array;
  interpolation?: "LINEAR" | "STEP";
}

export interface AnimationChannelIR {
  node: SceneNodeIR;
  path: "translation" | "rotation";
  sampler: AnimationSamplerIR;
}

export interface AnimationIR {
  name: string;
  duration: number;
  channels: AnimationChannelIR[];
}

export interface SceneIR {
  documentId: string;
  displayUnit: string;
  sourceDigest: string;
  sourceFormat: string;
  licence: string;
  materials: MaterialIR[];
  meshes: MeshIR[];
  roots: SceneNodeIR[];
  views: NamedView[];
  registration?: RegistrationExtra;
  animations: AnimationIR[];
  diagnostics: string[];
}

export interface TriangleStats {
  /** Sum of triangles over unique stored meshes. */
  stored: number;
  /** Sum of triangles over all placed mesh instances. */
  rendered: number;
}

export interface BuildStats {
  nodes: number;
  instances: number;
  meshes: number;
  reusedMeshInstances: number;
  triangles: TriangleStats;
  tier: ModelTier;
  bounds: Aabb;
}

/**
 * Compute model tier from rendered triangles and gzip bytes per §5.4:
 * S: <= 60_000 tris & <= 300 KiB gzip
 * M: <= 200_000 tris & <= 1.5 MiB gzip
 * L: <= 500_000 tris & <= 5 MiB gzip (or above)
 */
export function classifyTier(renderedTriangles: number, gzipBytes: number): ModelTier {
  if (renderedTriangles <= 60_000 && gzipBytes <= 300 * 1024) return "S";
  if (renderedTriangles <= 200_000 && gzipBytes <= 1536 * 1024) return "M";
  return "L";
}

export function isVec3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

export function isQuat(value: unknown): value is Quat {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

export function isNumber6(value: unknown): value is [number, number, number, number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 6 &&
    value.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

export function roundTuple3(v: Vec3, digits = 7): [number, number, number] {
  const f = 10 ** digits;
  const r = (n: number) => {
    const x = Math.round(n * f) / f;
    return x === 0 ? 0 : x;
  };
  return [r(v[0]), r(v[1]), r(v[2])];
}
