/**
 * Read back an Office-safe SVG and diff it against the document it was
 * exported from (`OFFICE-VECTOR-1`, lot 1).
 *
 * Two files can come back: our own `toOfficeSvg` output, untouched, or the
 * same picture re-exported by LibreOffice/Office after a user edited it
 * (renamed an object, moved or resized a shape, deleted one, drew a new one).
 * The reader is a small tolerant XML scanner — no DOM, no dependency — and it
 * matches elements by engram id first, then by the `<title>`/`<desc>` object
 * name both products keep, then by a unique description. When the manifest
 * itself is gone, new shapes are reported as `unverified` instead of `added`:
 * their ids survived, but nothing proves they belong to this document.
 */

import { assertOfficeSvgImportable, isEngramMetadata, parseEngramManifest, SVG_NS, type PresentationNode } from "./svg-import-security.js";
import { officeGroupId } from "./toOfficeSvg.js";
import type { OfficeBaseline, OfficeElementKind, OfficeRect } from "./toOfficeSvg.js";

/** One difference between the exported document and the file read back. */
export type OfficeChangeKind = "renamed" | "moved" | "deleted" | "added" | "unverified";

/** One element recovered from the SVG read back. */
export interface OfficeFoundElement {
  /** Engram id: the `<title>` (object name), else a `data-engram-id` attribute. */
  readonly id: string | undefined;
  /** `id` of the `<g>`, which survives a rename of the object name. */
  readonly groupId: string | undefined;
  readonly kind: OfficeElementKind | undefined;
  readonly title: string | undefined;
  readonly desc: string | undefined;
  readonly bbox: OfficeRect | undefined;
}

/** One change of the diff. */
export interface OfficeChange {
  readonly kind: OfficeChangeKind;
  readonly id: string;
  /** New object name, for a rename. */
  readonly to?: string;
  /** Element kind, when the manifest or the file still names it. */
  readonly elementKind?: OfficeElementKind;
  /** Box before and after, for a move or a resize. */
  readonly from?: OfficeRect;
  readonly toBbox?: OfficeRect;
}

/** Result of {@link fromOfficeSvg}. */
export interface OfficeDiff {
  readonly changes: readonly OfficeChange[];
  /** True when a manifest was read back and the ids could be matched against it. */
  readonly verified: boolean;
  /** Revision read back from the manifest, when there was one. */
  readonly revision: string | number | undefined;
}

/** The manifest part of a file read back. */
export interface OfficeReadManifest {
  readonly digest: string | undefined;
  readonly revision: string | number | undefined;
  readonly elements: readonly { readonly id: string; readonly kind: OfficeElementKind; readonly bbox: OfficeRect }[];
}

/** Minimal XML element projected from the validated presentation tree. */
interface XmlNode {
  tag: string;
  attrs: Readonly<Record<string, string>>;
  children: XmlNode[];
  /** Concatenated text of the direct text children. */
  text: string;
}

function findChild(node: XmlNode, tag: string): XmlNode | undefined {
  return node.children.find((child) => child.tag === tag);
}

function descendants(node: XmlNode, tag: string, out: XmlNode[] = []): XmlNode[] {
  for (const child of node.children) {
    if (child.tag === tag) out.push(child);
    descendants(child, tag, out);
  }
  return out;
}

/** Numeric attribute of a node, or `undefined`. */
function numberAttr(node: XmlNode, name: string): number | undefined {
  const raw = node.attrs[name];
  if (raw === undefined) return undefined;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : undefined;
}

