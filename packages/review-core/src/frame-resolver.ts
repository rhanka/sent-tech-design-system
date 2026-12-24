// Shared bridge DOM resolver (block-level element anchors only).
//
// Used by the child agent; the parent never touches artifact DOM. Resolution
// is exact-equality only: `data-anchor-id` scans and manual `nth-of-type`
// walks, never selector interpolation of untrusted values. The element codec
// is reused unchanged (`decodeAnchor`); text and region payloads are
// deferred by the fast path and never cross the port.

import { decodeAnchor } from "./anchor-codec.js";
import { MAX_SELECTOR_STEPS, type ViewportRect } from "./frame-protocol.js";
import { intersectRectWithViewport, isSafeSelector, isValidStableId } from "./frame-validators.js";

const DATA_ANCHOR_ID_ATTR = "data-anchor-id";
const ELEMENT_NODE = 1;

export type BlockResolveStatus = "resolved" | "missing" | "deferred" | "invalid";

export interface ResolvedBlockTarget {
  status: "resolved";
  element: Element;
}

export interface UnresolvedBlockTarget {
  status: "missing" | "deferred" | "invalid";
  reason:
    | "anchor-too-long"
    | "anchor-invalid"
    | "legacy-anchor"
    | "aid-not-found"
    | "aid-ambiguous"
    | "selector-unsafe"
    | "selector-no-match"
    | "id-no-match"
    | "id-ambiguous";
}

export type BlockTargetResult = ResolvedBlockTarget | UnresolvedBlockTarget;

interface SelectorStep {
  tag: string;
  ordinal: number;
}

function parseSelectorSteps(sel: string): SelectorStep[] | null {
  if (sel === ":scope") return [];
  const parts = sel.split(" > ");
  if (parts.length === 0 || parts.length > MAX_SELECTOR_STEPS) return null;
  const steps: SelectorStep[] = [];
  for (const part of parts) {
    const match = /^([a-zA-Z][a-zA-Z0-9_-]*):nth-of-type\((\d+)\)$/.exec(part);
    if (match === null || match[1] === undefined || match[2] === undefined) return null;
    const ordinal = Number(match[2]);
    if (!Number.isSafeInteger(ordinal) || ordinal < 1) return null;
    steps.push({ tag: match[1].toLowerCase(), ordinal });
  }
  return steps;
}

function walkSelectorSteps(root: Element, steps: SelectorStep[]): Element | null {
  let current: Element = root;
  for (const step of steps) {
    let seen = 0;
    let found: Element | null = null;
    for (let child = current.firstElementChild; child !== null; child = child.nextElementSibling) {
      if (child.localName.toLowerCase() === step.tag) {
        seen += 1;
        if (seen === step.ordinal) {
          found = child;
          break;
        }
      }
    }
    if (found === null) return null;
    current = found;
  }
  return current;
}

function findByAnchorIdExact(root: Element, aid: string): { count: number; first: Element | null } {
  let count = 0;
  let first: Element | null = null;
  if (root.getAttribute(DATA_ANCHOR_ID_ATTR) === aid) {
    count += 1;
    first = root;
  }
  const candidates = root.querySelectorAll(`[${DATA_ANCHOR_ID_ATTR}]`);
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    if (el !== undefined && el.getAttribute(DATA_ANCHOR_ID_ATTR) === aid) {
      count += 1;
      if (first === null) first = el;
    }
  }
  return { count, first };
}

function findByIdExact(root: Element, id: string): { count: number; first: Element | null } {
  let count = 0;
  let first: Element | null = null;
  if (root.getAttribute("id") === id) {
    count += 1;
    first = root;
  }
  const candidates = root.querySelectorAll("[id]");
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    if (el !== undefined && el !== root && el.getAttribute("id") === id) {
      count += 1;
      if (first === null) first = el;
    }
  }
  return { count, first };
}

/**
 * Resolves a validated `a1:` locator to its block element. Text and region
 * payloads decode but stay list-only in the shell (fast-path deferral), so
 * they resolve to `deferred`, never to geometry.
 */
export function resolveBlockTarget(root: Element, sectionKey: string): BlockTargetResult {
  const payload = decodeAnchor(sectionKey);
  if (payload === null) {
    return { status: "invalid", reason: "anchor-invalid" };
  }

  if (payload.t !== "element") {
    return { status: "deferred", reason: "legacy-anchor" };
  }

  if (payload.aid !== undefined) {
    if (!isValidStableId(payload.aid)) return { status: "invalid", reason: "anchor-invalid" };
    const { count, first } = findByAnchorIdExact(root, payload.aid);
    if (count === 0) return { status: "missing", reason: "aid-not-found" };
    if (count > 1 || first === null) return { status: "missing", reason: "aid-ambiguous" };
    return { status: "resolved", element: first };
  }

  if (!isSafeSelector(payload.sel)) return { status: "invalid", reason: "selector-unsafe" };
  if (payload.sel === ":scope") return { status: "resolved", element: root };
  if (payload.sel.startsWith("#")) {
    const { count, first } = findByIdExact(root, payload.sel.slice(1));
    if (count === 0 || first === null) return { status: "missing", reason: "id-no-match" };
    if (count > 1) return { status: "missing", reason: "id-ambiguous" };
    return { status: "resolved", element: first };
  }
  const steps = parseSelectorSteps(payload.sel);
  if (steps === null) return { status: "invalid", reason: "selector-unsafe" };
  const element = walkSelectorSteps(root, steps);
  if (element === null) return { status: "missing", reason: "selector-no-match" };
  return { status: "resolved", element };
}

