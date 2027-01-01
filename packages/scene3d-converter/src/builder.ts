import { createHash } from "node:crypto";
import { resolveOccurrenceIdentity, sha256Hex, type IdCrosswalk } from "./ids.js";
import {
  ST_CONVENTIONS,
  ST_CONVERSION_FORM,
  ST_FORWARD_AXIS,
  type InertialExtra,
  type JointExtra,
  type MaterialIR,
  type MeshGeometry,
  type MeshIR,
  type NamedView,
  type RegistrationExtra,
  type SceneIR,
  type SceneNodeIR,
} from "./ir.js";
import {
  aabbCenter,
  aabbSize,
  emptyAabb,
  expandAabbPoint,
  isValidAabb,
  mat4Determinant3,
  mat4FromTrs,
  mat4Multiply,
  mat4TransformNormal,
  mat4TransformPoint,
  mergeAabb,
  mujocoQuatToGltf,
  quatFromUrdfRpy,
  rotateInertiaTensor,
  transformAabb,
  vec3Length,
  vec3Normalize,
  vec3Sub,
  zUpToYUpInertia,
  zUpToYUpPosition,
  type Aabb,
  type Mat4,
} from "./math.js";
import { buildBoxGeometry, buildCylinderGeometry, buildSphereGeometry, mergeGeometries } from "./primitives.js";
import type { ReadGltfAsset } from "./readers/gltf.js";
import { buildCreaseSplitGeometry } from "./readers/stl.js";
import type { UrdfJoint, UrdfLink, UrdfModel } from "./readers/urdf.js";
import { simplifyGeometry } from "./simplify.js";

/**
 * SceneIR builders: assemble expanded instance trees with path-derived occurrence ids,
 * mesh reuse by content hash, joints with anchors, inertial metadata, and explode vectors
 * (§3.1, §5.1, §5.2, §5.3, §22.3.1, §22.4.1).
 */

export function computeGeometryBounds(geometry: MeshGeometry): Aabb {
  const bounds = emptyAabb();
  const p = geometry.positions;
  for (let i = 0; i < p.length; i += 3) {
    expandAabbPoint(bounds, [p[i]!, p[i + 1]!, p[i + 2]!]);
  }
  return bounds;
}

export function hashMeshContent(geometry: MeshGeometry, materialIndex?: number): string {
  const h = createHash("sha256");
  h.update(`m=${materialIndex ?? -1};v=${geometry.positions.length};i=${geometry.indices.length};`);
  h.update(new Uint8Array(geometry.positions.buffer, geometry.positions.byteOffset, geometry.positions.byteLength));
  h.update(new Uint8Array(geometry.normals.buffer, geometry.normals.byteOffset, geometry.normals.byteLength));
  h.update(new Uint8Array(geometry.indices.buffer, geometry.indices.byteOffset, geometry.indices.byteLength));
  return h.digest("hex");
}

/** Register a mesh into the scene, reusing an existing mesh index when geometry & material match. */
export function registerMesh(
  scene: SceneIR,
  key: string,
  geometry: MeshGeometry,
  materialIndex?: number,
): number {
  const contentHash = hashMeshContent(geometry, materialIndex);
  const existing = scene.meshes.findIndex((m) => m.contentHash === contentHash);
  if (existing !== -1) return existing;
  const entry: MeshIR = {
    key,
    contentHash,
    geometry,
    bounds: computeGeometryBounds(geometry),
    triangleCount: Math.floor(geometry.indices.length / 3),
  };
  if (materialIndex !== undefined) entry.materialIndex = materialIndex;
  scene.meshes.push(entry);
  return scene.meshes.length - 1;
}

function transformGeometry(
  geometry: MeshGeometry,
  translation: readonly [number, number, number],
  rotation: readonly [number, number, number, number],
  scale: readonly [number, number, number] = [1, 1, 1],
): MeshGeometry {
  const m = mat4FromTrs(translation, rotation, scale);
  const det = mat4Determinant3(m);
  const vertCount = geometry.positions.length / 3;
  const positions = new Float32Array(geometry.positions.length);
  const normals = new Float32Array(geometry.normals.length);

  for (let i = 0; i < vertCount; i += 1) {
    const o = i * 3;
    const tp = mat4TransformPoint(m, [geometry.positions[o]!, geometry.positions[o + 1]!, geometry.positions[o + 2]!]);
    positions[o] = tp[0];
    positions[o + 1] = tp[1];
    positions[o + 2] = tp[2];
    const tn = mat4TransformNormal(m, [geometry.normals[o]!, geometry.normals[o + 1]!, geometry.normals[o + 2]!]);
    normals[o] = tn[0];
    normals[o + 1] = tn[1];
    normals[o + 2] = tn[2];
  }

  const indices = new Uint32Array(geometry.indices);
  if (det < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1]!;
      indices[i + 1] = indices[i + 2]!;
      indices[i + 2] = tmp;
    }
  }
  return { positions, normals, indices };
}

