import { describe, expect, it } from "vitest";
import { parseStl, parseUrdf, parseXml, readGltfAsset } from "../src/index.js";

function makeBinaryStlCube(size = 1): Uint8Array {
  const s = size * 0.5;
  const tris: [[number, number, number], [number, number, number], [number, number, number]][] = [
    // +Z
    [[-s, -s, s], [s, -s, s], [s, s, s]],
    [[-s, -s, s], [s, s, s], [-s, s, s]],
    // -Z
    [[-s, -s, -s], [-s, s, -s], [s, s, -s]],
    [[-s, -s, -s], [s, s, -s], [s, -s, -s]],
    // +X
    [[s, -s, s], [s, -s, -s], [s, s, -s]],
    [[s, -s, s], [s, s, -s], [s, s, s]],
    // -X
    [[-s, -s, -s], [-s, -s, s], [-s, s, s]],
    [[-s, -s, -s], [-s, s, s], [-s, s, -s]],
    // +Y
    [[-s, s, s], [s, s, s], [s, s, -s]],
    [[-s, s, s], [s, s, -s], [-s, s, -s]],
    // -Y
    [[-s, -s, -s], [s, -s, -s], [s, -s, s]],
    [[-s, -s, -s], [s, -s, s], [-s, -s, s]],
  ];
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  const header = new TextEncoder().encode("solid misleading-binary-header");
  new Uint8Array(buf).set(header, 0);
  view.setUint32(80, tris.length, true);
  let off = 84;
  for (const [a, b, c] of tris) {
    // leave stored normal 0 to verify reader derives geometric face normals
    view.setFloat32(off + 12, a[0], true);
    view.setFloat32(off + 16, a[1], true);
    view.setFloat32(off + 20, a[2], true);
    view.setFloat32(off + 24, b[0], true);
    view.setFloat32(off + 28, b[1], true);
    view.setFloat32(off + 32, b[2], true);
    view.setFloat32(off + 36, c[0], true);
    view.setFloat32(off + 40, c[1], true);
    view.setFloat32(off + 44, c[2], true);
    view.setUint16(off + 48, 0, true);
    off += 50;
  }
  return new Uint8Array(buf);
}

describe("STL reader (binary & ASCII)", () => {
  it("parses binary STL even when header begins with 'solid ' and splits normals on creases", () => {
    const geom = parseStl(makeBinaryStlCube(2), { creaseAngleDeg: 35 });
    expect(geom.indices.length / 3).toBe(12);
    // A cube has 6 faces * 4 crisp corner vertices = 24 vertices after crease splitting
    expect(geom.positions.length / 3).toBe(24);
    // Verify normals are unit-length axis-aligned
    for (let i = 0; i < geom.normals.length; i += 3) {
      const nx = geom.normals[i]!;
      const ny = geom.normals[i + 1]!;
      const nz = geom.normals[i + 2]!;
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 5);
    }
  });

  it("parses ASCII STL with scientific notation and applies unit scale", () => {
    const ascii = `solid tri
  facet normal 0 0 1
    outer loop
      vertex 0 0 0
      vertex 1.0e3 0 0
      vertex 0 2.0e3 0
    endloop
  endfacet
endsolid tri
`;
    const geom = parseStl(new TextEncoder().encode(ascii), { scale: 0.001 });
    expect(geom.indices.length / 3).toBe(1);
    expect(geom.positions[3]).toBeCloseTo(1, 6);
    expect(geom.positions[7]).toBeCloseTo(2, 6);
  });

  it("rejects truncated binary STL", () => {
    const bad = new Uint8Array(84 + 10);
    new DataView(bad.buffer).setUint32(80, 1, true);
    expect(() => parseStl(bad)).toThrow();
  });
});

