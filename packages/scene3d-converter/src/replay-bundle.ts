import { checkGlb, parseGlbContainer } from "./checker.js";
import { mujocoQuatToGltf, quatNormalize, vec3Length, vec3Sub, zUpToYUpPosition, type Quat, type Vec3, type Vec4 } from "./math.js";
import { readAccessorAsFloat32, readGltfAsset, type ReadGltfNode } from "./readers/gltf.js";

/**
 * Read-only check of a replay bundle (scene.glb + trajectory.v1.json) against the per-piece
 * convention. The trajectory stays in MuJoCo axes: free-body poses are converted and compared with
 * the poses animated in the file, then compared again without conversion, which must not match.
 */

export interface BundleCheck {
  id: string;
  /** "not covered": the bundle has nothing to check this on. It does not fail the report. */
  status: "pass" | "fail" | "not covered";
  detail: string;
}

export interface ReplayBundleReport {
  ok: boolean;
  checks: BundleCheck[];
  nodes: number;
  materials: string[];
  frames: number;
  durationSec: number;
  success: boolean;
  failureReason: string;
  /** Error codes of the st-gltf/1 checker, for information: a replay bundle need not be st-gltf/1. */
  stGltfErrorCodes: string[];
}

interface Trajectory {
  bodyNames: string[];
  jointNames: string[];
  durationSec: number;
  summary: { success: boolean; failureReason: string };
  frames: { t: number; qpos: number[] }[];
}

interface PoseError {
  position: number;
  angle: number;
}

/** qpos is stored with 4 decimals. */
const POSITION_TOLERANCE_M = 2e-4;
const ANGLE_TOLERANCE_RAD = 1e-3;
const TIME_TOLERANCE_SEC = 1e-4;
const FREE_JOINT_SUFFIX = "_free";
const AXES = ["X", "Y", "Z"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map((v) => (isRecord(v) ? v : {})) : [];
}

function parseTrajectory(raw: unknown): Trajectory {
  const t = isRecord(raw) ? raw : {};
  if (
    !Array.isArray(t.bodyNames) ||
    !Array.isArray(t.jointNames) ||
    typeof t.durationSec !== "number" ||
    !isRecord(t.summary) ||
    !Array.isArray(t.frames) ||
    !t.frames.every((f) => isRecord(f) && typeof f.t === "number" && Array.isArray(f.qpos))
  ) {
    throw new Error("trajectory.v1.json needs bodyNames, jointNames, durationSec, summary and frames with t and qpos");
  }
  return raw as Trajectory;
}

/** qpos offset of each free body. Free joints are named "<body>_free" (7 values); others have 1. */
function freeBodyOffsets(trajectory: Trajectory): Map<string, number> {
  const offsets = new Map<string, number>();
  let offset = 0;
  for (const joint of trajectory.jointNames) {
    const body = joint.endsWith(FREE_JOINT_SUFFIX) ? joint.slice(0, -FREE_JOINT_SUFFIX.length) : "";
    if (trajectory.bodyNames.includes(body)) {
      offsets.set(body, offset);
      offset += 7;
    } else {
      offset += 1;
    }
  }
  if (trajectory.frames.some((f) => f.qpos.length !== offset)) {
    throw new Error(`Joint names describe ${offset} qpos values, which does not match the frames`);
  }
  return offsets;
}

function isIdentity(node: ReadGltfNode): boolean {
  return (
    node.matrix === undefined &&
    vec3Length(node.translation) === 0 &&
    node.rotation.every((v, i) => v === (i === 3 ? 1 : 0)) &&
    node.scale.every((v) => v === 1)
  );
}

function dominantAxis(v: Vec3): string {
  const abs = v.map(Math.abs);
  const i = abs.indexOf(Math.max(...abs));
  return `${v[i]! < 0 ? "-" : "+"}${AXES[i]}`;
}