/**
 * Convert the vertices and normals of one piece from Z-up to Y-up local axes.
 * The conversion is a rotation, so triangle winding is unchanged.
 */
function zUpToYUpGeometry(geometry: MeshGeometry): MeshGeometry {
  const convert = (src: Float32Array): Float32Array => {
    const out = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      out.set(zUpToYUpPosition([src[i]!, src[i + 1]!, src[i + 2]!]), i);
    }
    return out;
  };
  return {
    positions: convert(geometry.positions),
    normals: convert(geometry.normals),
    indices: geometry.indices,
  };
}

function mapUrdfJoint(joint: UrdfJoint): JointExtra | undefined {
  if (joint.type === "fixed") return undefined;
  if (joint.type === "revolute" || joint.type === "continuous") {
    const extra: JointExtra = {
      id: joint.name,
      type: "hinge",
      axis: vec3Normalize(joint.axis, [0, 0, 1]),
      anchor: [0, 0, 0],
      unit: "rad",
      rest: 0,
    };
    if (joint.type === "revolute" && joint.limit) {
      extra.range = [joint.limit.lower, joint.limit.upper];
    }
    return extra;
  }
  if (joint.type === "prismatic") {
    const extra: JointExtra = {
      id: joint.name,
      type: "slide",
      axis: vec3Normalize(joint.axis, [1, 0, 0]),
      anchor: [0, 0, 0],
      unit: "m",
      rest: 0,
    };
    if (joint.limit) {
      extra.range = [joint.limit.lower, joint.limit.upper];
    }
    return extra;
  }
  if (joint.type === "floating") {
    return { id: joint.name, type: "free", axis: [0, 1, 0], anchor: [0, 0, 0], unit: "m", rest: 0 };
  }
  return { id: joint.name, type: "ball", axis: [0, 1, 0], anchor: [0, 0, 0], unit: "rad", rest: 0 };
}

function mapUrdfInertial(link: UrdfLink): InertialExtra | undefined {
  if (!link.inertial) return undefined;
  const { origin, mass, inertia } = link.inertial;
  const q = quatFromUrdfRpy(origin.rpy[0], origin.rpy[1], origin.rpy[2]);
  const out: InertialExtra = {
    mass,
    centreOfMass: [origin.xyz[0], origin.xyz[1], origin.xyz[2]],
  };
  if (inertia) {
    out.inertia = rotateInertiaTensor(inertia, q);
  }
  return out;
}

/**
 * Compute hierarchical explode vectors (§5.3) in each node's parent frame.
 * Purely deterministic: moves each node away from its parent's subtree centroid,
 * scaled proportionally to bounding extent.
 */
