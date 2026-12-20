import type { CameraSpec, SceneIR, SceneNodeIR } from "./ir.js";
import {
  mat4FromTrs,
  mat4LookAt,
  mat4Multiply,
  mat4Ortho,
  mat4Perspective,
  mat4TransformNormal,
  mat4TransformPoint,
  mat4TransformVec4,
  vec3Normalize,
  type Mat4,
} from "./math.js";

/**
 * Deterministic software rasteriser — CONFORMANCE ORACLE for st-gltf/1 (§5.2, §22.3.5, §22.3.6).
 *
 * Exact normative rules:
 * - Screen origin at top-left, +X right, +Y down, pixel centers at (px + 0.5, py + 0.5).
 * - Right-handed, +Y up, metres, radians; CCW front-face winding (back-face culling on by default).
 * - Sutherland–Hodgman clip against near plane (clip.z + clip.w >= 0) before perspective divide.
 * - Top-left fill rule on screen-space edge functions: shared edges are drawn exactly once.
 * - Depth test: NDC z in [-1, 1]; strictly closer (z < zBuffer) wins; exact ties keep the earlier
 *   triangle in deterministic catalogue + triangle index order.
 * - Flat-id buffer (§22.3.5): background = 0; instance index i -> id = i + 1 (24-bit integer).
 * - Reveal pattern (§3.5 / §22.3.5): ordered 4x4 Bayer screen-door matrix indexed on (px & 3, py & 3)
 *   from top-left. When any reveal-target instance exists and a dimmed (4) or ghost (5) instance
 *   draws at (px, py), pixels matching the Bayer threshold are discarded (skipped in depth & id).
 * - Shading equation (§22.3.6), in linear light:
 *     L = a * (G + (S - G) * (0.5 + 0.5 * n_y) + K * max(0, dot(n_view, l)))
 *     G = 0.30, S = 0.60, K = 0.45, l = normalize(-0.4, 0.7, 0.6) in camera frame.
 *     n_y is the unit normal's vertical component in the model frame.
 *     Clamped to [0, 1] and encoded to 8-bit sRGB.
 */

export const ORACLE_SHADING_G = 0.30;
export const ORACLE_SHADING_S = 0.60;
export const ORACLE_SHADING_K = 0.45;
export const ORACLE_LIGHT_DIR_CAMERA = vec3Normalize([-0.4, 0.7, 0.6]);

/** Ordered 4x4 screen-door discard mask (1 = discard half of occluder pixels in checker/Bayer order). */
const BAYER_4X4 = [
   0,  8,  2, 10,
  12,  4, 14,  6,
   3, 11,  1,  9,
  15,  7, 13,  5,
];

export interface RasterInstanceInfo {
  /** 0-based catalogue order index. */
  index: number;
  /** 1-based flat-id encoded in the oracle id buffer (index + 1). */
  id: number;
  occ: string;
  item: string;
  label: string;
  meshIndex?: number;
  worldMatrix: Mat4;
}

export interface RasterOptions {
  width: number;
  height: number;
  /** Transparent background when omitted or null; otherwise [r, g, b, a] sRGB 0..255. */
  background?: readonly [number, number, number, number] | null;
  /** Cull back-facing (CW in screen space) triangles. Default: true. */
  backfaceCull?: boolean;
  /** Draw subtle 1px silhouette/id-edge outlines on poster RGBA. Default: false (pure oracle shading). */
  outlines?: boolean;
  outlineColor?: readonly [number, number, number, number];
  /** Optional per-instance state byte map (§22.3.1: look in bits 0..2, reveal in bit 3, non-pickable in bit 4). */
  instanceStates?: Readonly<Record<number, number>>;
  /** Optional per-instance linear/sRGB override colour [r,g,b] (0..1 linear). */
  instanceAlbedos?: Readonly<Record<number, readonly [number, number, number]>>;
  /** Optional root transform applied before model matrices (world-from-model). */
  rootTransform?: Mat4;
}

export interface RasterResult {
  width: number;
  height: number;
  /** Shaded poster RGBA (sRGB, 8-bit, top-left origin). */
  rgba: Uint8Array;
  /** Flat occurrence-id buffer (0 = background, i+1 = instance i). */
  idBuffer: Uint32Array;
  /** Depth buffer in NDC z ([-1, 1], Infinity = clear). */
  depthBuffer: Float32Array;
  /** Flattened instance catalogue in deterministic pre-order matching idBuffer. */
  instances: RasterInstanceInfo[];
}