/** Bounding box of a list of `[x, y]` pairs, or `undefined`. */
function pointsBox(points: readonly (readonly [number, number])[]): OfficeRect | undefined {
  if (points.length === 0) return undefined;
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Geometry of one shape, in its group's coordinate space. */
function shapePoints(shape: XmlNode): readonly (readonly [number, number])[] {
  const x = numberAttr(shape, "x");
  const y = numberAttr(shape, "y");
  if (shape.tag === "rect" || shape.tag === "image") {
    // `x` and `y` are optional in SVG and default to 0.
    const width = numberAttr(shape, "width");
    const height = numberAttr(shape, "height");
    if (width === undefined || height === undefined) return [];
    return [[x ?? 0, y ?? 0], [(x ?? 0) + width, (y ?? 0) + height]];
  }
  if (shape.tag === "line") {
    const x1 = numberAttr(shape, "x1");
    const y1 = numberAttr(shape, "y1");
    const x2 = numberAttr(shape, "x2");
    const y2 = numberAttr(shape, "y2");
    if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return [];
    return [[x1, y1], [x2, y2]];
  }
  if (shape.tag === "polyline" || shape.tag === "polygon") {
    const numbers = (shape.attrs["points"] ?? "").match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    const points: (readonly [number, number])[] = [];
    for (let index = 0; index + 1 < numbers.length; index += 2) points.push([numbers[index]!, numbers[index + 1]!]);
    return points;
  }
  if (shape.tag === "path") {
    // A path has no attribute geometry: walk its numbers as absolute pairs.
    const numbers = (shape.attrs["d"] ?? "").match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    const points: (readonly [number, number])[] = [];
    for (let index = 0; index + 1 < numbers.length; index += 2) points.push([numbers[index]!, numbers[index + 1]!]);
    return points;
  }
  return [];
}

function isAsciiDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

function isCssSpace(ch: string | undefined): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
}

function parseNumberAt(source: string, start: number): { readonly value: number; readonly nextPos: number } | undefined {
  let i = start;
  if (source[i] === "-") i += 1;
  let digits = 0;
  while (i < source.length && isAsciiDigit(source.charCodeAt(i))) {
    digits += 1;
    i += 1;
  }
  if (source[i] === ".") {
    i += 1;
    while (i < source.length && isAsciiDigit(source.charCodeAt(i))) {
      digits += 1;
      i += 1;
    }
  }
  if (digits === 0) return undefined;
  const value = Number(source.slice(start, i));
  return Number.isFinite(value) ? { value, nextPos: i } : undefined;
}

/** `translate(x y)` of a `transform` attribute, as a shift (linear `O(N)` parser). */
function translation(transform: string | undefined): readonly [number, number] {
  if (transform === undefined) return [0, 0];
  let searchFrom = 0;
  while (searchFrom < transform.length) {
    const idx = transform.indexOf("translate(", searchFrom);
    if (idx === -1) return [0, 0];
    let i = idx + "translate(".length;
    while (i < transform.length && isCssSpace(transform[i])) i += 1;
    const xNum = parseNumberAt(transform, i);
    if (xNum === undefined) {
      searchFrom = Math.max(idx + "translate(".length, i);
      continue;
    }
    i = xNum.nextPos;
    const sepStart = i;
    while (i < transform.length && isCssSpace(transform[i])) i += 1;
    if (transform[i] === ")") return [xNum.value, 0];
    if (transform[i] === ",") {
      i += 1;
      while (i < transform.length && isCssSpace(transform[i])) i += 1;
    }
    if (i === sepStart) {
      searchFrom = i;
      continue;
    }
    const yNum = parseNumberAt(transform, i);
    if (yNum === undefined) {
      searchFrom = i;
      continue;
    }
    i = yNum.nextPos;
    while (i < transform.length && isCssSpace(transform[i])) i += 1;
    if (transform[i] === ")") return [xNum.value, yNum.value];
    searchFrom = i;
  }
  return [0, 0];
}

/**
 * First shape that outlines a group, with the shifts of the nested groups around
 * it. A product that moves a shape wraps its geometry in a `<g translate(…)>`,
 * so the outline can sit one level down; later shapes are decoration (accent
 * bar, title, arrowhead) and are deliberately ignored.
 */
function outlineOf(group: XmlNode, shiftX = 0, shiftY = 0): readonly (readonly [number, number])[] {
  const [ownX, ownY] = translation(group.attrs["transform"]);
  const x = shiftX + ownX;
  const y = shiftY + ownY;
  for (const child of group.children) {
    if (child.tag === "g") {
      const nested = outlineOf(child, x, y);
      if (nested.length > 0) return nested;
      continue;
    }
    const points = shapePoints(child);
    if (points.length > 0) return points.map((point) => [point[0] + x, point[1] + y] as const);
  }
  return [];
}

/**
 * Box of one element group, in its own coordinate space plus the shifts of the
 * groups wrapping it.
 */
function bboxOf(group: XmlNode): OfficeRect | undefined {
  const box = pointsBox(outlineOf(group));
  return box === undefined
    ? undefined
    : {
        x: hundredths(box.x),
        y: hundredths(box.y),
        width: hundredths(box.width),
        height: hundredths(box.height),
      };
}

