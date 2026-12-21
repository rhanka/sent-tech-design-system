import { resolve, sep } from "node:path";

/**
 * Zero-dependency safe XML tag reader and rigid-body URDF reader (§5.2).
 *
 * Security: no external entities (XXE), no DTD expansion, no eval.
 * Scope: <robot>, <material>, <link> (<inertial>, <visual>/<geometry> mesh|box|cylinder|sphere),
 * <joint> (parent, child, origin, axis, limit). Collada (.dae) mesh references are flagged
 * with a diagnostic noting they must be converted upstream.
 */

export interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

function decodeXmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, ent: string) => {
    switch (ent) {
      case "amp": return "&";
      case "lt": return "<";
      case "gt": return ">";
      case "quot": return '"';
      case "apos": return "'";
      default: {
        if (ent.startsWith("#x")) return String.fromCodePoint(parseInt(ent.slice(2), 16));
        if (ent.startsWith("#")) return String.fromCodePoint(parseInt(ent.slice(1), 10));
        return `&${ent};`;
      }
    }
  });
}

function isNameChar(ch: string): boolean {
  return /[A-Za-z0-9_.:-]/.test(ch);
}

export function parseXml(source: string): XmlNode {
  const len = source.length;
  let i = 0;

  const skipWs = () => {
    while (i < len && /\s/.test(source[i]!)) i += 1;
  };

  const fail = (msg: string): never => {
    const before = source.slice(0, i);
    const line = before.split("\n").length;
    const col = i - before.lastIndexOf("\n");
    throw new Error(`XML parse error at ${line}:${col}: ${msg}`);
  };

  const readName = (): string => {
    const start = i;
    while (i < len && isNameChar(source[i]!)) i += 1;
    if (i === start) fail("expected XML name");
    return source.slice(start, i);
  };

  const readAttrValue = (): string => {
    skipWs();
    const quote = source[i];
    if (quote !== '"' && quote !== "'") fail("expected quoted attribute value");
    i += 1;
    const start = i;
    while (i < len && source[i] !== quote) i += 1;
    if (i >= len) fail("unterminated attribute value");
    const raw = source.slice(start, i);
    i += 1;
    return decodeXmlEntities(raw);
  };

  const stack: XmlNode[] = [];
  let root: XmlNode | null = null;

  while (i < len) {
    const lt = source.indexOf("<", i);
    if (lt === -1) {
      const tail = source.slice(i);
      if (stack.length > 0) stack[stack.length - 1]!.text += decodeXmlEntities(tail);
      break;
    }
    if (lt > i && stack.length > 0) {
      stack[stack.length - 1]!.text += decodeXmlEntities(source.slice(i, lt));
    }
    i = lt;

    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      if (end === -1) fail("unterminated comment");
      i = end + 3;
      continue;
    }
    if (source.startsWith("<?", i)) {
      const end = source.indexOf("?>", i + 2);
      if (end === -1) fail("unterminated processing instruction");
      i = end + 2;
      continue;
    }
    if (source.startsWith("<![CDATA[", i)) {
      const end = source.indexOf("]]>", i + 9);
      if (end === -1) fail("unterminated CDATA");
      if (stack.length > 0) stack[stack.length - 1]!.text += source.slice(i + 9, end);
      i = end + 3;
      continue;
    }
    if (source.startsWith("<!", i)) {
      // Refuse DOCTYPE / entity declarations for safety (skip simple comments already handled above).
      fail("DTD / entity declarations are not permitted in URDF input");
    }
    if (source.startsWith("</", i)) {
      i += 2;
      const closeTag = readName();
      skipWs();
      if (source[i] !== ">") fail(`expected '>' closing </${closeTag}>`);
      i += 1;
      const popped = stack.pop();
      if (!popped || popped.tag !== closeTag) {
        fail(`mismatched closing tag </${closeTag}> (expected </${popped?.tag ?? ""}>)`);
      }
      continue;
    }

    // Opening or self-closing tag
    i += 1;
    const tag = readName();
    const attrs: Record<string, string> = {};
    while (i < len) {
      skipWs();
      if (source.startsWith("/>", i) || source[i] === ">") break;
      const attrName = readName();
      skipWs();
      if (source[i] !== "=") fail(`expected '=' after attribute ${attrName}`);
      i += 1;
      attrs[attrName] = readAttrValue();
    }
    const selfClosing = source.startsWith("/>", i);
    if (selfClosing) {
      i += 2;
    } else if (source[i] === ">") {
      i += 1;
    } else {
      fail(`unterminated tag <${tag}>`);
    }

    const node: XmlNode = { tag, attrs, children: [], text: "" };
    if (stack.length > 0) {
      stack[stack.length - 1]!.children.push(node);
    } else {
      if (root !== null) fail("multiple root XML elements");
      root = node;
    }
    if (!selfClosing) stack.push(node);
  }

  if (stack.length > 0) fail(`unclosed tag <${stack[stack.length - 1]!.tag}>`);
  if (!root) return fail("empty XML document");
  return root;
}