export function srgbToLinear(c: number): number {
  const x = Math.max(0, Math.min(1, c));
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

export function linearToSrgb(c: number): number {
  const x = Math.max(0, Math.min(1, c));
  return x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
}

interface ClipVertex {
  cx: number;
  cy: number;
  cz: number;
  cw: number;
  /** Model-space normal Y component (for §22.3.6 hemisphere term). */
  nyModel: number;
  /** View-space unit normal. */
  nxView: number;
  nyView: number;
  nzView: number;
}

function lerpClipVertex(a: ClipVertex, b: ClipVertex, t: number): ClipVertex {
  const u = 1 - t;
  return {
    cx: a.cx * u + b.cx * t,
    cy: a.cy * u + b.cy * t,
    cz: a.cz * u + b.cz * t,
    cw: a.cw * u + b.cw * t,
    nyModel: a.nyModel * u + b.nyModel * t,
    nxView: a.nxView * u + b.nxView * t,
    nyView: a.nyView * u + b.nyView * t,
    nzView: a.nzView * u + b.nzView * t,
  };
}

/** Clip polygon against the glTF/OpenGL near plane: z + w >= 0 (and w > 1e-6). */
function clipNearPlane(poly: ClipVertex[]): ClipVertex[] {
  if (poly.length === 0) return [];
  const out: ClipVertex[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const da = a.cz + a.cw;
    const db = b.cz + b.cw;
    const aIn = da >= 0 && a.cw > 1e-6;
    const bIn = db >= 0 && b.cw > 1e-6;
    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const denom = da - db;
      const t = Math.abs(denom) > 1e-12 ? da / denom : 0;
      out.push(lerpClipVertex(a, b, Math.max(0, Math.min(1, t))));
    } else if (!aIn && bIn) {
      const denom = da - db;
      const t = Math.abs(denom) > 1e-12 ? da / denom : 0;
      out.push(lerpClipVertex(a, b, Math.max(0, Math.min(1, t))));
      out.push(b);
    }
  }
  return out;
}

function edgeFunction(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  return (px - ax) * (by - ay) - (py - ay) * (bx - ax);
}

function isTopLeftEdge(ax: number, ay: number, bx: number, by: number): boolean {
  const dy = by - ay;
  const dx = bx - ax;
  // In screen space with Y pointing downwards, top edge is horizontal going right (dy == 0 && dx > 0)
  // or left edge going down (dy > 0).
  return (dy === 0 && dx > 0) || dy > 0;
}

export function buildViewProjectionMatrix(camera: CameraSpec, width: number, height: number): {
  view: Mat4;
  proj: Mat4;
  viewProj: Mat4;
} {
  const aspect = Math.max(1e-6, width / Math.max(1, height));
  const view = mat4LookAt(camera.position, camera.target, camera.up);
  let proj: Mat4;
  if ("fovY" in camera.projection) {
    proj = mat4Perspective(camera.projection.fovY, aspect, camera.near, camera.far);
  } else if ("orthoHeight" in camera.projection) {
    proj = mat4Ortho(camera.projection.orthoHeight, aspect, camera.near, camera.far);
  } else {
    proj = new Float64Array(camera.projection.matrix);
  }
  return { view, proj, viewProj: mat4Multiply(proj, view) };
}

export function collectSceneInstances(scene: SceneIR, rootTransform?: Mat4): RasterInstanceInfo[] {
  const instances: RasterInstanceInfo[] = [];
  const identity = mat4FromTrs([0, 0, 0], [0, 0, 0, 1]);
  const baseMat = rootTransform ?? identity;

  const visit = (node: SceneNodeIR, parentMat: Mat4) => {
    const localMat = mat4FromTrs(node.translation, node.rotation, node.scale ?? [1, 1, 1]);
    const worldMatrix = mat4Multiply(parentMat, localMat);
    if (node.occ !== undefined) {
      const index = instances.length;
      const info: RasterInstanceInfo = {
        index,
        id: index + 1,
        occ: node.occ,
        item: node.item ?? "",
        label: node.label ?? "",
        worldMatrix,
      };
      if (node.meshIndex !== undefined) info.meshIndex = node.meshIndex;
      instances.push(info);
    }
    for (const child of node.children) {
      visit(child, worldMatrix);
    }
  };

  for (const r of scene.roots) visit(r, baseMat);
  return instances;
}