/** Half the border stroke of a frame, the inset between its rect and its paint. */
const FRAME_INSET = 1;

/**
 * Convert a box measured on our own paint back to scene coordinates.
 *
 * `toOfficeSvg` draws the border rect of a frame inset by `FRAME_INSET` on every
 * side, so the measured box is smaller than the rect the document reports. A
 * shape nobody painted for us — one the user drew in Office — keeps the
 * geometry it was given.
 */
function uninset(box: OfficeRect, kind: OfficeElementKind | undefined): OfficeRect {
  if (kind !== "zone" && kind !== "card" && kind !== "folded-card") return box;
  return {
    x: hundredths(box.x - FRAME_INSET),
    y: hundredths(box.y - FRAME_INSET),
    width: hundredths(box.width + FRAME_INSET * 2),
    height: hundredths(box.height + FRAME_INSET * 2),
  };
}

/** Round to two decimals, the precision `toOfficeSvg` writes and reports. */
function hundredths(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Engram id of a group, from the name its title carries (`engram-…` or the raw id). */
function engramIdOf(title: string | undefined, dataId: string | undefined): string | undefined {
  if (title === undefined || title === "") return dataId;
  return title.startsWith("engram-") ? title : title;
}

/** Project a validated {@link PresentationNode} to an SVG-local {@link XmlNode} tree. */
function xmlRoot(source: string): XmlNode {
  const map = (n: PresentationNode): XmlNode => ({
    tag: n.namespaceURI === SVG_NS ? n.localName : n.qname,
    attrs: n.attrs,
    children: n.children.map(map),
    text: n.text,
  });
  return map(assertOfficeSvgImportable(source));
}

/**
 * Every element group recoverable from the file, in document order. A group
 * is an element when it carries an engram title, an engram kind or a
 * `data-engram-id`; an `edge` group with no shape left was deleted.
 */
export function readOfficeElements(source: string): readonly OfficeFoundElement[] {
  return elementsFromTree(xmlRoot(source));
}

function elementsFromTree(document: XmlNode): readonly OfficeFoundElement[] {
  const found: OfficeFoundElement[] = [];
  for (const group of descendants(document, "g")) {
    const title = findChild(group, "title")?.text.trim();
    const desc = findChild(group, "desc")?.text.trim();
    const dataId = group.attrs["data-engram-id"];
    const kind = group.attrs["data-engram-kind"];
    if (title === undefined && desc === undefined && dataId === undefined && kind === undefined) continue;
    const measured = bboxOf(group);
    const elementKind = kind as OfficeElementKind | undefined;
    const bbox = measured;
    if (bbox === undefined && kind === "edge") continue;
    found.push({
      id: engramIdOf(title, dataId),
      groupId: group.attrs["id"],
      kind: elementKind,
      title,
      desc,
      bbox,
    });
  }
  return found;
}

/** Read the `<metadata id="sentropic-engram">` manifest of a file, if any. */
export function readOfficeManifest(source: string): OfficeReadManifest | undefined {
  return manifestFromTree(xmlRoot(source));
}

function manifestFromTree(document: XmlNode): OfficeReadManifest | undefined {
  const metadata = descendants(document, "metadata").find((node) => isEngramMetadata(node.attrs, node.text));
  if (metadata === undefined) return undefined;
  const parsed = parseEngramManifest(metadata.text);
  return {
    digest: parsed.documentDigest,
    revision: parsed.revision,
    elements: parsed.elements.map((element) => ({
      id: element.id,
      kind: element.kind as OfficeElementKind,
      bbox: element.bbox,
    })),
  };
}

function differs(before: OfficeRect, after: OfficeRect): boolean {
  // A product re-lays-out on import and rounds to a fraction of a point: a
  // one-unit tolerance keeps that noise out of the change list, while a real
  // move or resize (40 px, 70 px wide in the tests) still reports.
  const off = (left: number, right: number): boolean => Math.abs(left - right) > 1;
  return (
    off(before.x, after.x) || off(before.y, after.y) || off(before.width, after.width) || off(before.height, after.height)
  );
}

/** Names an Office product puts on groups, frames and pages: never a diagram element. */
const PRODUCT_NAMES = new Set([
  "",
  "-",
  "none",
  "Group",
  "group",
  "svg",
  "page1",
  "Layer",
  "Layer 1",
  "Draw Layer",
  "Background",
  "Main",
  "root",
]);

/**
 * Diff an SVG read back against the baseline of its export.
 *
 * `baseline` is the one `toOfficeSvg` returns. Matching runs in three passes:
 * the engram id carried by the object name, then the group id
 * (`engram-…`) when a product moved the id there, then a unique description —
 * the only handle left when a product renames every group by index. A group
 * of the file that no pass claims is `added` (or `unverified` without a
 * manifest); an expected element that no group claims is `deleted`.
 */
export function fromOfficeSvg(source: string, baseline: OfficeBaseline): OfficeDiff {
  const tree = xmlRoot(source);
  const manifest = manifestFromTree(tree);
  const found = elementsFromTree(tree);
  const verified = manifest !== undefined;
  const claimed = new Set<number>();
  const matches = new Map<string, OfficeFoundElement>();
  const take = (element: (typeof baseline.elements)[number], index: number): void => {
    claimed.add(index);
    const seen = found[index]!;
    // A product that drops `data-engram-kind` still tells us the kind through
    // the manifest: the baseline is the authority on what the element is.
    const kind = seen.kind ?? element.kind;
    matches.set(element.id, seen.bbox === undefined ? seen : { ...seen, bbox: uninset(seen.bbox, kind) });
  };

  // Pass 1 — the object name is the engram id (LibreOffice keeps it).
  for (const element of baseline.elements) {
    const index = found.findIndex((candidate, position) => !claimed.has(position) && candidate.id === element.id);
    if (index !== -1) take(element, index);
  }
  // Pass 2 — the id sits on the group instead (`id="engram-…"`).
  for (const element of baseline.elements) {
    if (matches.has(element.id)) continue;
    const groupId = officeGroupId(element.id);
    const index = found.findIndex((candidate, position) => {
      if (claimed.has(position)) return false;
      return (
        candidate.id === groupId ||
        candidate.groupId === groupId ||
        (candidate.title !== undefined && candidate.title === groupId)
      );
    });
    if (index !== -1) take(element, index);
  }
  // Pass 3 — a unique description still names the element.
  for (const element of baseline.elements) {
    if (matches.has(element.id)) continue;
    const candidates = found
      .map((candidate, position) => ({ candidate, position }))
      .filter(({ candidate, position }) => !claimed.has(position) && candidate.desc === element.id);
    if (candidates.length === 1) take(element, candidates[0]!.position);
  }

  const changes: OfficeChange[] = [];
  for (const element of baseline.elements) {
    const seen = matches.get(element.id);
    if (seen === undefined) {
      changes.push({ kind: "deleted", id: element.id, elementKind: element.kind, from: element.bbox });
      continue;
    }
    const renamed = seen.title !== undefined && seen.title !== element.id && seen.title !== officeGroupId(element.id);
    if (renamed) changes.push({ kind: "renamed", id: element.id, to: seen.title!, elementKind: element.kind });
    if (seen.bbox !== undefined) {
      const after = seen.bbox;
      if (differs(element.bbox, after)) {
        changes.push({ kind: "moved", id: element.id, elementKind: element.kind, from: element.bbox, toBbox: after });
      }
    }
  }

  const known = new Set<string>();
  for (const element of baseline.elements) {
    known.add(element.id);
    known.add(officeGroupId(element.id));
  }
  for (const [position, candidate] of found.entries()) {
    if (claimed.has(position)) continue;
    const label = (candidate.title ?? "").trim();
    if (PRODUCT_NAMES.has(label)) continue;
    if (candidate.id !== undefined && known.has(candidate.id)) continue;
    if (candidate.id !== undefined && known.has(candidate.id.replace(/^engram-/, ""))) continue;
    const shared = found.filter((other) => other.desc !== undefined && other.desc === candidate.desc).length;
    if (shared > 1) continue;
    changes.push({
      kind: verified ? "added" : "unverified",
      id: candidate.id ?? `unknown-${position}`,
      ...(candidate.kind === undefined ? {} : { elementKind: candidate.kind }),
      ...(candidate.bbox === undefined ? {} : { toBbox: candidate.bbox }),
    });
  }

  const order: readonly OfficeChangeKind[] = ["renamed", "moved", "deleted", "added", "unverified"];
  return {
    changes: changes.sort((left, right) => order.indexOf(left.kind) - order.indexOf(right.kind)),
    verified,
    revision: manifest?.revision,
  };
}
