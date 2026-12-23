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
  zUpToYUpInertia,
  zUpToYUpPosition,
} from "../src/index.js";

function expectVec(actual: readonly number[], expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => expect(actual[i]).toBeCloseTo(value, 6));
}

describe("math helpers", () => {
  it("converts Z-up to Y-up as (x, y, z) -> (y, z, x) per §22.4.1", () => {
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
    const norm = Math.hypot(0.1, 0.2, 0.3, 0.4);
    expectVec(mujocoQuatToGltf([0.1, 0.2, 0.3, 0.4]), [0.3, 0.4, 0.2, 0.1].map((v) => v / norm));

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

  it("normalizes a MuJoCo quaternion and returns the same value for q and -q, with w >= 0", () => {
    expect(mujocoQuatToGltf([-2, 0, 0, 0])).toEqual([0, 0, 0, 1]);
    const [x, y, z, w] = quatFromUrdfRpy(0.3, -0.4, 0.7);
    const mapped = mujocoQuatToGltf([-w, -x, -y, -z]);
    expect(mapped).toEqual(mujocoQuatToGltf([w, x, y, z]));
    expect(mapped[3]).toBeGreaterThan(0);
    // Half turn: w is 0, the sign is still canonical.
    expect(mujocoQuatToGltf([0, -1, 0, 0])).toEqual(mujocoQuatToGltf([0, 1, 0, 0]));
  });

  it("converts an inertia tensor like the rotation C, as an exact permutation", () => {
    const inertia: [number, number, number, number, number, number] = [2, 3, 5, 0.1, -0.2, 0.3];
    expect(zUpToYUpInertia(inertia)).toEqual([3, 5, 2, 0.3, 0.1, -0.2]);
    expectVec(zUpToYUpInertia(inertia), rotateInertiaTensor(inertia, Z_UP_TO_Y_UP_QUAT));
  });

  describe("a foot 20 cm off the vertical axis", () => {
    // MuJoCo world pose of the foot, as a replay receives it, and a point in its local frame.
    const footPosition = [0.2, 0, 0.05] as const;
    const footRpy = [0.3, -0.4, 0.7] as const;
    const q = quatFromUrdfRpy(...footRpy);
    const footWxyz = [q[3], q[0], q[1], q[2]] as const;
    const corner = [0.02, -0.01, 0.03] as const;

    const readFoot = () => {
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
      return {
        base: nodes.find((n) => n.name === "base")!,
        foot: nodes.find((n) => n.name === "foot")!,
      };
    };

    it("has the same pose in the file and in a converted replay pose", () => {
      const { base, foot } = readFoot();
      expect(base.translation).toEqual([0, 0, 0]);
      expect(base.rotation).toEqual([0, 0, 0, 1]);
      expectVec(foot.translation, [0, 0.05, 0.2]);
      expectVec(foot.translation, zUpToYUpPosition(footPosition));
      expectVec(foot.rotation, mujocoQuatToGltf(footWxyz));

      const inFile = mat4TransformPoint(mat4FromTrs(foot.translation, foot.rotation), zUpToYUpPosition(corner));
      const inMujoco = mat4TransformPoint(mat4FromTrs(footPosition, q), corner);
      expectVec(inFile, zUpToYUpPosition(inMujoco));

      // The former (x, z, -y) formula on one side only would show the foot sqrt(2) * 20 cm away.
      const former = [footPosition[0], footPosition[2], -footPosition[1]] as const;
      expect(
        Math.hypot(...foot.translation.map((value, i) => value - former[i]!)),
      ).toBeCloseTo(Math.SQRT2 * 0.2, 6);
    });

    it("is misplaced by the abandoned root-only formula and by raw trajectory values", () => {
      const { foot } = readFoot();
      const localCorner = zUpToYUpPosition(corner);
      const inFile = mat4TransformPoint(mat4FromTrs(foot.translation, foot.rotation), localCorner);
      const distance = (p: readonly number[]) => Math.hypot(...p.map((value, i) => value - inFile[i]!));

      const rootOnly = mat4FromTrs(
        zUpToYUpPosition(footPosition),
        quatMultiply(mujocoQuatToGltf(footWxyz), Z_UP_TO_Y_UP_QUAT),
      );
      expect(distance(mat4TransformPoint(rootOnly, localCorner))).toBeGreaterThan(0.04);

      const raw = mat4FromTrs(footPosition, footWxyz);
      expect(distance(mat4TransformPoint(raw, localCorner))).toBeGreaterThan(0.04);
    });
  });

  it("converts nested links so that their composed pose is the converted MuJoCo pose", () => {
    const scene = buildSceneFromUrdf(
      parseUrdf(`<robot name="leg">
  <link name="base"/><link name="thigh"/><link name="shank"/>
  <joint name="hip" type="fixed">
    <parent link="base"/><child link="thigh"/><origin xyz="0.1 0.2 0.3" rpy="0.3 -0.4 0.7"/>
  </joint>
  <joint name="knee" type="fixed">
    <parent link="thigh"/><child link="shank"/><origin xyz="-0.2 0.05 -0.4" rpy="-0.6 0.2 0.1"/>
  </joint>
</robot>`),
      { documentId: "leg", licence: "MIT", sourceDigest: "0".repeat(64), loadMesh: () => null },
    );
    const thigh = scene.roots[0]!.children[0]!;
    const shank = thigh.children[0]!;
    const inFile = mat4Multiply(
      mat4FromTrs(thigh.translation, thigh.rotation),
      mat4FromTrs(shank.translation, shank.rotation),
    );
    const inMujoco = mat4Multiply(
      mat4FromTrs([0.1, 0.2, 0.3], quatFromUrdfRpy(0.3, -0.4, 0.7)),
      mat4FromTrs([-0.2, 0.05, -0.4], quatFromUrdfRpy(-0.6, 0.2, 0.1)),
    );
    const p = [0.2, -0.5, 0.9] as const;
    expectVec(
      mat4TransformPoint(inFile, zUpToYUpPosition(p)),
      zUpToYUpPosition(mat4TransformPoint(inMujoco, p)),
    );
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