export function rasterizeScene(
  scene: SceneIR,
  camera: CameraSpec,
  options: RasterOptions,
): RasterResult {
  const { width, height } = options;
  const backfaceCull = options.backfaceCull ?? true;
  const pixelCount = width * height;
  const rgba = new Uint8Array(pixelCount * 4);
  const idBuffer = new Uint32Array(pixelCount);
  const depthBuffer = new Float32Array(pixelCount);
  depthBuffer.fill(Infinity);

  if (options.background) {
    const [br, bg, bb, ba] = options.background;
    for (let i = 0; i < pixelCount; i += 1) {
      const o = i * 4;
      rgba[o] = br;
      rgba[o + 1] = bg;
      rgba[o + 2] = bb;
      rgba[o + 3] = ba;
    }
  }

  const instances = collectSceneInstances(scene, options.rootTransform);
  const { view, viewProj } = buildViewProjectionMatrix(camera, width, height);

  // Check if any instance requests reveal (bit 3) so dimmed/ghost occluders use screen-door discard.
  let anyRevealTarget = false;
  if (options.instanceStates) {
    for (const inst of instances) {
      const state = options.instanceStates[inst.index] ?? 1;
      if ((state & 8) !== 0 && (state & 7) !== 0) {
        anyRevealTarget = true;
        break;
      }
    }
  }

  const lx = ORACLE_LIGHT_DIR_CAMERA[0];
  const ly = ORACLE_LIGHT_DIR_CAMERA[1];
  const lz = ORACLE_LIGHT_DIR_CAMERA[2];

  // Draw order: draw opaque/normal instances first, then dimmed/ghost if reveal is active
  // (order-independent depth test makes result identical, except screen-door discards occluders).
  for (const inst of instances) {
    if (inst.meshIndex === undefined) continue;
    const mesh = scene.meshes[inst.meshIndex];
    if (!mesh) continue;

    const state = options.instanceStates?.[inst.index] ?? 1;
    const look = state & 7;
    if (look === 0) continue; // hidden
    const notPickable = (state & 16) !== 0;
    const isOccluder = anyRevealTarget && (look === 4 || look === 5);

    // Base albedo in linear light
    const mat = mesh.materialIndex !== undefined ? scene.materials[mesh.materialIndex] : undefined;
    let ar = options.instanceAlbedos?.[inst.index]?.[0] ?? mat?.baseColorFactor[0] ?? 0.72;
    let ag = options.instanceAlbedos?.[inst.index]?.[1] ?? mat?.baseColorFactor[1] ?? 0.74;
    let ab = options.instanceAlbedos?.[inst.index]?.[2] ?? mat?.baseColorFactor[2] ?? 0.78;
    if (look === 5) {
      // Ghost look (§3.5): single neutral tint
      ar = 0.55;
      ag = 0.57;
      ab = 0.60;
    } else if (look === 4) {
      // Dimmed look: desaturated mid tint
      const lum = 0.2126 * ar + 0.7152 * ag + 0.0722 * ab;
      ar = ar * 0.35 + lum * 0.65;
      ag = ag * 0.35 + lum * 0.65;
      ab = ab * 0.35 + lum * 0.65;
    }

    const mv = mat4Multiply(view, inst.worldMatrix);
    const mvp = mat4Multiply(viewProj, inst.worldMatrix);
    const { positions, normals, indices } = mesh.geometry;
    const vertCount = positions.length / 3;

    // Pre-transform vertices for this mesh instance once (fast even for SO-101!)
    const clipX = new Float64Array(vertCount);
    const clipY = new Float64Array(vertCount);
    const clipZ = new Float64Array(vertCount);
    const clipW = new Float64Array(vertCount);
    const nModelY = new Float64Array(vertCount);
    const nViewX = new Float64Array(vertCount);
    const nViewY = new Float64Array(vertCount);
    const nViewZ = new Float64Array(vertCount);

    for (let v = 0; v < vertCount; v += 1) {
      const o = v * 3;
      const px = positions[o]!;
      const py = positions[o + 1]!;
      const pz = positions[o + 2]!;
      const c = mat4TransformVec4(mvp, [px, py, pz, 1]);
      clipX[v] = c[0];
      clipY[v] = c[1];
      clipZ[v] = c[2];
      clipW[v] = c[3];

      const nx = normals[o]!;
      const ny = normals[o + 1]!;
      const nz = normals[o + 2]!;
      const nm = mat4TransformNormal(inst.worldMatrix, [nx, ny, nz]);
      nModelY[v] = nm[1];
      const nv = mat4TransformNormal(mv, [nx, ny, nz]);
      nViewX[v] = nv[0];
      nViewY[v] = nv[1];
      nViewZ[v] = nv[2];
    }

    const triCount = Math.floor(indices.length / 3);
    for (let t = 0; t < triCount; t += 1) {
      const i0 = indices[t * 3]!;
      const i1 = indices[t * 3 + 1]!;
      const i2 = indices[t * 3 + 2]!;

      const v0: ClipVertex = {
        cx: clipX[i0]!, cy: clipY[i0]!, cz: clipZ[i0]!, cw: clipW[i0]!,
        nyModel: nModelY[i0]!, nxView: nViewX[i0]!, nyView: nViewY[i0]!, nzView: nViewZ[i0]!,
      };
      const v1: ClipVertex = {
        cx: clipX[i1]!, cy: clipY[i1]!, cz: clipZ[i1]!, cw: clipW[i1]!,
        nyModel: nModelY[i1]!, nxView: nViewX[i1]!, nyView: nViewY[i1]!, nzView: nViewZ[i1]!,
      };
      const v2: ClipVertex = {
        cx: clipX[i2]!, cy: clipY[i2]!, cz: clipZ[i2]!, cw: clipW[i2]!,
        nyModel: nModelY[i2]!, nxView: nViewX[i2]!, nyView: nViewY[i2]!, nzView: nViewZ[i2]!,
      };

      // Quick trivial reject on near plane
      const in0 = v0.cz + v0.cw >= 0 && v0.cw > 1e-6;
      const in1 = v1.cz + v1.cw >= 0 && v1.cw > 1e-6;
      const in2 = v2.cz + v2.cw >= 0 && v2.cw > 1e-6;
      if (!in0 && !in1 && !in2) continue;

      const poly = in0 && in1 && in2 ? [v0, v1, v2] : clipNearPlane([v0, v1, v2]);
      if (poly.length < 3) continue;

      // Fan-triangulate clipped polygon
      for (let p = 1; p < poly.length - 1; p += 1) {
        const a = poly[0]!;
        const b = poly[p]!;
        const c = poly[p + 1]!;

        const invWa = 1 / a.cw;
        const invWb = 1 / b.cw;
        const invWc = 1 / c.cw;

        const ax = (a.cx * invWa * 0.5 + 0.5) * width;
        const ay = (0.5 - a.cy * invWa * 0.5) * height;
        const az = a.cz * invWa;

        const bx = (b.cx * invWb * 0.5 + 0.5) * width;
        const by = (0.5 - b.cy * invWb * 0.5) * height;
        const bz = b.cz * invWb;

        const cx = (c.cx * invWc * 0.5 + 0.5) * width;
        const cy = (0.5 - c.cy * invWc * 0.5) * height;
        const cz = c.cz * invWc;

        // Signed area in screen space (Y down): CCW world triangle has negative screen area!
        const area = edgeFunction(ax, ay, bx, by, cx, cy);
        if (Math.abs(area) <= 1e-12) continue;
        if (backfaceCull && area > 0) continue;

        const invArea = 1 / area;
        const sign = area < 0 ? -1 : 1;

        const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
        const maxX = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)) - 1);
        const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
        const maxY = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)) - 1);
        if (minX > maxX || minY > maxY) continue;

        // Flip edge order when area < 0 so positive edge values lie inside.
        const tl0 = area < 0 ? isTopLeftEdge(cx, cy, bx, by) : isTopLeftEdge(bx, by, cx, cy);
        const tl1 = area < 0 ? isTopLeftEdge(ax, ay, cx, cy) : isTopLeftEdge(cx, cy, ax, ay);
        const tl2 = area < 0 ? isTopLeftEdge(bx, by, ax, ay) : isTopLeftEdge(ax, ay, bx, by);

        for (let py = minY; py <= maxY; py += 1) {
          const sy = py + 0.5;
          const rowOff = py * width;
          for (let px = minX; px <= maxX; px += 1) {
            if (isOccluder) {
              // Deterministic 4x4 screen-door discard (keeps half of pixels open so reveal target shows through)
              if (BAYER_4X4[(py & 3) * 4 + (px & 3)]! >= 8) continue;
            }
            const sx = px + 0.5;
            const e0 = edgeFunction(bx, by, cx, cy, sx, sy) * sign;
            const e1 = edgeFunction(cx, cy, ax, ay, sx, sy) * sign;
            const e2 = edgeFunction(ax, ay, bx, by, sx, sy) * sign;

            if (
              e0 < 0 || (e0 === 0 && !tl0) ||
              e1 < 0 || (e1 === 0 && !tl1) ||
              e2 < 0 || (e2 === 0 && !tl2)
            ) {
              continue;
            }

            const l0 = e0 * Math.abs(invArea);
            const l1 = e1 * Math.abs(invArea);
            const l2 = e2 * Math.abs(invArea);

            // Perspective-correct depth
            const z = l0 * az + l1 * bz + l2 * cz;
            if (z < -1 || z > 1) continue;

            const idx = rowOff + px;
            if (z >= depthBuffer[idx]!) continue;
            depthBuffer[idx] = z;

            if (!notPickable) {
              idBuffer[idx] = inst.id;
            }

            // Perspective-correct normal interpolation
            const wDenom = l0 * invWa + l1 * invWb + l2 * invWc;
            const invWD = wDenom > 1e-12 ? 1 / wDenom : 1;
            const b0 = l0 * invWa * invWD;
            const b1 = l1 * invWb * invWD;
            const b2 = l2 * invWc * invWD;

            const nyM = b0 * a.nyModel + b1 * b.nyModel + b2 * c.nyModel;
            const nvx = b0 * a.nxView + b1 * b.nxView + b2 * c.nxView;
            const nvy = b0 * a.nyView + b1 * b.nyView + b2 * c.nyView;
            const nvz = b0 * a.nzView + b1 * b.nzView + b2 * c.nzView;
            const nLen = Math.hypot(nvx, nvy, nvz) || 1;
            const ndotl = Math.max(0, (nvx * lx + nvy * ly + nvz * lz) / nLen);

            // §22.3.6 normative shading equation
            const light =
              ORACLE_SHADING_G +
              (ORACLE_SHADING_S - ORACLE_SHADING_G) * (0.5 + 0.5 * Math.max(-1, Math.min(1, nyM))) +
              ORACLE_SHADING_K * ndotl;

            const po = idx * 4;
            rgba[po] = Math.round(linearToSrgb(ar * light) * 255);
            rgba[po + 1] = Math.round(linearToSrgb(ag * light) * 255);
            rgba[po + 2] = Math.round(linearToSrgb(ab * light) * 255);
            rgba[po + 3] = 255;
          }
        }
      }
    }
  }

  // Optional 1px edge outline pass where occurrence id changes between neighbors
  if (options.outlines) {
    const [or, og, ob, oa] = options.outlineColor ?? [24, 28, 36, 255];
    const srcIds = idBuffer;
    for (let y = 0; y < height - 1; y += 1) {
      const row = y * width;
      for (let x = 0; x < width - 1; x += 1) {
        const i = row + x;
        const id = srcIds[i]!;
        if (id === 0) continue;
        if (srcIds[i + 1] !== id || srcIds[i + width] !== id) {
          const po = i * 4;
          rgba[po] = or;
          rgba[po + 1] = og;
          rgba[po + 2] = ob;
          rgba[po + 3] = oa;
        }
      }
    }
  }

  return { width, height, rgba, idBuffer, depthBuffer, instances };
}

/** Convenience projection helper matching §22.3.1 `project` (CSS px from top-left, y down). */
export function projectPoint(
  camera: CameraSpec,
  point: readonly [number, number, number],
  width: number,
  height: number,
): { x: number; y: number; depth: number; visible: boolean } {
  const { view, viewProj } = buildViewProjectionMatrix(camera, width, height);
  const v = mat4TransformPoint(view, point);
  const c = mat4TransformVec4(viewProj, [point[0], point[1], point[2], 1]);
  const invW = Math.abs(c[3]) > 1e-12 ? 1 / c[3] : 1;
  const nx = c[0] * invW;
  const ny = c[1] * invW;
  const nz = c[2] * invW;
  return {
    x: (nx * 0.5 + 0.5) * width,
    y: (0.5 - ny * 0.5) * height,
    depth: -v[2],
    visible: c[3] > 0 && nx >= -1 && nx <= 1 && ny >= -1 && ny <= 1 && nz >= -1 && nz <= 1,
  };
}
