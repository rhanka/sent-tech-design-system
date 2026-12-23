/**
 * Shared linear algebra for st-gltf/1 conversion and the deterministic oracle rasteriser.
 *
 * Canonical frame (§22.3.1): right-handed, +Y up, metres, radians, column-major 4x4 matrices,
 * unit quaternions ordered [x, y, z, w].
 */

export type Vec3 = readonly [number, number, number];
export type Vec4 = readonly [number, number, number, number];
export type Quat = readonly [number, number, number, number];
export type Mat4 = Float64Array; // length 16, column-major

export interface Aabb {
  min: [number, number, number];
  max: [number, number, number];
}

export const IDENTITY_QUAT: Quat = [0, 0, 0, 1];
export const ZERO_VEC3: Vec3 = [0, 0, 0];

/*
 * Z-up (URDF, MJCF, MuJoCo) to Y-up (glTF) conversion, §22.4.1.
 *
 * The only convention is the per-piece conversion ("conversionForm": "per-piece"): roots are
 * identity, and every node pose, vertex, normal, joint axis and inertial value is converted.
 * Source axes are forward +X, left +Y, up +Z; both the model frame and the local frame of every
 * piece come out forward +Z, left +X, up +Y.
 *
 * The abandoned alternative rotated the root alone and left local axes Z-up. World positions are
 * the same in both forms, but node orientations are not, so the two must never be mixed.
 */

/**
 * The change of basis C as a quaternion: (x, y, z) -> (y, z, x), or R_y(-pi/2) * R_x(-pi/2).
 * It is never written to a file. The checker uses it to refuse files with the abandoned
 * root-only rotation.
 */
export const Z_UP_TO_Y_UP_QUAT: Quat = [-0.5, -0.5, -0.5, 0.5];

/** Convert a position, vertex, normal or axis: Z-up (x, y, z) -> Y-up (y, z, x). */
export function zUpToYUpPosition(p: Vec3): [number, number, number] {
  return [p[1], p[2], p[0]];
}

/**
 * Convert an orientation: MuJoCo [qw, qx, qy, qz] -> glTF [qy, qz, qx, qw].
 *
 * This is C * q * C^-1, the orientation of a piece whose local axes are converted too. The result
 * is normalized, with w >= 0, so q and -q (the same pose) give the same output.
 */
export function mujocoQuatToGltf(wxyz: Vec4): [number, number, number, number] {
  return quatNormalize([wxyz[2], wxyz[3], wxyz[1], wxyz[0]]);
}

/** Convert an inertia tensor [Ixx, Iyy, Izz, Ixy, Ixz, Iyz]: C * I * C^T, as an exact permutation. */
export function zUpToYUpInertia(
  inertia: readonly [number, number, number, number, number, number],
): [number, number, number, number, number, number] {
  const [ixx, iyy, izz, ixy, ixz, iyz] = inertia;
  return [iyy, izz, ixx, iyz, ixy, ixz];
}

export function cleanZero(v: number): number {
  return v === 0 ? 0 : v;
}

export function cleanVec3(v: Vec3): [number, number, number] {
  return [cleanZero(v[0]), cleanZero(v[1]), cleanZero(v[2])];
}

export function cleanQuat(q: Quat): [number, number, number, number] {
  return [cleanZero(q[0]), cleanZero(q[1]), cleanZero(q[2]), cleanZero(q[3])];
}