export interface UrdfOrigin {
  xyz: [number, number, number];
  rpy: [number, number, number];
}

export interface UrdfMaterial {
  name: string;
  rgba?: [number, number, number, number];
}

export type UrdfGeometry =
  | { kind: "mesh"; filename: string; scale: [number, number, number] }
  | { kind: "box"; size: [number, number, number] }
  | { kind: "cylinder"; radius: number; length: number }
  | { kind: "sphere"; radius: number };

export interface UrdfVisual {
  name?: string;
  origin: UrdfOrigin;
  geometry: UrdfGeometry;
  materialName?: string;
  materialRgba?: [number, number, number, number];
}

export interface UrdfInertial {
  origin: UrdfOrigin;
  mass: number;
  /** [ixx, iyy, izz, ixy, ixz, iyz] */
  inertia?: [number, number, number, number, number, number];
}

export interface UrdfLink {
  name: string;
  inertial?: UrdfInertial;
  visuals: UrdfVisual[];
}

export type UrdfJointType =
  | "revolute"
  | "continuous"
  | "prismatic"
  | "fixed"
  | "floating"
  | "planar";

export interface UrdfJointLimit {
  lower: number;
  upper: number;
  effort?: number;
  velocity?: number;
}

export interface UrdfJoint {
  name: string;
  type: UrdfJointType;
  parent: string;
  child: string;
  origin: UrdfOrigin;
  axis: [number, number, number];
  limit?: UrdfJointLimit;
}

export interface UrdfModel {
  name: string;
  materials: Map<string, UrdfMaterial>;
  links: UrdfLink[];
  joints: UrdfJoint[];
  rootLink: string;
  diagnostics: string[];
}

function parseNums(raw: string | undefined, count: number, fallback: number[]): number[] {
  if (!raw) return fallback.slice();
  const parts = raw.trim().split(/\s+/).map(Number);
  if (parts.length < count || parts.some((n) => !Number.isFinite(n))) {
    return fallback.slice();
  }
  return parts.slice(0, count);
}

function parseOrigin(node: XmlNode | undefined): UrdfOrigin {
  const xyz = parseNums(node?.attrs.xyz, 3, [0, 0, 0]);
  const rpy = parseNums(node?.attrs.rpy, 3, [0, 0, 0]);
  return {
    xyz: [xyz[0]!, xyz[1]!, xyz[2]!],
    rpy: [rpy[0]!, rpy[1]!, rpy[2]!],
  };
}

function findChild(node: XmlNode, tag: string): XmlNode | undefined {
  return node.children.find((c) => c.tag === tag);
}