export function computeHierarchicalExplodeVectors(scene: SceneIR, distanceFactor = 0.5): void {
  const computeSubtreeBounds = (node: SceneNodeIR, parentMat: Mat4): Aabb => {
    const localMat = mat4FromTrs(node.translation, node.rotation, node.scale ?? [1, 1, 1]);
    const worldMat = mat4Multiply(parentMat, localMat);
    const out = emptyAabb();
    if (node.meshIndex !== undefined) {
      const m = scene.meshes[node.meshIndex];
      if (m && isValidAabb(m.bounds)) {
        mergeAabb(out, transformAabb(m.bounds, worldMat));
      }
    }
    for (const child of node.children) {
      mergeAabb(out, computeSubtreeBounds(child, worldMat));
    }
    return out;
  };

  const assignExplode = (node: SceneNodeIR, parentCentroid: [number, number, number], parentMat: Mat4) => {
    const localMat = mat4FromTrs(node.translation, node.rotation, node.scale ?? [1, 1, 1]);
    const worldMat = mat4Multiply(parentMat, localMat);
    const b = computeSubtreeBounds(node, parentMat);
    const center = isValidAabb(b) ? aabbCenter(b) : [0, 0, 0] as [number, number, number];
    const span = isValidAabb(b) ? vec3Length(aabbSize(b)) : 0.1;

    if (!node.explode) {
      const dir = vec3Sub(center, parentCentroid);
      const len = vec3Length(dir);
      if (len > 1e-6) {
        const step = Math.max(0.02, span * distanceFactor);
        node.explode = [
          (dir[0] / len) * step,
          (dir[1] / len) * step,
          (dir[2] / len) * step,
        ];
      }
    }
    for (const child of node.children) {
      assignExplode(child, center, worldMat);
    }
  };

  const rootBounds = emptyAabb();
  for (const r of scene.roots) mergeAabb(rootBounds, computeSubtreeBounds(r, mat4FromTrs([0, 0, 0], [0, 0, 0, 1])));
  const origin = isValidAabb(rootBounds) ? aabbCenter(rootBounds) : [0, 0, 0] as [number, number, number];
  for (const r of scene.roots) {
    for (const child of r.children) {
      assignExplode(child, origin, mat4FromTrs(r.translation, r.rotation, r.scale ?? [1, 1, 1]));
    }
  }
}

export interface BuildFromUrdfOptions {
  documentId: string;
  licence: string;
  sourceDigest: string;
  displayUnit?: string;
  crosswalk?: IdCrosswalk;
  loadMesh: (filename: string) => MeshGeometry | null;
  /** Optional simplification budget per mesh (for high-poly STL witnesses). */
  maxTrianglesPerMesh?: number;
  /**
   * Convert every piece from Z-up, forward +X to Y-up, forward +Z (§22.4.1). Default: true.
   * Set to false only when the source is already Y-up and forward +Z: the writer declares those axes
   * in every file.
   */
  zUpToYUp?: boolean;
  /** Compute default hierarchical explode vectors (§5.3). Default: false. */
  computeExplode?: boolean;
  views?: NamedView[];
  registration?: RegistrationExtra;
}

/**
 * Convert a parsed UrdfModel into a scale-free st-gltf/1 SceneIR.
 *
 * Axes use the per-piece conversion: the root is identity, and each link has its pose, vertices,
 * normals, joint axis and inertial values converted, so its local axes are Y-up, forward +Z.
 * The earlier root-only rotation, which left all of these Z-up, is abandoned.
 *
 * Links stay nested as in the URDF, so node poses are relative to the parent link. A world pose
 * must not be written to a nested node as is.
 *
 * Visual origins and mesh scales are baked directly into vertex geometry so
 * identified instance nodes never carry non-unit scale (§5.1 rule 3).
 */