export function verifyReplayBundle(glb: Uint8Array, rawTrajectory: unknown): ReplayBundleReport {
  const container = parseGlbContainer(glb);
  if (!container.json || container.errors.length > 0) {
    throw new Error(`Invalid GLB: ${container.errors.map((e) => e.message).join("; ")}`);
  }
  const json = container.json;
  const asset = readGltfAsset(json, container.bin);
  const trajectory = parseTrajectory(rawTrajectory);
  const nodeByName = new Map(asset.nodes.map((n) => [n.name, n]));
  const accessors = records(json.accessors);
  const bufferViews = Array.isArray(json.bufferViews) ? json.bufferViews : [];
  const buffers = container.bin ? [container.bin] : [];
  const checks: BundleCheck[] = [];
  const check = (id: string, pass: boolean | undefined, detail: string) => {
    checks.push({ id, status: pass === undefined ? "not covered" : pass ? "pass" : "fail", detail });
  };

  // Roots and hierarchy
  const roots = ["robot_root", "environment_root"].map((name) => nodeByName.get(name));
  check(
    "identity-roots",
    roots.every((n) => n !== undefined && asset.sceneRoots.includes(n.index) && isIdentity(n)),
    "robot_root and environment_root are scene roots without a transform",
  );
  const robotChildren = new Set(roots[0]?.children);
  const misplaced = trajectory.bodyNames.filter((name) => {
    const node = nodeByName.get(name);
    return !node || !robotChildren.has(node.index) || node.children.length > 0;
  });
  check(
    "flat-bodies",
    misplaced.length === 0,
    misplaced.length === 0
      ? `${trajectory.bodyNames.length} bodies are direct children of robot_root`
      : `not direct childless children of robot_root: ${misplaced.join(", ")}`,
  );

  // Materials by name. Primitives are read from the JSON because the reader merges them.
  const materials = asset.materials.map((m) => m.name);
  const primitives = records(json.meshes).flatMap((m) => records(m.primitives));
  const rawMaterials = records(json.materials);
  const unnamed = primitives.filter(
    (p) => typeof p.material !== "number" || typeof rawMaterials[p.material]?.name !== "string",
  ).length;
  check(
    "named-materials",
    unnamed === 0 && new Set(materials).size === materials.length,
    `${materials.length} materials, ${unnamed} of ${primitives.length} primitives without a named material`,
  );

  // Local axes, read from parts with a known place on the robot
  const partBox = (nodeName: string, material: string): { center: Vec3; size: Vec3 } | undefined => {
    const mesh = nodeByName.get(nodeName)?.mesh;
    if (mesh === undefined) return undefined;
    const primitive = records(records(json.meshes)[mesh]?.primitives).find(
      (p) => typeof p.material === "number" && materials[p.material] === material,
    );
    const attributes = primitive?.attributes;
    const position = isRecord(attributes) ? attributes.POSITION : undefined;
    const accessor = typeof position === "number" ? accessors[position] : undefined;
    if (!accessor || !Array.isArray(accessor.min) || !Array.isArray(accessor.max)) return undefined;
    const min = accessor.min.map(Number);
    const max = accessor.max.map(Number);
    return {
      center: [(min[0]! + max[0]!) / 2, (min[1]! + max[1]!) / 2, (min[2]! + max[2]!) / 2],
      size: [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!],
    };
  };
  const turret = partBox("chassis", "lidar_turret");
  check("local-up", turret && dominantAxis(turret.center) === "+Y", `lidar_turret center in chassis: ${turret?.center.join(", ") ?? "part missing"}`);
  const bezel = partBox("chassis", "face_bezel");
  check("local-forward", bezel && dominantAxis(bezel.center) === "+Z", `face_bezel center in chassis: ${bezel?.center.join(", ") ?? "part missing"}`);
  const wheel = partBox("wheel_fl", "wheel");
  check("local-axle", wheel && wheel.size[0] < Math.min(wheel.size[1], wheel.size[2]), `wheel size in wheel_fl: ${wheel?.size.join(", ") ?? "part missing"}`);

  // Animated poses against the trajectory
  const animation = records(json.animations)[0];
  const samplers = records(animation?.samplers);
  const track = (nodeName: string, path: string): { times: Float32Array; values: Float32Array } | undefined => {
    const index = nodeByName.get(nodeName)?.index;
    const channel = records(animation?.channels).find(
      (c) => isRecord(c.target) && c.target.node === index && c.target.path === path,
    );
    const sampler = typeof channel?.sampler === "number" ? samplers[channel.sampler] : undefined;
    const input = typeof sampler?.input === "number" ? accessors[sampler.input] : undefined;
    const output = typeof sampler?.output === "number" ? accessors[sampler.output] : undefined;
    if (!input || !output) return undefined;
    return {
      times: readAccessorAsFloat32(input, bufferViews, buffers),
      values: readAccessorAsFloat32(output, bufferViews, buffers),
    };
  };
  const { frames } = trajectory;
  const freeBodies = [...freeBodyOffsets(trajectory)];
  if (freeBodies.length === 0) {
    check("trajectory-converted", undefined, "no free body in the trajectory");
    check("trajectory-not-raw", undefined, "no free body in the trajectory");
  }
  for (const [body, offset] of freeBodies) {
    const translation = track(body, "translation");
    const rotation = track(body, "rotation");
    const aligned = [translation, rotation].every(
      (t) =>
        t !== undefined &&
        t.times.length === frames.length &&
        frames.every((f, i) => Math.abs(t.times[i]! - f.t) <= TIME_TOLERANCE_SEC),
    );
    if (!translation || !rotation || !aligned || frames.length === 0) {
      check("trajectory-converted", false, `${body}: no translation and rotation keys at the trajectory times`);
      continue;
    }
    const maxError = (toPosition: (p: Vec3) => Vec3, toRotation: (q: Vec4) => Quat): PoseError => {
      const max: PoseError = { position: 0, angle: 0 };
      frames.forEach((frame, i) => {
        const [x, y, z, qw, qx, qy, qz] = frame.qpos.slice(offset, offset + 7) as [
          number, number, number, number, number, number, number,
        ];
        const t = translation.values;
        const r = rotation.values;
        const inFile = quatNormalize([r[i * 4]!, r[i * 4 + 1]!, r[i * 4 + 2]!, r[i * 4 + 3]!]);
        const expected = toRotation([qw, qx, qy, qz]);
        // q and -q are the same pose
        const dot = Math.abs(inFile.reduce((sum, v, k) => sum + v * expected[k]!, 0));
        const offsetInFile = vec3Sub(toPosition([x, y, z]), [t[i * 3]!, t[i * 3 + 1]!, t[i * 3 + 2]!]);
        max.position = Math.max(max.position, vec3Length(offsetInFile));
        max.angle = Math.max(max.angle, 2 * Math.acos(Math.min(1, dot)));
      });
      return max;
    };
    const matches = (e: PoseError) => e.position <= POSITION_TOLERANCE_M && e.angle <= ANGLE_TOLERANCE_RAD;
    const describe = (e: PoseError) => `${body}: max ${e.position.toPrecision(3)} m, ${e.angle.toPrecision(3)} rad over ${frames.length} frames`;
    const converted = maxError(zUpToYUpPosition, mujocoQuatToGltf);
    const raw = maxError((p) => p, quatNormalize);
    check("trajectory-converted", matches(converted), describe(converted));
    check("trajectory-not-raw", !matches(raw), describe(raw));
  }

  return {
    ok: checks.every((c) => c.status !== "fail"),
    checks,
    nodes: asset.nodes.length,
    materials,
    frames: frames.length,
    durationSec: trajectory.durationSec,
    success: trajectory.summary.success,
    failureReason: trajectory.summary.failureReason,
    stGltfErrorCodes: [...new Set(checkGlb(glb).errors.map((e) => e.code))],
  };
}
