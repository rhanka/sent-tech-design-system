import { describe, expect, it } from "vitest";
import {
  Z_UP_TO_Y_UP_QUAT,
  buildBoxGeometry,
  mujocoQuatToGltf,
  quatFromUrdfRpy,
  quatMultiply,
  registerMesh,
  verifyReplayBundle,
  writeGlb,
  zUpToYUpPosition,
  type Quat,
  type SceneIR,
  type SceneNodeIR,
  type Vec3,
  type Vec4,
} from "../src/index.js";

const q = quatFromUrdfRpy(0.3, -0.4, 0.7);
/** One free body, then one hinge. Quaternions are MuJoCo [qw, qx, qy, qz]. */
const frames = [
  { t: 0, qpos: [0.2, 0, 0.05, 1, 0, 0, 0, 0.1] },
  { t: 0.02, qpos: [0.3, 0.1, 0.05, q[3], q[0], q[1], q[2], 0.2] },
];
const trajectory = {
  bodyNames: ["chassis"],
  jointNames: ["chassis_free", "q1_fl"],
  durationSec: 0.04,
  summary: { success: false, failureReason: "FALL" },
  frames,
};

function makeNode(name: string, children: SceneNodeIR[] = []): SceneNodeIR {
  return { path: [name], name, translation: [0, 0, 0], rotation: [0, 0, 0, 1], children };
}

/** Write a bundle GLB whose chassis keys come from the given mapping of qpos. */
function makeGlb(
  toTranslation: (p: Vec3) => Vec3,
  toRotation: (wxyz: Vec4) => Quat,
  robotRootRotation: [number, number, number, number] = [0, 0, 0, 1],
): Uint8Array {
  const material = (name: string) => ({
    name,
    baseColorFactor: [1, 1, 1, 1] as [number, number, number, number],
    metallicFactor: 0,
    roughnessFactor: 1,
  });
  const scene: SceneIR = {
    documentId: "bundle",
    displayUnit: "m",
    sourceDigest: "0".repeat(64),
    sourceFormat: "synthetic",
    licence: "MIT",
    materials: [material("face_bezel"), material("floor")],
    meshes: [],
    roots: [],
    views: [],
    animations: [],
    diagnostics: [],
  };
  const chassis = makeNode("chassis");
  const bezel = buildBoxGeometry(0.03, 0.01, 0.03);
  for (let i = 2; i < bezel.positions.length; i += 3) bezel.positions[i]! += 0.13;
  chassis.meshIndex = registerMesh(scene, "chassis", bezel, 0);
  const floor = makeNode("floor");
  floor.meshIndex = registerMesh(scene, "floor", buildBoxGeometry(2, 0.01, 2), 1);
  const robotRoot = makeNode("robot_root", [chassis]);
  robotRoot.rotation = robotRootRotation;
  scene.roots.push(robotRoot, makeNode("environment_root", [floor]));

  const times = new Float32Array(frames.map((f) => f.t));
  const translations = frames.flatMap(({ qpos }) => [...toTranslation([qpos[0]!, qpos[1]!, qpos[2]!])]);
  const rotations = frames.flatMap(({ qpos }) => [...toRotation([qpos[3]!, qpos[4]!, qpos[5]!, qpos[6]!])]);
  scene.animations.push({
    name: "episode",
    duration: 0.02,
    channels: [
      { node: chassis, path: "translation", sampler: { times, values: new Float32Array(translations) } },
      { node: chassis, path: "rotation", sampler: { times, values: new Float32Array(rotations) } },
    ],
  });
  return writeGlb(scene).bytes;
}

function statuses(glb: Uint8Array): Record<string, string> {
  return Object.fromEntries(verifyReplayBundle(glb, trajectory).checks.map((c) => [c.id, c.status]));
}

describe("replay bundle check", () => {
  it("accepts poses converted per piece and reports the episode failure", () => {
    const report = verifyReplayBundle(makeGlb(zUpToYUpPosition, mujocoQuatToGltf), trajectory);
    expect(report.checks.filter((c) => c.status === "fail")).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.materials).toEqual(["face_bezel", "floor"]);
    expect(report.frames).toBe(2);
    expect(report.success).toBe(false);
    expect(report.failureReason).toBe("FALL");
    // Parts that are absent are reported, not counted as a pass
    const byId = new Map(report.checks.map((c) => [c.id, c.status]));
    expect(byId.get("local-forward")).toBe("pass");
    expect(byId.get("local-up")).toBe("not covered");
    expect(byId.get("local-axle")).toBe("not covered");
  });

  it("refuses raw MuJoCo poses applied to the nodes", () => {
    const result = statuses(makeGlb((p) => p, (wxyz) => wxyz));
    expect(result["trajectory-converted"]).toBe("fail");
    expect(result["trajectory-not-raw"]).toBe("fail");
  });

  it("refuses the abandoned root-only orientation", () => {
    const rootOnly = makeGlb(zUpToYUpPosition, (wxyz) => quatMultiply(mujocoQuatToGltf(wxyz), Z_UP_TO_Y_UP_QUAT));
    expect(statuses(rootOnly)["trajectory-converted"]).toBe("fail");
  });

  it("refuses a rotated robot_root", () => {
    const rotated = makeGlb(zUpToYUpPosition, mujocoQuatToGltf, [-0.5, -0.5, -0.5, 0.5]);
    expect(statuses(rotated)["identity-roots"]).toBe("fail");
  });

  it("refuses a trajectory whose joints do not match qpos", () => {
    const glb = makeGlb(zUpToYUpPosition, mujocoQuatToGltf);
    expect(() => verifyReplayBundle(glb, { ...trajectory, jointNames: ["chassis_free"] })).toThrow(/qpos/);
    expect(() => verifyReplayBundle(glb, {})).toThrow(/trajectory/);
  });
});