export function vec3Add(a: Vec3, b: Vec3): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function vec3Sub(a: Vec3, b: Vec3): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function vec3Scale(a: Vec3, s: number): [number, number, number] {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function vec3Dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vec3Cross(a: Vec3, b: Vec3): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function vec3Length(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function vec3Normalize(a: Vec3, fallback: Vec3 = [0, 1, 0]): [number, number, number] {
  const len = vec3Length(a);
  if (len <= 1e-12 || !Number.isFinite(len)) return [fallback[0], fallback[1], fallback[2]];
  return cleanVec3([a[0] / len, a[1] / len, a[2] / len]);
}

export function quatNormalize(q: Quat): [number, number, number, number] {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (len <= 1e-12 || !Number.isFinite(len)) return [0, 0, 0, 1];
  // Canonical hemisphere: prefer w >= 0 for deterministic serialization when equal rotations arise.
  let x = q[0] / len;
  let y = q[1] / len;
  let z = q[2] / len;
  let w = q[3] / len;
  if (w < 0 || (w === 0 && (z < 0 || (z === 0 && (y < 0 || (y === 0 && x < 0)))))) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  return cleanQuat([x, y, z, w]);
}

export function quatMultiply(a: Quat, b: Quat): [number, number, number, number] {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return quatNormalize([
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]);
}

export function quatFromAxisAngle(axis: Vec3, angleRad: number): [number, number, number, number] {
  const n = vec3Normalize(axis, [0, 1, 0]);
  const half = angleRad * 0.5;
  const s = Math.sin(half);
  return quatNormalize([n[0] * s, n[1] * s, n[2] * s, Math.cos(half)]);
}

/**
 * Convert URDF fixed-axis XYZ roll/pitch/yaw (R = Rz(yaw) * Ry(pitch) * Rx(roll))
 * into a unit quaternion [x, y, z, w].
 */
export function quatFromUrdfRpy(roll: number, pitch: number, yaw: number): [number, number, number, number] {
  const cr = Math.cos(roll * 0.5);
  const sr = Math.sin(roll * 0.5);
  const cp = Math.cos(pitch * 0.5);
  const sp = Math.sin(pitch * 0.5);
  const cy = Math.cos(yaw * 0.5);
  const sy = Math.sin(yaw * 0.5);

  return quatNormalize([
    sr * cp * cy - cr * sp * sy,
    cr * sp * cy + sr * cp * sy,
    cr * cp * sy - sr * sp * cy,
    cr * cp * cy + sr * sp * sy,
  ]);
}

export function quatRotateVec3(q: Quat, v: Vec3): [number, number, number] {
  const [qx, qy, qz, qw] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return cleanVec3([
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ]);
}

export function mat4Identity(): Mat4 {
  const m = new Float64Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

export function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col += 1) {
    const c = col * 4;
    const b0 = b[c]!;
    const b1 = b[c + 1]!;
    const b2 = b[c + 2]!;
    const b3 = b[c + 3]!;
    out[c] = a[0]! * b0 + a[4]! * b1 + a[8]! * b2 + a[12]! * b3;
    out[c + 1] = a[1]! * b0 + a[5]! * b1 + a[9]! * b2 + a[13]! * b3;
    out[c + 2] = a[2]! * b0 + a[6]! * b1 + a[10]! * b2 + a[14]! * b3;
    out[c + 3] = a[3]! * b0 + a[7]! * b1 + a[11]! * b2 + a[15]! * b3;
  }
  return out;
}

export function mat4FromTrs(t: Vec3, q: Quat, s: Vec3 = [1, 1, 1]): Mat4 {
  const [x, y, z, w] = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  const [sx, sy, sz] = s;

  const out = new Float64Array(16);
  out[0] = (1 - (yy + zz)) * sx;
  out[1] = (xy + wz) * sx;
  out[2] = (xz - wy) * sx;
  out[3] = 0;

  out[4] = (xy - wz) * sy;
  out[5] = (1 - (xx + zz)) * sy;
  out[6] = (yz + wx) * sy;
  out[7] = 0;

  out[8] = (xz + wy) * sz;
  out[9] = (yz - wx) * sz;
  out[10] = (1 - (xx + yy)) * sz;
  out[11] = 0;

  out[12] = t[0];
  out[13] = t[1];
  out[14] = t[2];
  out[15] = 1;
  return out;
}

export function mat4FromTranslation(t: Vec3): Mat4 {
  const m = mat4Identity();
  m[12] = t[0];
  m[13] = t[1];
  m[14] = t[2];
  return m;
}

export function mat4TransformPoint(m: Mat4, p: Vec3): [number, number, number] {
  const x = p[0];
  const y = p[1];
  const z = p[2];
  const w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
  const invW = Math.abs(w) > 1e-12 ? 1 / w : 1;
  return [
    (m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) * invW,
    (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) * invW,
    (m[2]! * x + m[6]! * y + m[10]! * z + m[14]!) * invW,
  ];
}

export function mat4TransformVec4(m: Mat4, v: Vec4): [number, number, number, number] {
  const [x, y, z, w] = v;
  return [
    m[0]! * x + m[4]! * y + m[8]! * z + m[12]! * w,
    m[1]! * x + m[5]! * y + m[9]! * z + m[13]! * w,
    m[2]! * x + m[6]! * y + m[10]! * z + m[14]! * w,
    m[3]! * x + m[7]! * y + m[11]! * z + m[15]! * w,
  ];
}

/** Transform a direction/normal using the inverse-transpose of the upper-left 3x3. */
export function mat4TransformNormal(m: Mat4, n: Vec3): [number, number, number] {
  const m00 = m[0]!, m10 = m[1]!, m20 = m[2]!;
  const m01 = m[4]!, m11 = m[5]!, m21 = m[6]!;
  const m02 = m[8]!, m12 = m[9]!, m22 = m[10]!;

  const c00 = m11 * m22 - m12 * m21;
  const c01 = -(m10 * m22 - m12 * m20);
  const c02 = m10 * m21 - m11 * m20;
  const det = m00 * c00 + m01 * c01 + m02 * c02;
  if (Math.abs(det) <= 1e-18) {
    return vec3Normalize([
      m00 * n[0] + m01 * n[1] + m02 * n[2],
      m10 * n[0] + m11 * n[1] + m12 * n[2],
      m20 * n[0] + m21 * n[1] + m22 * n[2],
    ]);
  }
  // Cofactor matrix is transpose of adjugate, i.e., proportional to inverse-transpose.
  const sign = det < 0 ? -1 : 1;
  const c10 = -(m01 * m22 - m02 * m21);
  const c11 = m00 * m22 - m02 * m20;
  const c12 = -(m00 * m21 - m01 * m20);
  const c20 = m01 * m12 - m02 * m11;
  const c21 = -(m00 * m12 - m02 * m10);
  const c22 = m00 * m11 - m01 * m10;

  return vec3Normalize([
    (c00 * n[0] + c01 * n[1] + c02 * n[2]) * sign,
    (c10 * n[0] + c11 * n[1] + c12 * n[2]) * sign,
    (c20 * n[0] + c21 * n[1] + c22 * n[2]) * sign,
  ]);
}

export function mat4LookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  const f = vec3Normalize(vec3Sub(target, eye), [0, 0, -1]);
  const s = vec3Normalize(vec3Cross(f, up), [1, 0, 0]);
  const u = vec3Cross(s, f);
  const out = new Float64Array(16);
  out[0] = s[0];
  out[4] = s[1];
  out[8] = s[2];
  out[12] = -vec3Dot(s, eye);

  out[1] = u[0];
  out[5] = u[1];
  out[9] = u[2];
  out[13] = -vec3Dot(u, eye);

  out[2] = -f[0];
  out[6] = -f[1];
  out[10] = -f[2];
  out[14] = vec3Dot(f, eye);

  out[3] = 0;
  out[7] = 0;
  out[11] = 0;
  out[15] = 1;
  return out;
}

