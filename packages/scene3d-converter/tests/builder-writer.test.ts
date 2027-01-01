import { describe, expect, it } from "vitest";
import {
  buildBoxGeometry,
  buildSceneFromGltf,
  buildSceneFromUrdf,
  checkGlb,
  parseGlbContainer,
  parseUrdf,
  readGlb,
  resolveUrdfMeshPath,
  sha256Hex,
  simplifyGeometry,
  writeGlb,
} from "../src/index.js";

describe("scene builder & GLB writer (§3.1, §5.1, §5.2, §22.3.1)", () => {
  it("builds a deterministic st-gltf/1 GLB from URDF with joints, inertial, mesh reuse, and per-piece axes", () => {
    const urdf = `<?xml version="1.0"?>
<robot name="two_link_arm">
  <material name="blue"><color rgba="0.2 0.4 0.8 1"/></material>
  <link name="base">
    <inertial>
      <origin xyz="0 0 0.05" rpy="0 0 0"/>
      <mass value="2.0"/>
      <inertia ixx="0.01" ixy="0" ixz="0" iyy="0.02" iyz="0" izz="0.03"/>
    </inertial>
    <visual>
      <geometry><box size="0.2 0.2 0.1"/></geometry>
      <material name="blue"/>
    </visual>
  </link>
  <link name="arm_a">
    <visual>
      <geometry><box size="0.05 0.05 0.2"/></geometry>
      <material name="blue"/>
    </visual>
  </link>
  <link name="arm_b">
    <visual>
      <geometry><box size="0.05 0.05 0.2"/></geometry>
      <material name="blue"/>
    </visual>
  </link>
  <joint name="j_base_a" type="revolute">
    <parent link="base"/>
    <child link="arm_a"/>
    <origin xyz="0 0 0.1" rpy="0 0 0"/>
    <axis xyz="0 0 1"/>
    <limit lower="-1.57" upper="1.57"/>
  </joint>
  <joint name="j_a_b" type="prismatic">
    <parent link="arm_a"/>
    <child link="arm_b"/>
    <origin xyz="0 0 0.2" rpy="0 0 0"/>
    <axis xyz="1 0 0"/>
    <limit lower="0" upper="0.1"/>
  </joint>
</robot>`;

    const model = parseUrdf(urdf);
    const scene = buildSceneFromUrdf(model, {
      documentId: "test-arm",
      licence: "MIT",
      sourceDigest: sha256Hex(urdf),
      loadMesh: () => {
        throw new Error("unexpected mesh load");
      },
      computeExplode: true,
    });

    // arm_a and arm_b share identical 0.05x0.05x0.2 box -> mesh reuse!
    expect(scene.meshes).toHaveLength(2);

    const out1 = writeGlb(scene);
    const out2 = writeGlb(scene);
    expect(sha256Hex(out1.bytes)).toBe(sha256Hex(out2.bytes));

    const report = checkGlb(out1.bytes);
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.stats.joints).toBe(2);
    expect(report.stats.inertialNodes).toBe(1);
    expect(report.stats.duplicateMeshes).toBe(0);
    expect(report.stats.renderedTriangles).toBe(36); // 3 boxes * 12 tris
    expect(report.stats.storedTriangles).toBe(24); // 2 unique boxes * 12 tris

    const container = parseGlbContainer(out1.bytes);
    const assetExtras = (container.json!.asset as Record<string, unknown>).extras as Record<string, unknown>;
    expect(assetExtras.stConventions).toBe("st-gltf/1");
    expect(assetExtras.units).toBe("m");
    expect(assetExtras.upAxis).toBe("Y");
    expect(assetExtras.forwardAxis).toBe("+Z");
    expect(assetExtras.conversionForm).toBe("per-piece");

    const parsed = readGlb(out1.bytes);
    // The root is identity: the conversion is in each node, vertex and extra
    expect(parsed.nodes[0]?.translation).toEqual([0, 0, 0]);
    expect(parsed.nodes[0]?.rotation).toEqual([0, 0, 0, 1]);
    const inertial = parsed.nodes[0]?.extras?.inertial as Record<string, unknown>;
    expect(inertial.centreOfMass).toEqual([0, 0.05, 0]);
    const inertia = inertial.inertia as number[];
    [0.02, 0.03, 0.01, 0, 0, 0].forEach((v, i) => expect(inertia[i]).toBeCloseTo(v, 9));
    // All identified nodes carry unique occ, item, label and provisional flag
    const occs = new Set<string>();
    for (const n of parsed.nodes) {
      expect(typeof n.extras?.occ).toBe("string");
      expect(typeof n.extras?.item).toBe("string");
      expect(typeof n.extras?.label).toBe("string");
      expect(n.extras?.provisional).toBe(true);
      occs.add(n.extras!.occ as string);
    }
    expect(occs.size).toBe(parsed.nodes.length);

    // Joint extras carry anchor, axis, range, unit, rest
    const armANode = parsed.nodes.find((n) => n.name === "arm_a");
    const jA = armANode?.extras?.joint as Record<string, unknown>;
    expect(armANode?.translation).toEqual([0, 0.1, 0]);
    expect(jA.type).toBe("hinge");
    expect(jA.axis).toEqual([0, 1, 0]);
    expect(jA.unit).toBe("rad");
    expect(jA.anchor).toEqual([0, 0, 0]);
    expect(jA.range).toEqual([-1.57, 1.57]);

    const armBNode = parsed.nodes.find((n) => n.name === "arm_b");
    const jB = armBNode?.extras?.joint as Record<string, unknown>;
    expect(jB.type).toBe("slide");
    expect(jB.axis).toEqual([0, 0, 1]);
    expect(jB.unit).toBe("m");
  });

  it("converts the vertices and normals of each piece to local axes up +Y, forward +Z", () => {
    const model = parseUrdf(`<robot name="block"><link name="base"><visual>
  <origin xyz="1 2 3" rpy="0 0 0"/>
  <geometry><box size="0.3 0.2 0.1"/></geometry>
</visual></link></robot>`);
    const scene = buildSceneFromUrdf(model, {
      documentId: "block",
      licence: "MIT",
      sourceDigest: "0".repeat(64),
      loadMesh: () => null,
    });
    const { positions, normals, indices } = readGlb(writeGlb(scene).bytes).meshes[0]!.geometry;
    const at = (a: Float32Array, i: number) => [a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!] as const;
    // MuJoCo center (1, 2, 3) and half size (0.15, 0.1, 0.05)
    const center = [2, 3, 1] as const;
    const half = [0.1, 0.05, 0.15] as const;
    for (let i = 0; i < positions.length / 3; i += 1) {
      const p = at(positions, i);
      const n = at(normals, i);
      center.forEach((c, k) => expect(Math.abs(p[k]! - c)).toBeCloseTo(half[k]!, 5));
      // Each flat normal points to the face its vertex belongs to
      const outward = n.reduce((sum, v, k) => sum + v * (p[k]! - center[k]!), 0);
      const extent = n.reduce((sum, v, k) => sum + Math.abs(v) * half[k]!, 0);
      expect(outward).toBeCloseTo(extent, 5);
    }
    // Winding still agrees with the normals
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [at(positions, indices[i]!), at(positions, indices[i + 1]!), at(positions, indices[i + 2]!)];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
      const n = at(normals, indices[i]!);
      const facing =
        (u[1] * v[2] - u[2] * v[1]) * n[0] +
        (u[2] * v[0] - u[0] * v[2]) * n[1] +
        (u[0] * v[1] - u[1] * v[0]) * n[2];
      expect(facing).toBeGreaterThan(0);
    }
  });

  it("keeps declared axes on a glTF source and refuses an st-gltf/1 source that does not declare them", () => {
    const scene = buildSceneFromUrdf(
      parseUrdf(`<robot name="b"><link name="base"><visual><geometry><box size="1 1 1"/></geometry></visual></link></robot>`),
      { documentId: "b", licence: "MIT", sourceDigest: "0".repeat(64), loadMesh: () => null },
    );
    const options = { documentId: "b", licence: "MIT", sourceDigest: "0".repeat(64) };
    const asset = readGlb(writeGlb(scene).bytes);
    expect(buildSceneFromGltf(asset, options).diagnostics).toEqual([]);

    const undeclared = { ...asset, assetExtras: { stConventions: "st-gltf/1", upAxis: "Y" } };
    expect(() => buildSceneFromGltf(undeclared, options)).toThrow(/forwardAxis/);

    const plainGltf = { ...asset, assetExtras: {} };
    expect(buildSceneFromGltf(plainGltf, options).diagnostics.join()).toMatch(/unverified/);
  });

  it("refuses path traversal in resolveUrdfMeshPath", () => {
    expect(() =>
      resolveUrdfMeshPath("../../etc/passwd", "/tmp/robot/sub", { allowedRoot: "/tmp/robot" }),
    ).toThrow(/escapes allowed root/i);
  });

  it("simplifies dense geometry using grid vertex clustering and reports quality unknown", () => {
    // Build a dense grid of triangles
    const box = buildBoxGeometry(1, 1, 1);
    const res = simplifyGeometry(box, { targetTriangles: 4 });
    expect(res.quality).toBe("unknown");
    expect(res.geometry.indices.length / 3).toBeLessThanOrEqual(box.indices.length / 3);
  });

  it("uses 32-bit UNSIGNED_INT indices when vertex count >= 65535 (§5.2)", () => {
    // Build a mesh with 65536 vertices (disjoint triangles: 21846 tris * 3 = 65538 verts)
    const tris = 21846;
    const verts = tris * 3;
    const positions = new Float32Array(verts * 3);
    const normals = new Float32Array(verts * 3);
    const indices = new Uint32Array(verts);
    for (let t = 0; t < tris; t += 1) {
      const x = (t % 200) * 0.01;
      const y = Math.floor(t / 200) * 0.01;
      const b = t * 3;
      positions[b * 3] = x; positions[b * 3 + 1] = y;
      positions[(b + 1) * 3] = x + 0.005; positions[(b + 1) * 3 + 1] = y;
      positions[(b + 2) * 3] = x; positions[(b + 2) * 3 + 1] = y + 0.005;
      normals[b * 3 + 2] = 1; normals[(b + 1) * 3 + 2] = 1; normals[(b + 2) * 3 + 2] = 1;
      indices[b] = b; indices[b + 1] = b + 1; indices[b + 2] = b + 2;
    }

    const glb = writeGlb({
      documentId: "big-mesh",
      displayUnit: "m",
      sourceDigest: "0".repeat(64),
      sourceFormat: "synthetic",
      licence: "MIT",
      materials: [],
      meshes: [
        {
          key: "big",
          contentHash: "big",
          geometry: { positions, normals, indices },
          bounds: { min: [0, 0, 0], max: [2, 2, 0] },
          triangleCount: tris,
        },
      ],
      roots: [
        {
          path: ["big"],
          occ: "o-big",
          item: "i-big",
          label: "Big mesh",
          translation: [0, 0, 0],
          rotation: [0, 0, 0, 1],
          meshIndex: 0,
          children: [],
        },
      ],
      views: [],
      animations: [],
      diagnostics: [],
    });

    const container = parseGlbContainer(glb.bytes);
    const accessors = container.json!.accessors as Record<string, unknown>[];
    expect(accessors[2]!.componentType).toBe(5125); // UNSIGNED_INT
    const report = checkGlb(glb.bytes);
    expect(report.ok).toBe(true);
  });
});