function parseMaterialRgba(node: XmlNode): [number, number, number, number] | undefined {
  const color = findChild(node, "color");
  if (!color?.attrs.rgba) return undefined;
  const nums = parseNums(color.attrs.rgba, 4, [0.7, 0.7, 0.7, 1]);
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

export function parseUrdf(source: string): UrdfModel {
  const root = parseXml(source);
  if (root.tag !== "robot") {
    throw new Error(`Expected <robot> root element in URDF, got <${root.tag}>`);
  }
  const diagnostics: string[] = [];
  const materials = new Map<string, UrdfMaterial>();
  const links: UrdfLink[] = [];
  const joints: UrdfJoint[] = [];

  for (const child of root.children) {
    if (child.tag === "material" && child.attrs.name) {
      const rgba = parseMaterialRgba(child);
      const mat: UrdfMaterial = { name: child.attrs.name };
      if (rgba) mat.rgba = rgba;
      materials.set(mat.name, mat);
    } else if (child.tag === "link" && child.attrs.name) {
      const link: UrdfLink = { name: child.attrs.name, visuals: [] };

      const inrNode = findChild(child, "inertial");
      if (inrNode) {
        const massNode = findChild(inrNode, "mass");
        const massVal = Number(massNode?.attrs.value ?? "0");
        const inertiaNode = findChild(inrNode, "inertia");
        const inertial: UrdfInertial = {
          origin: parseOrigin(findChild(inrNode, "origin")),
          mass: Number.isFinite(massVal) && massVal >= 0 ? massVal : 0,
        };
        if (inertiaNode) {
          const ixx = Number(inertiaNode.attrs.ixx ?? "0");
          const ixy = Number(inertiaNode.attrs.ixy ?? "0");
          const ixz = Number(inertiaNode.attrs.ixz ?? "0");
          const iyy = Number(inertiaNode.attrs.iyy ?? "0");
          const iyz = Number(inertiaNode.attrs.iyz ?? "0");
          const izz = Number(inertiaNode.attrs.izz ?? "0");
          if ([ixx, ixy, ixz, iyy, iyz, izz].every(Number.isFinite)) {
            inertial.inertia = [ixx, iyy, izz, ixy, ixz, iyz];
          }
        }
        link.inertial = inertial;
      }

      for (const visNode of child.children.filter((c) => c.tag === "visual")) {
        const geomNode = findChild(visNode, "geometry");
        if (!geomNode) continue;
        let geometry: UrdfGeometry | null = null;
        const meshNode = findChild(geomNode, "mesh");
        const boxNode = findChild(geomNode, "box");
        const cylNode = findChild(geomNode, "cylinder");
        const sphNode = findChild(geomNode, "sphere");

        if (meshNode?.attrs.filename) {
          const scaleNums = parseNums(meshNode.attrs.scale, 3, [1, 1, 1]);
          const filename = meshNode.attrs.filename;
          if (/\.dae(\?|$)/i.test(filename)) {
            diagnostics.push(
              `Link "${link.name}" references Collada mesh "${filename}"; convert Collada upstream before conversion (§5.2).`,
            );
          }
          geometry = {
            kind: "mesh",
            filename,
            scale: [scaleNums[0]!, scaleNums[1]!, scaleNums[2]!],
          };
        } else if (boxNode?.attrs.size) {
          const sz = parseNums(boxNode.attrs.size, 3, [1, 1, 1]);
          geometry = { kind: "box", size: [sz[0]!, sz[1]!, sz[2]!] };
        } else if (cylNode) {
          geometry = {
            kind: "cylinder",
            radius: Number(cylNode.attrs.radius ?? "0.05"),
            length: Number(cylNode.attrs.length ?? "0.1"),
          };
        } else if (sphNode) {
          geometry = {
            kind: "sphere",
            radius: Number(sphNode.attrs.radius ?? "0.05"),
          };
        }

        if (!geometry) continue;
        const visual: UrdfVisual = {
          origin: parseOrigin(findChild(visNode, "origin")),
          geometry,
        };
        if (visNode.attrs.name) visual.name = visNode.attrs.name;
        const matNode = findChild(visNode, "material");
        if (matNode) {
          if (matNode.attrs.name) visual.materialName = matNode.attrs.name;
          const inlineRgba = parseMaterialRgba(matNode);
          if (inlineRgba) {
            visual.materialRgba = inlineRgba;
            if (matNode.attrs.name && !materials.has(matNode.attrs.name)) {
              materials.set(matNode.attrs.name, { name: matNode.attrs.name, rgba: inlineRgba });
            }
          }
        }
        link.visuals.push(visual);
      }

      links.push(link);
    } else if (child.tag === "joint" && child.attrs.name) {
      const parentNode = findChild(child, "parent");
      const childNode = findChild(child, "child");
      if (!parentNode?.attrs.link || !childNode?.attrs.link) {
        diagnostics.push(`Joint "${child.attrs.name}" missing parent or child link; skipped.`);
        continue;
      }
      const rawType = child.attrs.type ?? "fixed";
      const validTypes: UrdfJointType[] = ["revolute", "continuous", "prismatic", "fixed", "floating", "planar"];
      const type = validTypes.includes(rawType as UrdfJointType) ? (rawType as UrdfJointType) : "fixed";
      const axisNums = parseNums(findChild(child, "axis")?.attrs.xyz, 3, [1, 0, 0]);
      const joint: UrdfJoint = {
        name: child.attrs.name,
        type,
        parent: parentNode.attrs.link,
        child: childNode.attrs.link,
        origin: parseOrigin(findChild(child, "origin")),
        axis: [axisNums[0]!, axisNums[1]!, axisNums[2]!],
      };
      const limitNode = findChild(child, "limit");
      if (limitNode) {
        const lower = Number(limitNode.attrs.lower ?? "0");
        const upper = Number(limitNode.attrs.upper ?? "0");
        const effort = limitNode.attrs.effort !== undefined ? Number(limitNode.attrs.effort) : undefined;
        const velocity = limitNode.attrs.velocity !== undefined ? Number(limitNode.attrs.velocity) : undefined;
        if (Number.isFinite(lower) && Number.isFinite(upper)) {
          const lim: UrdfJointLimit = { lower, upper };
          if (effort !== undefined && Number.isFinite(effort)) lim.effort = effort;
          if (velocity !== undefined && Number.isFinite(velocity)) lim.velocity = velocity;
          joint.limit = lim;
        }
      }
      joints.push(joint);
    }
  }

  const childLinks = new Set(joints.map((j) => j.child));
  const rootCandidate = links.find((l) => !childLinks.has(l.name)) ?? links[0];
  if (!rootCandidate) {
    throw new Error("URDF contains no <link> elements");
  }

  return {
    name: root.attrs.name ?? "robot",
    materials,
    links,
    joints,
    rootLink: rootCandidate.name,
    diagnostics,
  };
}

/**
 * Safely resolve a URDF mesh filename (relative, file://, or package://) against a root directory.
 * Refuses path traversal outside allowedRoot.
 */
export function resolveUrdfMeshPath(
  filename: string,
  baseDir: string,
  options: { allowedRoot?: string; packageMap?: Readonly<Record<string, string>> } = {},
): string {
  const allowedRoot = resolve(options.allowedRoot ?? baseDir);
  let target: string;

  if (filename.startsWith("package://")) {
    const rest = filename.slice("package://".length);
    const slash = rest.indexOf("/");
    if (slash === -1) throw new Error(`Invalid package:// URI: ${filename}`);
    const pkg = rest.slice(0, slash);
    const rel = rest.slice(slash + 1);
    const pkgBase = options.packageMap?.[pkg] ?? baseDir;
    target = resolve(pkgBase, rel);
  } else if (filename.startsWith("file://")) {
    target = resolve(filename.slice("file://".length));
  } else {
    target = resolve(baseDir, filename);
  }

  if (target !== allowedRoot && !target.startsWith(allowedRoot + sep)) {
    throw new Error(`URDF mesh path escapes allowed root (${allowedRoot}): ${filename}`);
  }
  return target;
}