export function mat4Perspective(fovYRad: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovYRad * 0.5);
  const nf = 1 / (near - far);
  const out = new Float64Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function mat4Ortho(orthoHeight: number, aspect: number, near: number, far: number): Mat4 {
  const top = orthoHeight * 0.5;
  const right = top * aspect;
  const nf = 1 / (near - far);
  const out = new Float64Array(16);
  out[0] = 1 / right;
  out[5] = 1 / top;
  out[10] = 2 * nf;
  out[14] = (far + near) * nf;
  out[15] = 1;
  return out;
}

/** Check whether a 4x4 matrix represents a rigid transform (unit scale, no shear, det ~ +1). */
export function mat4ScaleFactors(m: ArrayLike<number>): [number, number, number] {
  const sx = Math.hypot(m[0] ?? 0, m[1] ?? 0, m[2] ?? 0);
  const sy = Math.hypot(m[4] ?? 0, m[5] ?? 0, m[6] ?? 0);
  const sz = Math.hypot(m[8] ?? 0, m[9] ?? 0, m[10] ?? 0);
  return [sx, sy, sz];
}

export function mat4Determinant3(m: ArrayLike<number>): number {
  const m00 = m[0] ?? 0, m10 = m[1] ?? 0, m20 = m[2] ?? 0;
  const m01 = m[4] ?? 0, m11 = m[5] ?? 0, m21 = m[6] ?? 0;
  const m02 = m[8] ?? 0, m12 = m[9] ?? 0, m22 = m[10] ?? 0;
  return (
    m00 * (m11 * m22 - m12 * m21) -
    m01 * (m10 * m22 - m12 * m20) +
    m02 * (m10 * m21 - m11 * m20)
  );
}

/** Extract rotation matrix [R] from unit quaternion as 3x3 row-major array. */
export function quatToMat3(q: Quat): [number, number, number, number, number, number, number, number, number] {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    1 - (yy + zz), xy - wz, xz + wy,
    xy + wz, 1 - (xx + zz), yz - wx,
    xz - wy, yz + wx, 1 - (xx + yy),
  ];
}

