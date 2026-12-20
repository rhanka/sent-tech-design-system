import { resolveOccurrenceIdentity, sha256Hex, type IdCrosswalk } from "./ids.js";
import type { SceneIR, SceneNodeIR } from "./ir.js";
import { registerMesh } from "./builder.js";
import { buildBoxGeometry, buildCylinderGeometry, buildFrameWindowGeometry } from "./primitives.js";
import { quatFromAxisAngle } from "./math.js";

/**
 * Small synthetic articulated fixture kit (neutral names, code-generated).
 *
 * Mating-face clearance rule (§22.3.5):
 * Every pair of mating faces between distinct instances is separated by at least
 * GAP = 0.001 m (1.0 mm), well above the 0.1 mm minimum to avoid depth ties across engines.
 */
const GAP = 0.001; // 1.0 mm clearance between distinct instances

export function createArticulatedStandFixture(crosswalk?: IdCrosswalk): SceneIR {
  const documentId = "fixture-articulated-stand";
  const scene: SceneIR = {
    documentId,
    displayUnit: "m",
    sourceDigest: sha256Hex("sentropic:fixture:articulated-stand:v1"),
    sourceFormat: "synthetic",
    licence: "MIT",
    materials: [
      { name: "base-slate", baseColorFactor: [0.30, 0.34, 0.40, 1], metallicFactor: 0.1, roughnessFactor: 0.8 },
      { name: "hub-teal", baseColorFactor: [0.16, 0.56, 0.62, 1], metallicFactor: 0.2, roughnessFactor: 0.6 },
      { name: "arm-amber", baseColorFactor: [0.82, 0.55, 0.16, 1], metallicFactor: 0.1, roughnessFactor: 0.7 },
      { name: "carriage-cobalt", baseColorFactor: [0.22, 0.40, 0.78, 1], metallicFactor: 0.2, roughnessFactor: 0.6 },
      { name: "fastener-steel", baseColorFactor: [0.68, 0.70, 0.74, 1], metallicFactor: 0.6, roughnessFactor: 0.4 },
      { name: "frame-indigo", baseColorFactor: [0.38, 0.34, 0.66, 1], metallicFactor: 0.1, roughnessFactor: 0.75 },
      { name: "module-coral", baseColorFactor: [0.78, 0.32, 0.28, 1], metallicFactor: 0.1, roughnessFactor: 0.75 },
    ],
    meshes: [],
    roots: [],
    views: [
      {
        name: "iso",
        camera: {
          position: [0.42, 0.36, 0.48],
          target: [0, 0.12, 0],
          up: [0, 1, 0],
          projection: { fovY: Math.PI / 5 },
          near: 0.05,
          far: 4.0,
        },
      },
      {
        name: "front",
        camera: {
          position: [0, 0.12, 0.55],
          target: [0, 0.12, 0],
          up: [0, 1, 0],
          projection: { orthoHeight: 0.34 },
          near: 0.05,
          far: 4.0,
        },
      },
    ],
    registration: {
      points: [
        { id: "ref-origin", label: "Base origin", position: [0, 0, 0] },
        { id: "ref-front-left", label: "Front-left corner", position: [-0.12, 0.04, 0.12] },
        { id: "ref-front-right", label: "Front-right corner", position: [0.12, 0.04, 0.12] },
      ],
    },
    animations: [],
    diagnostics: [],
  };

  const makeNode = (
    path: string[],
    defKey: string,
    label: string,
    translation: [number, number, number],
    rotation: [number, number, number, number],
    meshIndex?: number,
  ): SceneNodeIR => {
    const id = resolveOccurrenceIdentity(documentId, path, defKey, label, crosswalk);
    const node: SceneNodeIR = {
      path,
      occ: id.occ,
      item: id.item,
      label: id.label,
      name: defKey,
      translation,
      rotation,
      children: [],
    };
    if (id.provisional) node.provisional = true;
    if (id.anonymous) node.anonymous = true;
    if (meshIndex !== undefined) node.meshIndex = meshIndex;
    return node;
  };

  // Meshes (boltMesh reused across fastener-bolt-a and fastener-bolt-b)
  const baseMesh = registerMesh(scene, "base-plinth", buildBoxGeometry(0.24, 0.04, 0.24), 0);
  const hubMesh = registerMesh(scene, "turret-hub", buildCylinderGeometry(0.055, 0.05, 16), 1);
  const armMesh = registerMesh(scene, "arm-link", buildBoxGeometry(0.04, 0.16, 0.04), 2);
  const carriageMesh = registerMesh(scene, "slide-carriage", buildBoxGeometry(0.06, 0.036, 0.06), 3);
  const boltMesh = registerMesh(scene, "fastener-bolt", buildCylinderGeometry(0.01, 0.016, 12), 4);
  const frameMesh = registerMesh(scene, "frame-window", buildFrameWindowGeometry(0.11, 0.09, 0.055, 0.045, 0.016), 5);
  const moduleMesh = registerMesh(scene, "rear-module", buildBoxGeometry(0.05, 0.05, 0.04), 6);

  // Rotate Z-aligned cylinders upright along +Y
  const cylToY = quatFromAxisAngle([1, 0, 0], -Math.PI / 2);

  // Base plinth rests on Y=0..0.04
  const base = makeNode(["stand", "base-plinth"], "base-plinth", "Base plinth", [0, 0.02, 0], [0, 0, 0, 1], baseMesh);
  base.inertial = {
    mass: 1.8,
    centreOfMass: [0, 0, 0],
    inertia: [0.00888, 0.01728, 0.00888, 0, 0, 0],
  };

  // Turret hub sits 1 mm above base top (base top local Y=+0.02, hub half-height=0.025)
  const turret = makeNode(
    ["stand", "turret-hub"],
    "turret-hub",
    "Turret hub",
    [0, 0.02 + GAP + 0.025, 0],
    cylToY,
    hubMesh,
  );
  turret.joint = {
    id: "j-turret-yaw",
    type: "hinge",
    axis: [0, 0, 1], // local Z becomes world +Y after cylToY rotation
    anchor: [0, 0, 0],
    range: [-Math.PI, Math.PI],
    unit: "rad",
    rest: 0,
  };
  turret.explode = [0, 0, 0.08];
  turret.inertial = {
    mass: 0.45,
    centreOfMass: [0, 0, 0],
    inertia: [0.00043, 0.00043, 0.00068, 0, 0, 0],
  };

  // Arm link attached to turret; undo cylToY so arm local +Y matches world +Y.
  const arm = makeNode(
    ["stand", "turret-hub", "arm-link"],
    "arm-link",
    "Arm link",
    [0, 0, 0.025 + GAP + 0.08],
    quatFromAxisAngle([1, 0, 0], Math.PI / 2),
    armMesh,
  );
  arm.joint = {
    id: "j-arm-pitch",
    type: "hinge",
    axis: [0, 0, 1],
    anchor: [0, -0.08, 0],
    range: [-1.2, 1.2],
    unit: "rad",
    rest: 0,
  };
  arm.explode = [0, 0.09, 0];
  arm.inertial = {
    mass: 0.32,
    centreOfMass: [0, 0, 0],
    inertia: [0.00072, 0.00009, 0.00072, 0, 0, 0],
  };

  // Slide carriage rides above arm with 1 mm clearance
  const carriage = makeNode(
    ["stand", "turret-hub", "arm-link", "slide-carriage"],
    "slide-carriage",
    "Slide carriage",
    [0, 0.08 + GAP + 0.018, 0],
    [0, 0, 0, 1],
    carriageMesh,
  );
  carriage.joint = {
    id: "j-carriage-slide",
    type: "slide",
    axis: [1, 0, 0],
    anchor: [0, 0, 0],
    range: [-0.04, 0.04],
    unit: "m",
    rest: 0,
  };
  carriage.explode = [0, 0.07, 0];
  carriage.inertial = { mass: 0.14, centreOfMass: [0, 0, 0] };

  arm.children.push(carriage);
  turret.children.push(arm);
  base.children.push(turret);

  // Two reused fastener bolts on top of base plinth (1 mm clearance)
  const boltA = makeNode(
    ["stand", "fastener-bolt-a"],
    "fastener-bolt",
    "Fastener bolt A",
    [-0.09, 0.02 + GAP + 0.008, 0.09],
    cylToY,
    boltMesh,
  );
  boltA.explode = [0, 0, 0.05];
  const boltB = makeNode(
    ["stand", "fastener-bolt-b"],
    "fastener-bolt",
    "Fastener bolt B",
    [0.09, 0.02 + GAP + 0.008, 0.09],
    cylToY,
    boltMesh,
  );
  boltB.explode = [0, 0, 0.05];
  base.children.push(boltA, boltB);

  // Window frame mounted forward-left, showing even-odd hit-region hole around rear-module
  const frame = makeNode(
    ["stand", "frame-window"],
    "frame-window",
    "Aperture frame",
    [0, 0.02 + GAP + 0.045, 0.095],
    [0, 0, 0, 1],
    frameMesh,
  );
  frame.explode = [0, 0, 0.07];
  base.children.push(frame);

  // Rear module visible through the frame aperture
  const rear = makeNode(
    ["stand", "rear-module"],
    "rear-module",
    "Rear module",
    [0, 0.02 + GAP + 0.045, -0.085],
    [0, 0, 0, 1],
    moduleMesh,
  );
  rear.explode = [0, 0, -0.08];
  base.children.push(rear);

  scene.roots.push(base);
  return scene;
}
