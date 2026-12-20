import type { MeshGeometry } from "./ir.js";
import { buildCreaseSplitGeometry } from "./readers/stl.js";

/**
 * Code-generated watertight primitive geometries with outward CCW winding
 * and crease-split normals. Used for URDF primitive visuals and synthetic fixtures.
 */

export function buildBoxGeometry(sx: number, sy: number, sz: number): MeshGeometry {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;

  const positions = new Float32Array([
    -hx, -hy, -hz, // 0
     hx, -hy, -hz, // 1
     hx,  hy, -hz, // 2
    -hx,  hy, -hz, // 3
    -hx, -hy,  hz, // 4
     hx, -hy,  hz, // 5
     hx,  hy,  hz, // 6
    -hx,  hy,  hz, // 7
  ]);

  const indices = new Uint32Array([
    // +Z
    4, 5, 6, 4, 6, 7,
    // -Z
    0, 3, 2, 0, 2, 1,
    // +X
    5, 1, 2, 5, 2, 6,
    // -X
    0, 4, 7, 0, 7, 3,
    // +Y
    7, 6, 2, 7, 2, 3,
    // -Y
    0, 1, 5, 0, 5, 4,
  ]);

  return buildCreaseSplitGeometry(positions, indices, 35);
}

/** Cylinder aligned with the Z axis (matching URDF convention). */
export function buildCylinderGeometry(radius: number, length: number, segments = 20): MeshGeometry {
  const hz = length * 0.5;
  const seg = Math.max(6, segments);
  const rawPos: number[] = [];
  const rawIdx: number[] = [];

  // Bottom ring (0..seg-1), top ring (seg..2*seg-1), centers (2*seg, 2*seg+1)
  for (let i = 0; i < seg; i += 1) {
    const a = (i / seg) * Math.PI * 2;
    rawPos.push(Math.cos(a) * radius, Math.sin(a) * radius, -hz);
  }
  for (let i = 0; i < seg; i += 1) {
    const a = (i / seg) * Math.PI * 2;
    rawPos.push(Math.cos(a) * radius, Math.sin(a) * radius, hz);
  }
  const botCenter = seg * 2;
  const topCenter = seg * 2 + 1;
  rawPos.push(0, 0, -hz, 0, 0, hz);

  for (let i = 0; i < seg; i += 1) {
    const n = (i + 1) % seg;
    // Side wall CCW outward
    rawIdx.push(i, n, seg + n, i, seg + n, seg + i);
    // Top cap (+Z)
    rawIdx.push(topCenter, seg + i, seg + n);
    // Bottom cap (-Z)
    rawIdx.push(botCenter, n, i);
  }

  return buildCreaseSplitGeometry(new Float32Array(rawPos), new Uint32Array(rawIdx), 45);
}

export function buildSphereGeometry(radius: number, rings = 10, sectors = 16): MeshGeometry {
  const rCount = Math.max(4, rings);
  const sCount = Math.max(8, sectors);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rCount; r += 1) {
    const theta = (r / rCount) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let s = 0; s <= sCount; s += 1) {
      const phi = (s / sCount) * Math.PI * 2;
      const nx = sinT * Math.cos(phi);
      const ny = cosT;
      const nz = sinT * Math.sin(phi);
      normals.push(nx, ny, nz);
      positions.push(nx * radius, ny * radius, nz * radius);
    }
  }

  const stride = sCount + 1;
  for (let r = 0; r < rCount; r += 1) {
    for (let s = 0; s < sCount; s += 1) {
      const a = r * stride + s;
      const b = a + stride;
      if (r !== 0) indices.push(a, a + 1, b);
      if (r !== rCount - 1) indices.push(a + 1, b + 1, b);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint32Array(indices),
  };
}

/**
 * Rectangular frame with a centered through-hole in the XY plane (thickness along Z).
 * Useful for testing SVG even-odd hit-region holes (§5.5).
 */
export function buildFrameWindowGeometry(
  outerW: number,
  outerH: number,
  innerW: number,
  innerH: number,
  depth: number,
): MeshGeometry {
  const railX = (outerW - innerW) * 0.5;
  const railY = (outerH - innerH) * 0.5;
  const boxes: { cx: number; cy: number; sx: number; sy: number }[] = [
    // Left vertical rail
    { cx: -(innerW * 0.5 + railX * 0.5), cy: 0, sx: railX, sy: outerH },
    // Right vertical rail
    { cx: innerW * 0.5 + railX * 0.5, cy: 0, sx: railX, sy: outerH },
    // Top horizontal rail (between left and right rails)
    { cx: 0, cy: innerH * 0.5 + railY * 0.5, sx: innerW, sy: railY },
    // Bottom horizontal rail (between left and right rails)
    { cx: 0, cy: -(innerH * 0.5 + railY * 0.5), sx: innerW, sy: railY },
  ];
  return mergeGeometries(
    boxes.map((b) => ({
      geometry: buildBoxGeometry(b.sx, b.sy, depth),
      offset: [b.cx, b.cy, 0] as const,
    })),
  );
}

export function mergeGeometries(
  parts: readonly { geometry: MeshGeometry; offset?: readonly [number, number, number] }[],
): MeshGeometry {
  const totalVerts = parts.reduce((sum, p) => sum + p.geometry.positions.length / 3, 0);
  const totalIdx = parts.reduce((sum, p) => sum + p.geometry.indices.length, 0);
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const part of parts) {
    const ox = part.offset?.[0] ?? 0;
    const oy = part.offset?.[1] ?? 0;
    const oz = part.offset?.[2] ?? 0;
    const p = part.geometry.positions;
    const n = part.geometry.normals;
    const idx = part.geometry.indices;

    for (let i = 0; i < p.length; i += 3) {
      positions[vOff * 3 + i] = p[i]! + ox;
      positions[vOff * 3 + i + 1] = p[i + 1]! + oy;
      positions[vOff * 3 + i + 2] = p[i + 2]! + oz;
      normals[vOff * 3 + i] = n[i]!;
      normals[vOff * 3 + i + 1] = n[i + 1]!;
      normals[vOff * 3 + i + 2] = n[i + 2]!;
    }
    for (let i = 0; i < idx.length; i += 1) {
      indices[iOff + i] = idx[i]! + vOff;
    }
    vOff += p.length / 3;
    iOff += idx.length;
  }

  return { positions, normals, indices };
}