const PASSTHROUGH_ATTR = "data-review-passthrough";

function isNonCommentable(node: Element): boolean {
  if (node.closest("input, textarea, select, [contenteditable]") !== null) return true;
  if (node.closest("script, style, noscript, template, iframe, object, embed") !== null) return true;
  return node.closest(`[${PASSTHROUGH_ATTR}]`) !== null;
}

function buildBoundedPath(root: Element, element: Element): string | null {
  if (element === root) return ":scope";
  const segments: string[] = [];
  let current: Element | null = element;
  while (current !== null && current !== root) {
    const parent: Element | null = current.parentElement;
    if (parent === null) return null;
    const tag = current.localName.toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (tag.length === 0) return null;
    let index = 1;
    for (
      let sibling = current.previousElementSibling;
      sibling !== null;
      sibling = sibling.previousElementSibling
    ) {
      if (sibling.localName.toLowerCase() === current.localName.toLowerCase()) index += 1;
    }
    segments.push(`${tag}:nth-of-type(${index})`);
    if (segments.length > MAX_SELECTOR_STEPS) return null;
    current = parent;
  }
  if (current !== root) return null;
  segments.reverse();
  return segments.join(" > ");
}

export interface CapturedBlockAnchor {
  sel: string;
  aid?: string;
}

/**
 * Captures a block anchor from a click target: nearest uniquely-resolving
 * `data-anchor-id` block, else a unique safe DOM id, else a bounded
 * `:nth-of-type` path. Returns `null` outside the root, on non-commentable
 * targets, or when no bounded path exists (the pick stays armed).
 */
export function captureBlockAnchor(root: Element, target: Element): CapturedBlockAnchor | null {
  if (!root.contains(target)) return null;
  if (isNonCommentable(target)) return null;

  const start: Element = target.nodeType === ELEMENT_NODE ? target : root;
  let aidElement: Element | null = start;
  while (aidElement !== null && aidElement !== root) {
    const aid = aidElement.getAttribute(DATA_ANCHOR_ID_ATTR);
    if (aid !== null && aid.length > 0 && isValidStableId(aid)) {
      const { count } = findByAnchorIdExact(root, aid);
      if (count === 1) {
        const sel = buildBoundedPath(root, aidElement);
        if (sel === null) return null;
        return { sel, aid };
      }
      break;
    }
    aidElement = aidElement.parentElement;
  }

  const id = start.getAttribute("id");
  if (id !== null && /^[A-Za-z][A-Za-z0-9_:.~-]*$/.test(id)) {
    const { count } = findByIdExact(root, id);
    if (count === 1) return { sel: `#${id}` };
  }

  const sel = buildBoundedPath(root, start);
  if (sel === null || !isSafeSelector(sel)) return null;
  return { sel };
}

/** Share of the frame a surface takes to count as covering it: a scrollbar or a margin may stay. */
const COVERING_SHARE = 0.9;

/**
 * The surface of the page that covers the whole frame, if one does: an
 * element in full screen, or one fixed over the rest (what a figure falls back
 * to when its frame may not go full screen). Blocks behind it keep their
 * layout box, but nobody can see them. A transparent layer covers nothing.
 */
export function findCoveringSurface(
  root: Element,
  viewport: { width: number; height: number },
): Element | null {
  const doc = root.ownerDocument;
  const view = doc?.defaultView ?? null;
  if (view === null) return null;
  if (doc.fullscreenElement) return doc.fullscreenElement;
  if (typeof doc.elementFromPoint !== "function") return null;
  let node = doc.elementFromPoint(viewport.width / 2, viewport.height / 2);
  for (; node !== null; node = node.parentElement) {
    const style = view.getComputedStyle(node);
    if (style.position !== "fixed" || isTransparent(style.backgroundColor)) continue;
    const box = node.getBoundingClientRect();
    if (box.width >= viewport.width * COVERING_SHARE && box.height >= viewport.height * COVERING_SHARE) {
      return node;
    }
  }
  return null;
}

/** Computed colours write the alpha last: `rgba(0, 0, 0, 0)`, `oklch(1 0 0 / 0)`. */
function isTransparent(color: string): boolean {
  return color === "" || color === "transparent" || /^rgba\(.*,\s*0\)$|\/\s*0\)$/.test(color);
}

/**
 * Measures what a reader can see of a block while `surface` covers the frame:
 * a block inside the surface as usual, the block a pick in the surface would
 * land on (its nearest stable id) at the place of the surface, and nothing for
 * the blocks behind it.
 */
export function measureUncoveredRect(
  element: Element,
  surface: Element | null,
  viewport: { width: number; height: number },
): ViewportRect | null {
  if (surface === null || surface.contains(element)) return measureBlockRect(element, viewport);
  const owner = surface.closest(`[${DATA_ANCHOR_ID_ATTR}]`);
  const owns = owner === null ? element.contains(surface) : owner === element;
  return owns ? measureBlockRect(surface, viewport) : null;
}

/**
 * Measures a block in child viewport CSS pixels, intersected with the frame.
 * Returns `null` when nothing would be visible (caller reports `hidden`).
 */
export function measureBlockRect(
  element: Element,
  viewport: { width: number; height: number },
): ViewportRect | null {
  const box = element.getBoundingClientRect();
  if (!Number.isFinite(box.x) || !Number.isFinite(box.y)) return null;
  if (!(box.width > 0 && box.height > 0)) return null;
  return intersectRectWithViewport(
    { x: box.x, y: box.y, width: box.width, height: box.height },
    viewport,
  );
}
