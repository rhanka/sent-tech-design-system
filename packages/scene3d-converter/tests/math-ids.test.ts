import { describe, expect, it } from "vitest";
import {
  Z_UP_TO_Y_UP_QUAT,
  computeJointMotionMatrix,
  deriveAnonymousOccurrenceId,
  deriveItemId,
  deriveOccurrenceId,
  mat4TransformPoint,
  quatFromUrdfRpy,
  quatRotateVec3,
  resolveOccurrenceIdentity,
  rotateInertiaTensor,
} from "../src/index.js";

describe("math helpers", () => {
  it("rotates Z-up to Y-up using R_x(-pi/2) per §22.4.1", () => {
    const p = quatRotateVec3(Z_UP_TO_Y_UP_QUAT, [1, 2, 3]);
    expect(p[0]).toBeCloseTo(1, 6);
    expect(p[1]).toBeCloseTo(3, 6);
    expect(p[2]).toBeCloseTo(-2, 6);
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
