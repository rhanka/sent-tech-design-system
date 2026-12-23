import { describe, expect, it } from "vitest";
import {
  Z_UP_TO_Y_UP_QUAT,
  buildSceneFromUrdf,
  computeJointMotionMatrix,
  deriveAnonymousOccurrenceId,
  deriveItemId,
  deriveOccurrenceId,
  mat4FromTrs,
  mat4Multiply,
  mat4TransformPoint,
  mujocoQuatToGltf,
  parseUrdf,
  quatFromUrdfRpy,
  quatMultiply,
  quatRotateVec3,
  readGlb,
  resolveOccurrenceIdentity,
  rotateInertiaTensor,
  writeGlb,
  zUpToYUpPosition,
} from "../src/index.js";

function expectVec(actual: readonly number[], expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => expect(actual[i]).toBeCloseTo(value, 6));
}

describe("math helpers", () => {
  it("rotates Z-up to Y-up as (x, y, z) -> (y, z, x) per §22.4.1", () => {
    expect(Z_UP_TO_Y_UP_QUAT).toEqual([-0.5, -0.5, -0.5, 0.5]);
    expectVec(quatRotateVec3(Z_UP_TO_Y_UP_QUAT, [1, 2, 3]), [2, 3, 1]);
    expect(zUpToYUpPosition([1, 2, 3])).toEqual([2, 3, 1]);
  });

  it("turns a robot facing +X in MuJoCo to forward +Z, left +X, up +Y", () => {
    expectVec(quatRotateVec3(Z_UP_TO_Y_UP_QUAT, [1, 0, 0]), [0, 0, 1]);
    expectVec(quatRotateVec3(Z_UP_TO_Y_UP_QUAT, [0, 1, 0]), [1, 0, 0]);
    expectVec(quatRotateVec3(Z_UP_TO_Y_UP_QUAT, [0, 0, 1]), [0, 1, 0]);
  });

  it("maps a MuJoCo quaternion [qw, qx, qy, qz] to glTF [qy, qz, qx, qw]", () => {
    expect(mujocoQuatToGltf([0.1, 0.2, 0.3, 0.4])).toEqual([0.3, 0.4, 0.2, 0.1]);

    // A +90 deg yaw about MuJoCo +Z is a +90 deg yaw about glTF +Y: forward goes from +Z to +X.
    const yaw = mujocoQuatToGltf([Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
    expectVec(yaw, [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
    expectVec(quatRotateVec3(yaw, [0, 0, 1]), [1, 0, 0]);

    // Same rotation whether mapped by component or applied in MuJoCo and then converted.
    const q = quatFromUrdfRpy(0.3, -0.4, 0.7);
    const mapped = mujocoQuatToGltf([q[3], q[0], q[1], q[2]]);
    const v = [0.2, -0.5, 0.9] as const;
    expectVec(
      quatRotateVec3(mapped, zUpToYUpPosition(v)),
      zUpToYUpPosition(quatRotateVec3(q, v)),
    );
  });

  it("places a foot 20 cm off the vertical axis identically in the file and in a replayed pose", () => {
    // MuJoCo world pose of the foot, as a replay receives it.
    const footPosition = [0.2, 0, 0.05] as const;
    const footRpy = [0.3, -0.4, 0.7] as const;
    const model = parseUrdf(`<robot name="one_foot">
  <link name="base"><visual><geometry><box size="0.1 0.1 0.1"/></geometry></visual></link>
  <link name="foot"><visual><geometry><box size="0.05 0.05 0.05"/></geometry></visual></link>
  <joint name="j_foot" type="fixed">
    <parent link="base"/>
    <child link="foot"/>
    <origin xyz="${footPosition.join(" ")}" rpy="${footRpy.join(" ")}"/>
  </joint>
</robot>`);
    const scene = buildSceneFromUrdf(model, {
      documentId: "one-foot",
      licence: "MIT",
      sourceDigest: "0".repeat(64),
      loadMesh: () => null,
    });
    const nodes = readGlb(writeGlb(scene).bytes).nodes;
    const base = nodes.find((n) => n.name === "base")!;
    const foot = nodes.find((n) => n.name === "foot")!;
    const inFile = mat4Multiply(
      mat4FromTrs(base.translation, base.rotation),
      mat4FromTrs(foot.translation, foot.rotation),
    );

    const filePosition = mat4TransformPoint(inFile, [0, 0, 0]);
    const replayPosition = zUpToYUpPosition(footPosition);
    expectVec(filePosition, [0, 0.05, 0.2]);
    expectVec(filePosition, replayPosition);

    // The former (x, z, -y) formula on one side only would show the foot sqrt(2) * 20 cm away.
    const former = [footPosition[0], footPosition[2], -footPosition[1]] as const;
    expect(
      Math.hypot(...replayPosition.map((value, i) => value - former[i]!)),
    ).toBeCloseTo(Math.SQRT2 * 0.2, 6);

    // Links keep Z-up local axes in the file: the replayed orientation is the mapped one times C.
    const q = quatFromUrdfRpy(...footRpy);
    const replay = mat4FromTrs(
      replayPosition,
      quatMultiply(mujocoQuatToGltf([q[3], q[0], q[1], q[2]]), Z_UP_TO_Y_UP_QUAT),
    );
    const corner = [0.02, -0.01, 0.03] as const;
    expectVec(mat4TransformPoint(replay, corner), mat4TransformPoint(inFile, corner));
  });

  it("converts URDF rpy (fixed-axis XYZ) to quaternion matching Rz*Ry*Rx", () => {
    const q = quatFromUrdfRpy(0, 0, Math.PI / 2);
    const p = quatRotateVec3(q, [1, 0, 0]);
    expect(p[0]).toBeCloseTo(0, 6);
    expect(p[1]).toBeCloseTo(1, 6);
    expect(p[2]).toBeCloseTo(0, 6);
  });

  it("computes hinge joint motion around a non-origin anchor", () => {
    const m = computeJointMotionMatrix("hinge", [0, 0, 1], [1, 0, 0], Math.PI / 2, 0);
    // Point at (2,0,0) rotated +90 deg around Z through (1,0,0) lands at (1,1,0)
    const moved = mat4TransformPoint(m, [2, 0, 0]);
    expect(moved[0]).toBeCloseTo(1, 6);
    expect(moved[1]).toBeCloseTo(1, 6);
    expect(moved[2]).toBeCloseTo(0, 6);
  });

  it("computes slide joint motion along axis", () => {
    const m = computeJointMotionMatrix("slide", [0, 2, 0], [5, 5, 5], 0.3, 0.1);
    const moved = mat4TransformPoint(m, [1, 2, 3]);
    expect(moved[0]).toBeCloseTo(1, 6);
    expect(moved[1]).toBeCloseTo(2.2, 6);
    expect(moved[2]).toBeCloseTo(3, 6);
  });

  it("rotates inertia tensors preserving trace", () => {
    const q = quatFromUrdfRpy(0.3, -0.4, 0.7);
    const I: [number, number, number, number, number, number] = [2, 3, 5, 0.1, -0.2, 0.3];
    const R = rotateInertiaTensor(I, q);
    expect(R[0] + R[1] + R[2]).toBeCloseTo(I[0] + I[1] + I[2], 6);
  });
});

describe("identity derivation (§3.1)", () => {
  it("distinguishes ambiguous path splits", () => {
    const a = deriveOccurrenceId("doc-1", ["a/b", "c"]);
    const b = deriveOccurrenceId("doc-1", ["a", "b/c"]);
    expect(a).not.toBe(b);
    expect(a).toMatch(/^o-[0-9a-f]{16}$/);
  });

  it("honours explicit crosswalk entries without marking provisional", () => {
    const r = resolveOccurrenceIdentity("doc", ["root", "arm"], "link_arm", "Arm", {
      byPath: {
        "root/arm": { occ: "occ-exact-1", item: "item-exact-1", label: "Robot Arm" },
      },
    });
    expect(r).toEqual({ occ: "occ-exact-1", item: "item-exact-1", label: "Robot Arm" });
  });

  it("marks model-only ids provisional and deterministic", () => {
    const r1 = resolveOccurrenceIdentity("doc", ["root", "leg-0", "servo-1"], "servo", "Servo");
    const r2 = resolveOccurrenceIdentity("doc", ["root", "leg-0", "servo-1"], "servo", "Servo");
    const r3 = resolveOccurrenceIdentity("doc", ["root", "leg-1", "servo-1"], "servo", "Servo");
    expect(r1).toEqual(r2);
    expect(r1.provisional).toBe(true);
    expect(r1.occ).not.toBe(r3.occ);
    expect(r1.item).toBe(r3.item);
    expect(r1.item).toBe(deriveItemId("doc", "servo"));
  });

  it("derives anonymous occurrence ids from parent path, line and geometry index", () => {
    const a = deriveAnonymousOccurrenceId("doc", ["root"], "line-screw", 0);
    const b = deriveAnonymousOccurrenceId("doc", ["root"], "line-screw", 1);
    expect(a).not.toBe(b);
  });
});