/** Rotate a symmetric 3x3 inertia tensor [Ixx, Iyy, Izz, Ixy, Ixz, Iyz] by quaternion q: R * I * R^T. */
export function rotateInertiaTensor(
  inertia: readonly [number, number, number, number, number, number],
  q: Quat,
): [number, number, number, number, number, number] {
  const [ixx, iyy, izz, ixy, ixz, iyz] = inertia;
  const I = [ixx, ixy, ixz, ixy, iyy, iyz, ixz, iyz, izz];
  const R = quatToMat3(q);
  // T = I * R^T
  const T = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      T[r * 3 + c] =
        I[r * 3 + 0]! * R[c * 3 + 0]! +
        I[r * 3 + 1]! * R[c * 3 + 1]! +
        I[r * 3 + 2]! * R[c * 3 + 2]!;
    }
  }
  // Out = R * T
  const O = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      O[r * 3 + c] =
        R[r * 3 + 0]! * T[0 * 3 + c]! +
        R[r * 3 + 1]! * T[1 * 3 + c]! +
        R[r * 3 + 2]! * T[2 * 3 + c]!;
    }
  }
  return [
    cleanZero(O[0]!),
    cleanZero(O[4]!),
    cleanZero(O[8]!),
    cleanZero(0.5 * (O[1]! + O[3]!)),
    cleanZero(0.5 * (O[2]! + O[6]!)),
    cleanZero(0.5 * (O[5]! + O[7]!)),
  ];
}

export function emptyAabb(): Aabb {
  return {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  };
}

export function isValidAabb(aabb: Aabb): boolean {
  return (
    Number.isFinite(aabb.min[0]) &&
    Number.isFinite(aabb.max[0]) &&
    aabb.min[0] <= aabb.max[0]
  );
}

export function expandAabbPoint(aabb: Aabb, p: Vec3): void {
  if (p[0] < aabb.min[0]) aabb.min[0] = p[0];
  if (p[1] < aabb.min[1]) aabb.min[1] = p[1];
  if (p[2] < aabb.min[2]) aabb.min[2] = p[2];
  if (p[0] > aabb.max[0]) aabb.max[0] = p[0];
  if (p[1] > aabb.max[1]) aabb.max[1] = p[1];
  if (p[2] > aabb.max[2]) aabb.max[2] = p[2];
}

export function mergeAabb(target: Aabb, other: Aabb): void {
  if (!isValidAabb(other)) return;
  expandAabbPoint(target, other.min);
  expandAabbPoint(target, other.max);
}

export function transformAabb(local: Aabb, matrix: Mat4): Aabb {
  const out = emptyAabb();
  if (!isValidAabb(local)) return out;
  const xs = [local.min[0], local.max[0]];
  const ys = [local.min[1], local.max[1]];
  const zs = [local.min[2], local.max[2]];
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        expandAabbPoint(out, mat4TransformPoint(matrix, [x, y, z]));
      }
    }
  }
  return out;
}

export function aabbCenter(aabb: Aabb): [number, number, number] {
  return cleanVec3([
    0.5 * (aabb.min[0] + aabb.max[0]),
    0.5 * (aabb.min[1] + aabb.max[1]),
    0.5 * (aabb.min[2] + aabb.max[2]),
  ]);
}

export function aabbSize(aabb: Aabb): [number, number, number] {
  return cleanVec3([
    aabb.max[0] - aabb.min[0],
    aabb.max[1] - aabb.min[1],
    aabb.max[2] - aabb.min[2],
  ]);
}

/**
 * JointMotion per §22.3.1:
 *   hinge = T(anchor) * R(axis, value - rest) * T(-anchor)
 *   slide = T(axis * (value - rest))
 */
export function computeJointMotionMatrix(
  type: "hinge" | "slide" | "fixed" | "ball" | "free",
  axis: Vec3,
  anchor: Vec3,
  value: number,
  rest: number,
): Mat4 {
  const delta = value - rest;
  if (type === "hinge") {
    const n = vec3Normalize(axis, [0, 1, 0]);
    const r = mat4FromTrs([0, 0, 0], quatFromAxisAngle(n, delta));
    return mat4Multiply(mat4FromTranslation(anchor), mat4Multiply(r, mat4FromTranslation([-anchor[0], -anchor[1], -anchor[2]])));
  }
  if (type === "slide") {
    const n = vec3Normalize(axis, [1, 0, 0]);
    return mat4FromTranslation(vec3Scale(n, delta));
  }
  return mat4Identity();
}