describe("XML & URDF reader", () => {
  it("parses XML comments, declarations, entities, and self-closing tags", () => {
    const doc = parseXml(`<?xml version="1.0"?>
<!-- comment -->
<robot name="arm &amp; gripper">
  <link name="base"/>
</robot>`);
    expect(doc.tag).toBe("robot");
    expect(doc.attrs.name).toBe("arm & gripper");
    expect(doc.children[0]?.tag).toBe("link");
  });

  it("extracts links, visuals, materials, inertial, and joints with limits", () => {
    const urdf = `<?xml version="1.0"?>
<robot name="sample_arm">
  <material name="slate">
    <color rgba="0.2 0.3 0.4 1.0"/>
  </material>
  <link name="base_link">
    <inertial>
      <origin xyz="0 0 0.05" rpy="0 0 0"/>
      <mass value="1.5"/>
      <inertia ixx="0.01" ixy="0" ixz="0" iyy="0.02" iyz="0" izz="0.03"/>
    </inertial>
    <visual name="base_vis">
      <origin xyz="0 0 0.02" rpy="0 0 0"/>
      <geometry><mesh filename="meshes/base.stl" scale="0.001 0.001 0.001"/></geometry>
      <material name="slate"/>
    </visual>
  </link>
  <link name="arm_link">
    <visual>
      <geometry><box size="0.1 0.2 0.3"/></geometry>
      <material name="inline_amber"><color rgba="0.9 0.6 0.1 1"/></material>
    </visual>
  </link>
  <link name="ee_link">
    <visual>
      <geometry><mesh filename="meshes/ee.dae"/></geometry>
    </visual>
  </link>
  <joint name="shoulder" type="revolute">
    <parent link="base_link"/>
    <child link="arm_link"/>
    <origin xyz="0 0 0.1" rpy="0 0 1.5707963"/>
    <axis xyz="0 1 0"/>
    <limit lower="-1.5" upper="1.5" effort="10" velocity="2"/>
  </joint>
  <joint name="wrist_fixed" type="fixed">
    <parent link="arm_link"/>
    <child link="ee_link"/>
    <origin xyz="0 0 0.3" rpy="0 0 0"/>
  </joint>
</robot>`;
    const model = parseUrdf(urdf);
    expect(model.name).toBe("sample_arm");
    expect(model.links).toHaveLength(3);
    expect(model.joints).toHaveLength(2);
    expect(model.materials.get("slate")?.rgba).toEqual([0.2, 0.3, 0.4, 1]);
    expect(model.links[0]?.inertial?.mass).toBe(1.5);
    expect(model.links[0]?.visuals[0]?.geometry).toEqual({
      kind: "mesh",
      filename: "meshes/base.stl",
      scale: [0.001, 0.001, 0.001],
    });
    expect(model.links[1]?.visuals[0]?.materialRgba).toEqual([0.9, 0.6, 0.1, 1]);
    expect(model.joints[0]?.type).toBe("revolute");
    expect(model.joints[0]?.limit?.lower).toBe(-1.5);
    expect(model.joints[0]?.limit?.upper).toBe(1.5);
    expect(model.rootLink).toBe("base_link");
  });
});

describe("glTF/GLB reader", () => {
  it("reads positions, normals, indices, materials and node extras from a GLB", () => {
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const nrm = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const idx = new Uint16Array([0, 1, 2]);
    const bin = new Uint8Array(80);
    bin.set(new Uint8Array(pos.buffer), 0);
    bin.set(new Uint8Array(nrm.buffer), 36);
    bin.set(new Uint8Array(idx.buffer), 72);

    const json = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      materials: [{ name: "steel", pbrMetallicRoughness: { baseColorFactor: [0.5, 0.5, 0.6, 1] } }],
      nodes: [{ name: "plate", mesh: 0, translation: [1, 2, 3], extras: { occ: "o-1", item: "i-1", label: "Plate" } }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
      buffers: [{ byteLength: bin.byteLength }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 36 },
        { buffer: 0, byteOffset: 36, byteLength: 36 },
        { buffer: 0, byteOffset: 72, byteLength: 6 },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
        { bufferView: 1, componentType: 5126, count: 3, type: "VEC3" },
        { bufferView: 2, componentType: 5123, count: 3, type: "SCALAR" },
      ],
    };

    const asset = readGltfAsset(json, bin);
    expect(asset.meshes).toHaveLength(1);
    expect(asset.meshes[0]?.geometry.indices).toEqual(new Uint32Array([0, 1, 2]));
    expect(asset.meshes[0]?.geometry.positions[3]).toBeCloseTo(1, 6);
    expect(asset.materials[0]?.name).toBe("steel");
    expect(asset.nodes[0]?.translation).toEqual([1, 2, 3]);
    expect(asset.nodes[0]?.extras?.label).toBe("Plate");
  });
});