export function buildSceneFromUrdf(model: UrdfModel, options: BuildFromUrdfOptions): SceneIR {
  const scene: SceneIR = {
    documentId: options.documentId,
    displayUnit: options.displayUnit ?? "m",
    sourceDigest: options.sourceDigest,
    sourceFormat: "urdf",
    licence: options.licence,
    materials: [],
    meshes: [],
    roots: [],
    views: options.views ? [...options.views] : [],
    animations: [],
    diagnostics: [...model.diagnostics],
  };
  if (options.registration) scene.registration = options.registration;

  const convertAxes = options.zUpToYUp ?? true;
  const materialIndexByKey = new Map<string, number>();
  const getMaterialIndex = (name: string | undefined, rgba: readonly [number, number, number, number] | undefined): number => {
    const resolvedRgba =
      rgba ??
      (name ? model.materials.get(name)?.rgba : undefined) ??
      ([0.72, 0.74, 0.78, 1] as const);
    const key = `${name ?? ""}:${resolvedRgba.join(",")}`;
    const existing = materialIndexByKey.get(key);
    if (existing !== undefined) return existing;
    const mat: MaterialIR = {
      name: name ?? `mat-${scene.materials.length}`,
      baseColorFactor: [resolvedRgba[0], resolvedRgba[1], resolvedRgba[2], resolvedRgba[3]],
      metallicFactor: 0.15,
      roughnessFactor: 0.75,
    };
    const idx = scene.materials.length;
    scene.materials.push(mat);
    materialIndexByKey.set(key, idx);
    return idx;
  };

  const linksByName = new Map(model.links.map((l) => [l.name, l]));
  const childJointsByParent = new Map<string, UrdfJoint[]>();
  for (const j of model.joints) {
    let list = childJointsByParent.get(j.parent);
    if (!list) {
      list = [];
      childJointsByParent.set(j.parent, list);
    }
    list.push(j);
  }

  // Track visited links on active stack to prevent infinite recursion on malformed cyclic URDFs.
  const buildLinkNode = (
    linkName: string,
    parentPath: readonly string[],
    incomingJoint: UrdfJoint | undefined,
    active: Set<string>,
  ): SceneNodeIR => {
    const link = linksByName.get(linkName);
    if (!link) {
      throw new Error(`URDF references missing link "${linkName}"`);
    }
    const path = [...parentPath, linkName];
    const identity = resolveOccurrenceIdentity(
      options.documentId,
      path,
      linkName,
      linkName,
      options.crosswalk,
    );

    let translation: [number, number, number] = incomingJoint
      ? [incomingJoint.origin.xyz[0], incomingJoint.origin.xyz[1], incomingJoint.origin.xyz[2]]
      : [0, 0, 0];
    let rotation: [number, number, number, number] = incomingJoint
      ? quatFromUrdfRpy(incomingJoint.origin.rpy[0], incomingJoint.origin.rpy[1], incomingJoint.origin.rpy[2])
      : [0, 0, 0, 1];
    if (convertAxes) {
      translation = zUpToYUpPosition(translation);
      rotation = mujocoQuatToGltf([rotation[3], rotation[0], rotation[1], rotation[2]]);
    }

    const node: SceneNodeIR = {
      path,
      occ: identity.occ,
      item: identity.item,
      label: identity.label,
      name: linkName,
      translation,
      rotation,
      children: [],
    };
    if (identity.provisional) node.provisional = true;
    if (identity.anonymous) node.anonymous = true;

    const jointExtra = incomingJoint ? mapUrdfJoint(incomingJoint) : undefined;
    if (jointExtra) {
      if (convertAxes && (jointExtra.type === "hinge" || jointExtra.type === "slide")) {
        jointExtra.axis = zUpToYUpPosition(jointExtra.axis);
      }
      node.joint = jointExtra;
    }

    const inertialExtra = mapUrdfInertial(link);
    if (inertialExtra) {
      if (convertAxes) {
        inertialExtra.centreOfMass = zUpToYUpPosition(inertialExtra.centreOfMass);
        if (inertialExtra.inertia) inertialExtra.inertia = zUpToYUpInertia(inertialExtra.inertia);
      }
      node.inertial = inertialExtra;
    }

    // Collect visual parts for this link. If one visual -> attach directly;
    // if multiple visuals with different materials -> attach child occurrences so materials stay distinct;
    // if multiple visuals with same material -> merge into one mesh for fewer draw calls.
    const resolvedVisuals: { name: string; geometry: MeshGeometry; materialIndex: number }[] = [];
    for (let vIdx = 0; vIdx < link.visuals.length; vIdx += 1) {
      const vis = link.visuals[vIdx]!;
      let geom: MeshGeometry | null = null;
      let geomScale: readonly [number, number, number] = [1, 1, 1];
      if (vis.geometry.kind === "mesh") {
        geom = options.loadMesh(vis.geometry.filename);
        geomScale = vis.geometry.scale;
        if (!geom) {
          scene.diagnostics.push(`Skipped unreadable visual mesh "${vis.geometry.filename}" on link "${linkName}".`);
          continue;
        }
      } else if (vis.geometry.kind === "box") {
        geom = buildBoxGeometry(vis.geometry.size[0], vis.geometry.size[1], vis.geometry.size[2]);
      } else if (vis.geometry.kind === "cylinder") {
        geom = buildCylinderGeometry(vis.geometry.radius, vis.geometry.length);
      } else if (vis.geometry.kind === "sphere") {
        geom = buildSphereGeometry(vis.geometry.radius);
      }
      if (!geom) continue;

      if (options.maxTrianglesPerMesh && geom.indices.length / 3 > options.maxTrianglesPerMesh) {
        const s = simplifyGeometry(geom, { targetTriangles: options.maxTrianglesPerMesh });
        geom = s.geometry;
        scene.diagnostics.push(
          `Simplified link "${linkName}" visual ${vIdx}: ${s.inputTriangles} -> ${s.outputTriangles} tris (quality: unknown).`,
        );
      }

      const vq = quatFromUrdfRpy(vis.origin.rpy[0], vis.origin.rpy[1], vis.origin.rpy[2]);
      const baked = transformGeometry(geom, vis.origin.xyz, vq, geomScale);
      const matIdx = getMaterialIndex(vis.materialName, vis.materialRgba);
      resolvedVisuals.push({
        name: vis.name ?? `${linkName}_visual_${vIdx}`,
        geometry: convertAxes ? zUpToYUpGeometry(baked) : baked,
        materialIndex: matIdx,
      });
    }

    if (resolvedVisuals.length === 1) {
      const rv = resolvedVisuals[0]!;
      node.meshIndex = registerMesh(scene, `${linkName}_mesh`, rv.geometry, rv.materialIndex);
    } else if (resolvedVisuals.length > 1) {
      const uniqueMats = new Set(resolvedVisuals.map((rv) => rv.materialIndex));
      if (uniqueMats.size === 1) {
        const merged = mergeGeometries(resolvedVisuals.map((rv) => ({ geometry: rv.geometry })));
        node.meshIndex = registerMesh(scene, `${linkName}_mesh`, merged, resolvedVisuals[0]!.materialIndex);
      } else {
        for (let vIdx = 0; vIdx < resolvedVisuals.length; vIdx += 1) {
          const rv = resolvedVisuals[vIdx]!;
          const vPath = [...path, `visual-${vIdx}`];
          const vId = resolveOccurrenceIdentity(
            options.documentId,
            vPath,
            `${linkName}:${rv.name}`,
            rv.name,
            options.crosswalk,
          );
          const child: SceneNodeIR = {
            path: vPath,
            occ: vId.occ,
            item: vId.item,
            label: vId.label,
            name: rv.name,
            translation: [0, 0, 0],
            rotation: [0, 0, 0, 1],
            meshIndex: registerMesh(scene, `${linkName}_${rv.name}`, rv.geometry, rv.materialIndex),
            children: [],
          };
          if (vId.provisional) child.provisional = true;
          if (vId.anonymous) child.anonymous = true;
          node.children.push(child);
        }
      }
    }

    // Recurse into child joints/links
    const nextActive = new Set(active);
    nextActive.add(linkName);
    const outJoints = childJointsByParent.get(linkName) ?? [];
    for (const j of outJoints) {
      if (nextActive.has(j.child)) {
        scene.diagnostics.push(`Cycle detected at joint "${j.name}" -> "${j.child}"; skipped.`);
        continue;
      }
      node.children.push(buildLinkNode(j.child, path, j, nextActive));
    }

    return node;
  };

  scene.roots.push(buildLinkNode(model.rootLink, [], undefined, new Set()));

  if (options.computeExplode) {
    computeHierarchicalExplodeVectors(scene);
  }
  return scene;
}

