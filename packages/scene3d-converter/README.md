# `@sentropic/scene3d-converter` (private, lot R1)

Dependency-free Node/TypeScript converter and `st-gltf/1` conformance oracle for
the 3D asset pipeline (`design.md` §3.1, §5.1, §5.2, §22.3.1, §22.3.5, §22.3.6).

- Zero runtime dependencies (uses Node built-ins `node:crypto`, `node:zlib`, `node:fs`, `node:path`).
- Zero dev dependencies added (reuses workspace root `typescript` and `vitest`).
- Zero engine dependencies (no three.js, no Babylon.js).
- Zero Python.

## Modules

- `checker.ts` — `st-gltf/1` conventions and writer-invariants checker (fails closed on invalid GLB, missing/wrong `stConventions`/`forwardAxis`/`conversionForm`, wrong units/up axis/handedness, a root with the abandoned root-only rotation, unknown required extensions, compressed extensions such as Draco/meshopt/KTX2, forbidden image MIME types, missing or duplicate `extras.occ`, missing `extras.item`/`extras.label`, scale on instance nodes, dequantisation holder rules, missing `POSITION`/animation `min`/`max`, `byteStride` on index/animation bufferViews, <32-bit indices for >= 65 535 vertices).
- `readers/gltf.ts` — GLB / glTF 2.0 reader. It does not decode animations, and it merges the primitives of a mesh under the first material.
- `readers/stl.ts` — binary and ASCII STL reader with crease-split normals.
- `readers/urdf.ts` — safe zero-dependency XML tag reader + rigid URDF subset (`robot`, `material`, `link`/`inertial`/`visual`/`geometry`, `joint` with `parent`/`child`/`origin`/`axis`/`limit`) + traversal-safe mesh path resolver.
- `builder.ts` — expanded occurrence tree builder, path-derived occurrence ids (crosswalk or provisional model-only mode), content-hash mesh reuse, baked visual origins/scales, Z-up → Y-up per-piece conversion (see [Format: axes](#format-axes)), joint/inertial/explode extras.
- `simplify.ts` — plain-TypeScript grid vertex-clustering LOD fallback (`quality: "unknown"`).
- `writer.ts` — deterministic GLB 2.0 writer enforcing all R1 writer invariants.
- `rasterizer.ts` — deterministic software rasteriser (conformance oracle).
- `png.ts` — deterministic CRC-32 + `node:zlib` RGBA PNG encoder/decoder and 24-bit flat-id PNG encoder.
- `hit-regions.ts` — exact pixel-edge contour tracer emitting SVG paths with `fill-rule="evenodd"` holes and guaranteed-inside label anchors (fully hidden instances omitted).
- `manifest.ts` — `st-asset-manifest/1` emitter (sha256 per file, stored/rendered triangles, raw/gzip bytes, source digest, licence).
- `replay-bundle.ts` — read-only check of a replay bundle (`scene.glb` + `trajectory.v1.json`) against the per-piece convention.
- `fixtures.ts` — code-generated `articulated-stand` fixture kit with 1 mm mating-face clearance.

## Format: axes

There is one convention: **per-piece conversion**. It is the `stp-robot` sim-harness spec §2.6. Every `st-gltf/1` file declares it in `asset.extras`, and the checker refuses a file that does not:

```json
{ "stConventions": "st-gltf/1", "units": "m", "upAxis": "Y", "forwardAxis": "+Z", "conversionForm": "per-piece", "handedness": "right" }
```

Sources (URDF, MJCF, MuJoCo) are Z-up, forward `+X`, left `+Y`. Files are Y-up, forward `+Z`, left `+X`, both in the model frame and in the local frame of every piece.

| Value | Source | File |
|---|---|---|
| Root nodes (`robot_root`, `environment_root`, URDF root link) | — | identity |
| Node translation, vertex, normal, joint axis, center of mass | `(x, y, z)` | `(y, z, x)` |
| Node rotation | MuJoCo `[qw, qx, qy, qz]` | glTF `[qy, qz, qx, qw]`, normalized, `w >= 0` |
| Inertia `[Ixx, Iyy, Izz, Ixy, Ixz, Iyz]` | `[a, b, c, d, e, f]` | `[b, c, a, f, d, e]` |

`q` and `-q` are the same pose. Terrain follows the same rules.

**Abandoned form: root-only rotation.** An earlier version rotated the root by `[-0.5, -0.5, -0.5, 0.5]` and left meshes, joint axes and inertial values Z-up. World positions are the same in both forms, but node orientations are not. The checker refuses a root with that rotation.

**Node hierarchy.** `stp-robot` files are flat: each body is a direct child of `robot_root`, so its node pose is its world pose. Files built from a URDF keep links nested, so a node pose is relative to the parent link. Do not write a world pose to a nested node.

**glTF and STL input.** Axes are not converted. A plain glTF source is assumed to follow the glTF axes, and the manifest says that this is unverified. An `st-gltf/1` source without the declaration is refused.

### `trajectory.v1.json`

`qpos` and `qvel` stay in MuJoCo axes: Z-up, forward `+X`, quaternions `[qw, qx, qy, qz]`. A replay **must** convert them on input and must never apply them as they are to GLB nodes:

- free-body position `qpos[0..2]`: `zUpToYUpPosition`;
- free-body quaternion `qpos[3..6]`: `mujocoQuatToGltf`;
- hinge and slide values are scalars about converted axes: no change;
- free-body velocities in `qvel`: `zUpToYUpPosition` on the linear part and on the angular part.

### Checking a replay bundle

```sh
npm run build -w @sentropic/scene3d-converter
node packages/scene3d-converter/dist/cli.js bundle <dir with scene.glb and trajectory.v1.json>
```

The report covers identity roots, flat bodies, materials by name, local axes, and the poses of free bodies: they must match the trajectory once converted, and must not match it raw. It also shows `failureReason`. The exit code is 1 when a check fails.

Not covered: poses of articulated bodies, which need forward kinematics from `model.xml`, and `qvel`. The bundles are not in this repository, so CI runs these checks on a synthetic bundle only.

## Oracle rasteriser normative rules (§22.3.5, §22.3.6)

1. **Screen space**: origin at top-left, `+X` right, `+Y` down, pixel centers at `(px + 0.5, py + 0.5)`.
2. **Projection & clipping**: right-handed, `+Y` up, metres, radians; supports `{ fovY }`, `{ orthoHeight }`, and `{ matrix }`; Sutherland–Hodgman clip against near plane (`clip.z + clip.w >= 0 && clip.w > 1e-6`) before perspective divide.
3. **Rasterisation & ties**: CCW front-face winding (back-face culling enabled by default); exact top-left fill rule on screen-space edge functions so shared edges draw once; NDC `z ∈ [-1, 1]`, strictly closer (`z < depthBuffer`) wins, exact depth ties keep the earlier triangle in catalogue + triangle index order.
4. **Flat-id buffer (§22.3.5)**: background = `0`; instance at catalogue index `i` encodes `id = i + 1` on 24 bits (`R = id & 0xff`, `G = (id >> 8) & 0xff`, `B = (id >> 16) & 0xff`, `A = 255`); props start at `2^23` (`8388608`).
5. **Screen-door reveal (§3.5, §22.3.5)**: ordered 4×4 Bayer matrix indexed on `(px & 3, py & 3)` from top-left; when any visible reveal-target instance (`state & 8`) is present, `dimmed` (`4`) and `ghost` (`5`) occluders discard pixels where `BAYER_4X4[(py & 3) * 4 + (px & 3)] >= 8`.
6. **Shading equation (§22.3.6)**: in linear light, for albedo `a`, model-frame vertical normal `n_y`, and view-frame unit normal `n_view`:
   `L = a * (0.30 + (0.60 - 0.30) * (0.5 + 0.5 * n_y) + 0.45 * max(0, dot(n_view, l)))`,
   with `l = normalize(-0.4, 0.7, 0.6)` in camera frame; clamped to `[0, 1]` and encoded to 8-bit sRGB. No specular, no shadow, no tone mapping.
7. **Determinism**: identical scene, camera and options produce byte-for-byte identical `idBuffer`, `rgba`, PNG (`node:zlib` fixed level 6, filter 0), SVG hit regions, and GLB.

## CLI

```sh
npm run build -w @sentropic/scene3d-converter
node packages/scene3d-converter/dist/cli.js urdf <robot.urdf> --out <dir> --id robot --licence Apache-2.0 --views
node packages/scene3d-converter/dist/cli.js stl <part.stl> --out <dir> --scale 0.001 --views
node packages/scene3d-converter/dist/cli.js glb <input.glb> --out <dir> --views
node packages/scene3d-converter/dist/cli.js check <model.glb>
node packages/scene3d-converter/dist/cli.js bundle <dir>
```