export interface BuildFromGltfOptions {
  documentId: string;
  licence: string;
  sourceDigest: string;
  displayUnit?: string;
  crosswalk?: IdCrosswalk;
  computeExplode?: boolean;
  views?: NamedView[];
  registration?: RegistrationExtra;
}

/**
 * Normalize a read glTF asset into an st-gltf/1 SceneIR with path-derived ids & mesh reuse.
 * Axes are kept as they are. An st-gltf/1 source without the current axis declaration is refused,
 * because rewriting it would declare a conversion that was never applied.
 */
export function buildSceneFromGltf(asset: ReadGltfAsset, options: BuildFromGltfOptions): SceneIR {
  const { stConventions, forwardAxis, conversionForm } = asset.assetExtras;
  const declaresAxes = forwardAxis === ST_FORWARD_AXIS && conversionForm === ST_CONVERSION_FORM;
  if (stConventions === ST_CONVENTIONS && !declaresAxes) {
    throw new Error(
      `${ST_CONVENTIONS} source must declare forwardAxis "${ST_FORWARD_AXIS}" and conversionForm "${ST_CONVERSION_FORM}"; convert it again from its original file`,
    );
  }
  const scene: SceneIR = {
    documentId: options.documentId,
    displayUnit: options.displayUnit ?? "m",
    sourceDigest: options.sourceDigest,
    sourceFormat: "gltf",
    licence: options.licence,
    materials: asset.materials.map((m) => ({ ...m })),
    meshes: [],
    roots: [],
    views: options.views ? [...options.views] : [],
    animations: [],
    diagnostics: declaresAxes
      ? []
      : ["Source glTF declares no forwardAxis/conversionForm; glTF axes (+Y up, +Z forward) assumed, unverified."],
  };
  if (options.registration) scene.registration = options.registration;

  const meshBySrcIndex = new Map(asset.meshes.map((m) => [m.index, m]));

  const visit = (nodeIdx: number, parentPath: readonly string[]): SceneNodeIR | null => {
    const src = asset.nodes[nodeIdx];
    if (!src) return null;
    const seg = src.name?.trim() || `node-${nodeIdx}`;
    const path = [...parentPath, seg];
    const extras = src.extras ?? {};
    const existingOcc = typeof extras.occ === "string" && extras.occ.trim() ? extras.occ : undefined;
    const existingItem = typeof extras.item === "string" && extras.item.trim() ? extras.item : undefined;
    const existingLabel = typeof extras.label === "string" && extras.label.trim() ? extras.label : undefined;

    const identity =
      existingOcc && existingItem && existingLabel
        ? { occ: existingOcc, item: existingItem, label: existingLabel }
        : resolveOccurrenceIdentity(options.documentId, path, seg, existingLabel ?? seg, options.crosswalk);

    const hasScale =
      Math.abs(src.scale[0] - 1) > 1e-6 ||
      Math.abs(src.scale[1] - 1) > 1e-6 ||
      Math.abs(src.scale[2] - 1) > 1e-6;

    const node: SceneNodeIR = {
      path,
      occ: identity.occ,
      item: identity.item,
      label: identity.label,
      name: seg,
      translation: [...src.translation],
      rotation: [...src.rotation],
      children: [],
    };
    if ("provisional" in identity && identity.provisional) node.provisional = true;
    if ("anonymous" in identity && identity.anonymous) node.anonymous = true;

    if (src.mesh !== undefined) {
      const m = meshBySrcIndex.get(src.mesh);
      if (m) {
        const geom = hasScale
          ? transformGeometry(m.geometry, [0, 0, 0], [0, 0, 0, 1], src.scale)
          : m.geometry;
        node.meshIndex = registerMesh(scene, m.name ?? `mesh-${m.index}`, geom, m.materialIndex);
      }
    }

    for (const childIdx of src.children) {
      const c = visit(childIdx, path);
      if (c) node.children.push(c);
    }
    return node;
  };

  for (const rIdx of asset.sceneRoots) {
    const r = visit(rIdx, []);
    if (r) scene.roots.push(r);
  }
  if (options.computeExplode) {
    computeHierarchicalExplodeVectors(scene);
  }
  return scene;
}

export function buildSingleMeshScene(
  geometry: MeshGeometry,
  options: {
    documentId: string;
    label: string;
    sourceDigest: string;
    sourceFormat: string;
    licence: string;
    displayUnit?: string;
    color?: readonly [number, number, number, number];
    crosswalk?: IdCrosswalk;
  },
): SceneIR {
  const safeGeom =
    geometry.normals.length === geometry.positions.length
      ? geometry
      : buildCreaseSplitGeometry(geometry.positions, geometry.indices, 35);
  const scene: SceneIR = {
    documentId: options.documentId,
    displayUnit: options.displayUnit ?? "m",
    sourceDigest: options.sourceDigest,
    sourceFormat: options.sourceFormat,
    licence: options.licence,
    materials: [
      {
        name: "default",
        baseColorFactor: options.color ? [...options.color] : [0.72, 0.75, 0.8, 1],
        metallicFactor: 0.15,
        roughnessFactor: 0.75,
      },
    ],
    meshes: [],
    roots: [],
    views: [],
    animations: [],
    diagnostics: [],
  };
  const identity = resolveOccurrenceIdentity(
    options.documentId,
    [options.documentId],
    options.documentId,
    options.label,
    options.crosswalk,
  );
  const root: SceneNodeIR = {
    path: [options.documentId],
    occ: identity.occ,
    item: identity.item,
    label: identity.label,
    name: options.label,
    translation: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    meshIndex: registerMesh(scene, options.documentId, safeGeom, 0),
    children: [],
  };
  if (identity.provisional) root.provisional = true;
  scene.roots.push(root);
  return scene;
}

export { sha256Hex };
