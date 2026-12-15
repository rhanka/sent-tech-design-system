/**
 * Native SVG navigation links for diagram entities and relations (Lot 5).
 *
 * Pure, DOM-free serialization helpers:
 * - validates href schemes and titles before serialization;
 * - escapes XML text nodes and attribute values;
 * - wraps complete node groups in one native SVG `<a href="…">` with `<title>`,
 *   accessible name, keyboard focus (`tabindex="0"`), inset visible focus ring,
 *   and an optional decorative north-east arrow only for external destinations;
 * - wraps independently owned edge shafts with a wider transparent hit stroke
 *   and focus halo, without linking shared heads or ambiguous aggregate trunks;
 * - refuses nested anchors and never emits `<button>`.
 */
import type { Rect, Vec2 } from "../transform.js";

/** One navigation destination for a diagram entity or relation. */
export interface DiagramEntityLink {
  /** Safe destination URI: same-document `#fragment`, relative path, or `http:`/`https:` URL. */
  readonly href: string;
  /** Non-blank localized label emitted as both `<title>` and `aria-label`. */
  readonly title: string;
  /** True for external destinations: renders a decorative north-east arrow marker. */
  readonly external?: boolean;
}

/** Optional policy flags controlling serialized link attributes. */
export interface DiagramLinkPolicy {
  /** When true, external links also emit `target="_blank" rel="noopener noreferrer"`. */
  readonly openExternalInNewTab?: boolean;
}

/** Lookup map from semantic entity or relation ID to its navigation target. */
export type DiagramLinkMap =
  | Readonly<Record<string, DiagramEntityLink>>
  | ReadonlyMap<string, DiagramEntityLink>;

/** Structured link configuration for a full diagram scene. */
export interface DiagramSceneLinks extends DiagramLinkPolicy {
  /** Node links keyed by semantic entity ID (all occurrences of an entity share one link). */
  readonly nodes?: DiagramLinkMap;
  /** Optional edge links keyed by semantic relation ID. */
  readonly edges?: DiagramLinkMap;
}

/** Public links argument accepted by scene serializers: structured config or a flat node map. */
export type DiagramLinksInput = DiagramSceneLinks | DiagramLinkMap;

/** Validated, normalized link tables ready for serialization. */
export interface ResolvedDiagramSceneLinks {
  readonly nodes: ReadonlyMap<string, DiagramEntityLink>;
  readonly edges: ReadonlyMap<string, DiagramEntityLink>;
  readonly policy: DiagramLinkPolicy;
}

/** Placement of the decorative north-east external-link arrow in wrapper coordinates. */
export interface ExternalMarkPlacement {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly stroke?: string;
}

/**
 * Self-contained CSS for linked SVG diagrams.
 *
 * Keeps `.diagram-focus-ring` and `.diagram-edge-focus` invisible at rest and
 * illuminates them on keyboard focus (`:focus-visible`, with `:focus` fallback
 * suppressed only for non-keyboard `:focus:not(:focus-visible)`).
 */
export const DIAGRAM_LINK_FOCUS_CSS =
  ".diagram-entity-link{cursor:pointer;outline:none}" +
  ".diagram-entity-link .diagram-focus-ring{fill:none;stroke:none;stroke-width:2.5}" +
  ".diagram-entity-link:focus .diagram-focus-ring{stroke:var(--st-semantic-border-interactive,#2563eb)}" +
  ".diagram-entity-link:focus:not(:focus-visible) .diagram-focus-ring{stroke:none}" +
  ".diagram-entity-link .diagram-edge-focus{fill:none;stroke:none;stroke-width:8;stroke-linecap:round;stroke-linejoin:round}" +
  ".diagram-entity-link:focus .diagram-edge-focus{stroke:var(--st-semantic-border-interactive,#2563eb);stroke-opacity:0.45}" +
  ".diagram-entity-link:focus:not(:focus-visible) .diagram-edge-focus{stroke:none}";

const DEFAULT_EXTERNAL_MARK_STROKE = "var(--st-semantic-text-secondary, #475569)";
const EXTERNAL_MARK_SIZE = 12;
const EXTERNAL_MARK_INSET = 10;
const EDGE_HIT_STROKE_WIDTH = 14;

/** Full XML attribute and text-node escaping (`&`, `<`, `>`, `"`, `'`). */
export function escapeLinkXml(value: string): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const r2 = (value: number): number => Math.round(value * 100) / 100;

// ASCII control characters (C0 + DEL) and whitespace inside URIs.
const CONTROL_OR_SPACE = /[\u0000-\u0020\u007f]/;
const ALLOWED_WEB_SCHEMES = new Set(["https", "http"]);
const IPV6_HOST = /^\[[0-9a-fA-F:.]+\]$/;
const HOSTNAME = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*\.?$/;
const PORT = /^\d+$/;

/**
 * Validate a link href before serialization.
 *
 * Accepts:
 * - same-document fragments (`#target`);
 * - relative paths (`./a.html`, `../a.html`, `/docs/a`, `a.html?x=1#y`);
 * - absolute `https://` and `http://` URLs with a valid host and no credentials.
 *
 * Refuses executable or unsupported schemes (`javascript:`, `data:`, `vbscript:`,
 * `file:`, `blob:`, `ftp:`, `mailto:`, etc.), protocol-relative `//` URLs,
 * backslashes, control characters, raw whitespace, and embedded credentials.
 */
export function validateDiagramHref(href: string): string {
  if (typeof href !== "string" || href.length === 0) {
    throw new Error("Diagram link href must be a non-empty string");
  }
  if (href !== href.trim() || CONTROL_OR_SPACE.test(href)) {
    throw new Error(`Diagram link href contains invalid whitespace or control characters: ${JSON.stringify(href)}`);
  }
  if (href.includes("\\")) {
    throw new Error(`Diagram link href must not contain backslashes: ${JSON.stringify(href)}`);
  }
  if (href.startsWith("#")) {
    if (href.length < 2) {
      throw new Error("Diagram link fragment href must not be bare '#'");
    }
    return href;
  }
  if (href.startsWith("//")) {
    throw new Error(`Protocol-relative diagram link href is not allowed: ${JSON.stringify(href)}`);
  }
  // RFC 3986: a colon before the first '/', '?' or '#' introduces a scheme.
  const firstDelimiter = href.search(/[/?#]/);
  const head = firstDelimiter === -1 ? href : href.slice(0, firstDelimiter);
  const colonIndex = head.indexOf(":");
  if (colonIndex !== -1) {
    const scheme = head.slice(0, colonIndex).toLowerCase();
    if (!ALLOWED_WEB_SCHEMES.has(scheme)) {
      throw new Error(`Unsupported diagram link URL scheme "${scheme}": ${JSON.stringify(href)}`);
    }
    const afterScheme = href.slice(colonIndex + 1);
    if (!afterScheme.startsWith("//")) {
      throw new Error(`Absolute "${scheme}:" diagram link must include "//" and a host: ${JSON.stringify(href)}`);
    }
    const rest = afterScheme.slice(2);
    const authEnd = rest.search(/[/?#]/);
    const authority = authEnd === -1 ? rest : rest.slice(0, authEnd);
    if (authority.length === 0) {
      throw new Error(`Absolute "${scheme}:" diagram link must include a host: ${JSON.stringify(href)}`);
    }
    if (authority.includes("@")) {
      throw new Error(`Diagram link URL must not contain embedded credentials: ${JSON.stringify(href)}`);
    }
    let host = authority;
    if (authority.startsWith("[")) {
      const closing = authority.indexOf("]");
      if (closing === -1) {
        throw new Error(`Invalid IPv6 host in diagram link URL: ${JSON.stringify(href)}`);
      }
      host = authority.slice(0, closing + 1);
      const tail = authority.slice(closing + 1);
      if (tail.length > 0 && (!tail.startsWith(":") || !PORT.test(tail.slice(1)))) {
        throw new Error(`Invalid port in diagram link URL: ${JSON.stringify(href)}`);
      }
      if (!IPV6_HOST.test(host)) {
        throw new Error(`Invalid IPv6 host in diagram link URL: ${JSON.stringify(href)}`);
      }
    } else {
      const portColon = authority.lastIndexOf(":");
      if (portColon !== -1) {
        const port = authority.slice(portColon + 1);
        if (!PORT.test(port)) {
          throw new Error(`Invalid port in diagram link URL: ${JSON.stringify(href)}`);
        }
        host = authority.slice(0, portColon);
      }
      if (!HOSTNAME.test(host)) {
        throw new Error(`Invalid host in diagram link URL: ${JSON.stringify(href)}`);
      }
    }
    return href;
  }
  return href;
}

/** Validate one entity or relation link before serialization. */
export function validateDiagramLink(link: DiagramEntityLink, key?: string): DiagramEntityLink {
  const label = key === undefined ? "Diagram link" : `Diagram link for "${key}"`;
  if (link === null || typeof link !== "object") {
    throw new Error(`${label} must be an object with href and title`);
  }
  validateDiagramHref(link.href);
  if (typeof link.title !== "string" || link.title.trim().length === 0) {
    throw new Error(`${label} title must be a non-blank string`);
  }
  return link;
}

function isLinkObject(value: unknown): value is DiagramEntityLink {
  return (
    value !== null &&
    typeof value === "object" &&
    !(value instanceof Map) &&
    typeof (value as { readonly href?: unknown }).href === "string"
  );
}

const SCENE_LINKS_KEYS = new Set(["nodes", "edges", "openExternalInNewTab"]);

function isStructuredSceneLinks(input: DiagramLinksInput): input is DiagramSceneLinks {
  if (input instanceof Map) return false;
  const keys = Object.keys(input);
  if (keys.length === 0) return true;
  if (!keys.every((key) => SCENE_LINKS_KEYS.has(key))) return false;
  const candidate = input as Readonly<Record<string, unknown>>;
  // Distinguish flat entity maps with literal keys named "nodes", "edges", or
  // "openExternalInNewTab" from structured `{ nodes?, edges?, openExternalInNewTab? }`.
  if (candidate["nodes"] !== undefined && isLinkObject(candidate["nodes"])) return false;
  if (candidate["edges"] !== undefined && isLinkObject(candidate["edges"])) return false;
  if (
    candidate["openExternalInNewTab"] !== undefined &&
    typeof candidate["openExternalInNewTab"] !== "boolean"
  ) {
    return false;
  }
  return (
    candidate["nodes"] !== undefined ||
    candidate["edges"] !== undefined ||
    candidate["openExternalInNewTab"] !== undefined
  );
}

function collectValidatedMap(source: DiagramLinkMap | undefined): Map<string, DiagramEntityLink> {
  const result = new Map<string, DiagramEntityLink>();
  if (source === undefined) return result;
  if (source instanceof Map) {
    for (const [key, link] of source.entries()) {
      result.set(key, validateDiagramLink(link, key));
    }
    return result;
  }
  for (const key of Object.keys(source).sort()) {
    const link = (source as Readonly<Record<string, DiagramEntityLink>>)[key];
    if (link !== undefined) result.set(key, validateDiagramLink(link, key));
  }
  return result;
}

/**
 * Normalize and validate a caller's `links` input before serialization.
 *
 * Returns `undefined` when no links were supplied or both tables are empty,
 * guaranteeing that unlinked serialization paths stay untouched.
 */
export function resolveDiagramSceneLinks(
  input: DiagramLinksInput | undefined,
): ResolvedDiagramSceneLinks | undefined {
  if (input === undefined) return undefined;
  if (isStructuredSceneLinks(input)) {
    const nodes = collectValidatedMap(input.nodes);
    const edges = collectValidatedMap(input.edges);
    if (nodes.size === 0 && edges.size === 0) return undefined;
    return {
      nodes,
      edges,
      policy: input.openExternalInNewTab === true ? { openExternalInNewTab: true } : {},
    };
  }
  const nodes = collectValidatedMap(input);
  if (nodes.size === 0) return undefined;
  return { nodes, edges: new Map(), policy: {} };
}

/** True when an SVG fragment already contains an `<a>` element (prevents nested anchors). */
export function containsSvgAnchor(svg: string): boolean {
  return /<a(?:\s|>|\/)/i.test(svg);
}

/** Deterministic SVG ID prefix derived from a caller override or document ID. */
export function svgIdPrefixOf(raw: string): string {
  const slug = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length === 0) return "diagram";
  return /^[a-zA-Z_]/.test(slug) ? slug : `d-${slug}`;
}

let svgInstanceCounter = 0;

/**
 * Fresh per-instance SVG `<defs>` ID prefix derived from a document ID.
 *
 * Guarantees that rendering the exact same document twice inline in one HTML
 * page never produces colliding `<marker>` or `<mask>` IDs.
 */
export function nextSvgInstanceIdPrefix(raw: string): string {
  svgInstanceCounter += 1;
  return `${svgIdPrefixOf(raw)}-i${svgInstanceCounter}`;
}

/** Opening `<a ...><title>...</title>` markup for a validated link. */
function openAnchor(
  link: DiagramEntityLink,
  className: string,
  policy: DiagramLinkPolicy | undefined,
  extraAttrs = "",
): string {
  const safeHref = escapeLinkXml(link.href);
  const safeTitle = escapeLinkXml(link.title);
  const externalAttrs =
    link.external === true && policy?.openExternalInNewTab === true
      ? ' target="_blank" rel="noopener noreferrer"'
      : "";
  const externalFlag = link.external === true ? ' data-link-external="true"' : "";
  return `<a href="${safeHref}" aria-label="${safeTitle}" tabindex="0" class="${className}"${externalFlag}${externalAttrs}${extraAttrs}><title>${safeTitle}</title>`;
}

/** Small decorative north-east arrow for external links only (`pointer-events="none"`, `aria-hidden="true"`). */
export function renderExternalLinkMark(placement: ExternalMarkPlacement): string {
  const scale = placement.size / EXTERNAL_MARK_SIZE;
  const stroke = placement.stroke ?? DEFAULT_EXTERNAL_MARK_STROKE;
  const scaleAttr = Math.abs(scale - 1) < 1e-6 ? "" : ` scale(${r2(scale)})`;
  return (
    `<g class="diagram-external-mark" data-external-link-mark="true" transform="translate(${r2(placement.x)} ${r2(placement.y)})${scaleAttr}" pointer-events="none" aria-hidden="true">` +
    `<path d="M2.5 9.5L9.5 2.5M4.5 2.5H9.5V7.5" fill="none" stroke="${escapeLinkXml(stroke)}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</g>`
  );
}

/** Default free-corner placement inside a rectangular node box. */
export function defaultExternalMarkPlacement(
  rect: Rect,
  corner: "top-right" | "bottom-right" = "top-right",
  stroke?: string,
): ExternalMarkPlacement {
  const size = Math.max(6, Math.min(EXTERNAL_MARK_SIZE, Math.min(rect.width, rect.height) - 4));
  const inset = Math.min(EXTERNAL_MARK_INSET, Math.max(2, Math.floor((Math.min(rect.width, rect.height) - size) / 2)));
  const x = rect.x + rect.width - inset - size;
  const y = corner === "bottom-right" ? rect.y + rect.height - inset - size : rect.y + inset;
  return stroke === undefined ? { x, y, size } : { x, y, size, stroke };
}

const EDGE_EXTERNAL_MARK_SIZE = 10;
const EDGE_EXTERNAL_MARK_OFFSET = 4;

/** Parse `"x1,y1 x2,y2 ..."` polyline points into vertices. */
function parsePolylinePoints(raw: string): Vec2[] {
  const nums = raw.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi);
  if (nums === null || nums.length < 2) return [];
  const points: Vec2[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    points.push({ x: Number(nums[i]!), y: Number(nums[i + 1]!) });
  }
  return points;
}

/** Extract polyline vertices from an SVG path `d` string (`M/m/L/l/H/h/V/v/Q/q/C/c/S/s/T/t/A/a`). */
function parsePathPoints(d: string): Vec2[] {
  const tokens = d.match(/[a-zA-Z]|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g);
  if (tokens === null) return [];
  const points: Vec2[] = [];
  let cmd = "";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let i = 0;
  const nextNum = (): number => Number(tokens[i++] ?? 0);
  const isNum = (tok: string | undefined): boolean => tok !== undefined && !/^[a-zA-Z]$/.test(tok);
  while (i < tokens.length) {
    const tok = tokens[i]!;
    if (/^[a-zA-Z]$/.test(tok)) {
      cmd = tok;
      i += 1;
      if (cmd === "Z" || cmd === "z") {
        cx = sx;
        cy = sy;
        points.push({ x: cx, y: cy });
        continue;
      }
    }
    if (!isNum(tokens[i])) break;
    switch (cmd) {
      case "M":
      case "L":
      case "T":
        cx = nextNum();
        cy = nextNum();
        if (cmd === "M") {
          sx = cx;
          sy = cy;
          cmd = "L";
        }
        points.push({ x: cx, y: cy });
        break;
      case "m":
      case "l":
      case "t":
        cx += nextNum();
        cy += nextNum();
        if (cmd === "m") {
          sx = cx;
          sy = cy;
          cmd = "l";
        }
        points.push({ x: cx, y: cy });
        break;
      case "H":
        cx = nextNum();
        points.push({ x: cx, y: cy });
        break;
      case "h":
        cx += nextNum();
        points.push({ x: cx, y: cy });
        break;
      case "V":
        cy = nextNum();
        points.push({ x: cx, y: cy });
        break;
      case "v":
        cy += nextNum();
        points.push({ x: cx, y: cy });
        break;
      case "Q":
      case "S":
        nextNum();
        nextNum();
        cx = nextNum();
        cy = nextNum();
        points.push({ x: cx, y: cy });
        break;
      case "q":
      case "s":
        nextNum();
        nextNum();
        cx += nextNum();
        cy += nextNum();
        points.push({ x: cx, y: cy });
        break;
      case "C":
        nextNum();
        nextNum();
        nextNum();
        nextNum();
        cx = nextNum();
        cy = nextNum();
        points.push({ x: cx, y: cy });
        break;
      case "c":
        nextNum();
        nextNum();
        nextNum();
        nextNum();
        cx += nextNum();
        cy += nextNum();
        points.push({ x: cx, y: cy });
        break;
      case "A":
        nextNum();
        nextNum();
        nextNum();
        nextNum();
        nextNum();
        cx = nextNum();
        cy = nextNum();
        points.push({ x: cx, y: cy });
        break;
      case "a":
        nextNum();
        nextNum();
        nextNum();
        nextNum();
        nextNum();
        cx += nextNum();
        cy += nextNum();
        points.push({ x: cx, y: cy });
        break;
      default:
        i += 1;
        break;
    }
  }
  return points;
}

/** Optional placement preferences and obstacle avoidance for external edge marks. */
export interface EdgeExternalMarkOptions {
  /** Custom stroke colour for the decorative north-east arrow. */
  readonly stroke?: string;
  /**
   * Preferred perpendicular side for horizontal or sloped shafts:
   * - `"below"` (default): downward normal (`ny > 0`), keeping the mark clear
   *   of labels painted above horizontal shafts (for example UML sequence messages).
   * - `"above"`: upward normal (`ny < 0`).
   * Vertical shafts always prefer the rightward normal (`nx > 0`).
   */
  readonly side?: "below" | "above";
  /** Axis-aligned boxes (labels, nodes, headers) that the placed mark must clear. */
  readonly obstacles?: readonly Rect[];
  /** Extra clearance around each obstacle in world units (default `2`). */
  readonly clearance?: number;
}

function rectOverlapArea(a: Rect, b: Rect, pad: number): number {
  const w = Math.max(0, Math.min(a.x + a.width, b.x + b.width + pad) - Math.max(a.x, b.x - pad));
  const h = Math.max(0, Math.min(a.y + a.height, b.y + b.height + pad) - Math.max(a.y, b.y - pad));
  return w * h;
}

function totalObstacleOverlap(candidate: Rect, obstacles: readonly Rect[], pad: number): number {
  let area = 0;
  for (const box of obstacles) {
    area += rectOverlapArea(candidate, box, pad);
  }
  return area;
}

function pointAndTangentAtFraction(
  points: readonly Vec2[],
  lengths: readonly number[],
  total: number,
  fraction: number,
): { readonly mx: number; readonly my: number; readonly dx: number; readonly dy: number } {
  const target = total * fraction;
  let acc = 0;
  let mx = points[0]!.x;
  let my = points[0]!.y;
  let dx = 1;
  let dy = 0;
  for (let i = 0; i < lengths.length; i += 1) {
    const seg = lengths[i]!;
    if (seg > 1e-6 && (acc + seg >= target || i === lengths.length - 1)) {
      const t = Math.max(0, Math.min(1, (target - acc) / seg));
      mx = points[i]!.x + (points[i + 1]!.x - points[i]!.x) * t;
      my = points[i]!.y + (points[i + 1]!.y - points[i]!.y) * t;
      dx = (points[i + 1]!.x - points[i]!.x) / seg;
      dy = (points[i + 1]!.y - points[i]!.y) / seg;
      break;
    }
    acc += seg;
  }
  return { mx, my, dx, dy };
}

/** Place the decorative north-east external arrow beside an edge polyline, clear of labels and obstacles. */
export function defaultEdgeExternalMarkPlacementFromPoints(
  points: readonly Vec2[],
  strokeOrOptions?: string | EdgeExternalMarkOptions,
): ExternalMarkPlacement {
  const options: EdgeExternalMarkOptions =
    typeof strokeOrOptions === "string" ? { stroke: strokeOrOptions } : (strokeOrOptions ?? {});
  const stroke = options.stroke;
  const side = options.side ?? "below";
  const obstacles = options.obstacles;
  const clearance = options.clearance ?? 2;
  const size = EDGE_EXTERNAL_MARK_SIZE;
  if (points.length === 0) {
    return stroke === undefined ? { x: 0, y: 0, size } : { x: 0, y: 0, size, stroke };
  }
  if (points.length === 1) {
    const p = points[0]!;
    const x = r2(p.x + EDGE_EXTERNAL_MARK_OFFSET);
    const y = r2(side === "above" ? p.y - size - EDGE_EXTERNAL_MARK_OFFSET : p.y + EDGE_EXTERNAL_MARK_OFFSET);
    return stroke === undefined ? { x, y, size } : { x, y, size, stroke };
  }
  let total = 0;
  const lengths: number[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const seg = Math.hypot(points[i + 1]!.x - points[i]!.x, points[i + 1]!.y - points[i]!.y);
    lengths.push(seg);
    total += seg;
  }
  const makeCandidate = (fraction: number, sign: 1 | -1, extraOffset = 0): { readonly x: number; readonly y: number } => {
    const { mx, my, dx, dy } = pointAndTangentAtFraction(points, lengths, total, fraction);
    // Pick the normal pointing downward (ny > 0) by default (or upward when side="above"),
    // and rightward (nx > 0) for vertical shafts.
    let nx = -dy;
    let ny = dx;
    if (Math.abs(ny) <= 1e-6) {
      if (nx < 0) {
        nx = -nx;
        ny = -ny;
      }
    } else if (side === "above" ? ny > 1e-6 : ny < -1e-6) {
      nx = -nx;
      ny = -ny;
    }
    const offset = size / 2 + EDGE_EXTERNAL_MARK_OFFSET + extraOffset;
    return {
      x: r2(mx + sign * nx * offset - size / 2),
      y: r2(my + sign * ny * offset - size / 2),
    };
  };

  const primary = makeCandidate(0.5, 1);
  if (obstacles === undefined || obstacles.length === 0) {
    return stroke === undefined ? { x: primary.x, y: primary.y, size } : { x: primary.x, y: primary.y, size, stroke };
  }

  const fractions = [0.5, 0.35, 0.65, 0.25, 0.75, 0.15, 0.85] as const;
  const signs: readonly (1 | -1)[] = [1, -1];
  let best = primary;
  let bestPadded = totalObstacleOverlap({ x: primary.x, y: primary.y, width: size, height: size }, obstacles, clearance);
  let bestRaw = totalObstacleOverlap({ x: primary.x, y: primary.y, width: size, height: size }, obstacles, 0);
  if (bestPadded === 0) {
    return stroke === undefined ? { x: primary.x, y: primary.y, size } : { x: primary.x, y: primary.y, size, stroke };
  }

  const tryCandidate = (cand: { readonly x: number; readonly y: number }): boolean => {
    const rect: Rect = { x: cand.x, y: cand.y, width: size, height: size };
    const padded = totalObstacleOverlap(rect, obstacles, clearance);
    if (padded === 0) {
      best = cand;
      bestPadded = 0;
      bestRaw = 0;
      return true;
    }
    const raw = totalObstacleOverlap(rect, obstacles, 0);
    if (raw < bestRaw || (raw === bestRaw && padded < bestPadded)) {
      best = cand;
      bestRaw = raw;
      bestPadded = padded;
    }
    return false;
  };

  for (const extraOffset of [0, 8, 16] as const) {
    for (const fraction of fractions) {
      for (const sign of signs) {
        if (extraOffset === 0 && fraction === 0.5 && sign === 1) continue;
        if (tryCandidate(makeCandidate(fraction, sign, extraOffset))) {
          return stroke === undefined ? { x: best.x, y: best.y, size } : { x: best.x, y: best.y, size, stroke };
        }
      }
    }
  }
  return stroke === undefined ? { x: best.x, y: best.y, size } : { x: best.x, y: best.y, size, stroke };
}

function defaultEdgeExternalMarkPlacement(
  hitPoints: string | undefined,
  hitPathD: string | undefined,
  innerSvg: string,
): ExternalMarkPlacement {
  if (hitPoints !== undefined && hitPoints.length > 0) {
    const pts = parsePolylinePoints(hitPoints);
    if (pts.length > 0) return defaultEdgeExternalMarkPlacementFromPoints(pts);
  }
  if (hitPathD !== undefined && hitPathD.length > 0) {
    const pts = parsePathPoints(hitPathD);
    if (pts.length > 0) return defaultEdgeExternalMarkPlacementFromPoints(pts);
  }
  const dMatch = /\bd="([^"]+)"/.exec(innerSvg);
  if (dMatch?.[1] !== undefined) {
    const pts = parsePathPoints(dMatch[1]);
    if (pts.length > 0) return defaultEdgeExternalMarkPlacementFromPoints(pts);
  }
  const ptsMatch = /\bpoints="([^"]+)"/.exec(innerSvg);
  if (ptsMatch?.[1] !== undefined) {
    const pts = parsePolylinePoints(ptsMatch[1]);
    if (pts.length > 0) return defaultEdgeExternalMarkPlacementFromPoints(pts);
  }
  return { x: 0, y: 0, size: EDGE_EXTERNAL_MARK_SIZE };
}

export interface WrapSvgNodeOptions {
  /** Validated link target. */
  readonly link: DiagramEntityLink;
  /** Bounding box of the node in the anchor's coordinate space. */
  readonly rect: Rect;
  /** Optional focus-ring corner radius (default `5`). */
  readonly focusRx?: number;
  /** Optional circular focus ring (used for 20x20 ArchiMate junctions). */
  readonly focusCircle?: { readonly cx: number; readonly cy: number; readonly r: number };
  /** Placement of the decorative external arrow when `link.external === true`. */
  readonly externalMark?: ExternalMarkPlacement;
  /** Optional link policy (`openExternalInNewTab`). */
  readonly policy?: DiagramLinkPolicy;
  /** Optional semantic entity ID attribute for tracing (`data-link-entity`). */
  readonly entityId?: string;
  /**
   * When true, embeds `<style>${DIAGRAM_LINK_FOCUS_CSS}</style>` inside the
   * linked fragment so standalone cards carry their own visible focus styling
   * without requiring host-injected CSS.
   */
  readonly includeFocusStyle?: boolean;
}

/**
 * Wrap one complete node group in one native SVG `<a href="…">`.
 *
 * Refuses nested anchors: if `innerSvg` already contains an `<a>` element,
 * returns `innerSvg` untouched.
 */
export function wrapSvgNodeWithLink(innerSvg: string, options: WrapSvgNodeOptions): string {
  if (innerSvg.length === 0) return innerSvg;
  const link = validateDiagramLink(options.link, options.entityId);
  if (containsSvgAnchor(innerSvg)) return innerSvg;
  const extra = options.entityId === undefined ? "" : ` data-link-entity="${escapeLinkXml(options.entityId)}"`;
  const style = options.includeFocusStyle === true ? `<style>${DIAGRAM_LINK_FOCUS_CSS}</style>` : "";
  const mark =
    link.external === true
      ? renderExternalLinkMark(options.externalMark ?? defaultExternalMarkPlacement(options.rect))
      : "";
  const focus =
    options.focusCircle !== undefined
      ? `<circle class="diagram-focus-ring" cx="${r2(options.focusCircle.cx)}" cy="${r2(options.focusCircle.cy)}" r="${r2(options.focusCircle.r)}" fill="none" pointer-events="none" aria-hidden="true"/>`
      : (() => {
          const inset = Math.min(2, Math.max(0.5, Math.min(options.rect.width, options.rect.height) / 6));
          const x = r2(options.rect.x + inset);
          const y = r2(options.rect.y + inset);
          const width = r2(Math.max(1, options.rect.width - 2 * inset));
          const height = r2(Math.max(1, options.rect.height - 2 * inset));
          const rx = r2(options.focusRx ?? 5);
          return `<rect class="diagram-focus-ring" x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="none" pointer-events="none" aria-hidden="true"/>`;
        })();
  return `${openAnchor(link, "diagram-entity-link", options.policy, extra)}${style}${innerSvg}${mark}${focus}</a>`;
}

export interface WrapSvgEdgeOptions {
  /** Validated link target. */
  readonly link: DiagramEntityLink;
  /** Hit geometry as an SVG path `d` string, or a polyline `points` string. */
  readonly hitPathD?: string;
  readonly hitPoints?: string;
  /** Placement of the decorative external arrow when `link.external === true`. */
  readonly externalMark?: ExternalMarkPlacement;
  /** Optional link policy (`openExternalInNewTab`). */
  readonly policy?: DiagramLinkPolicy;
  /** Optional semantic relation ID attribute (`data-link-relation`). */
  readonly relationId?: string;
}

/**
 * Wrap one independently owned edge shaft and a wider transparent hit stroke
 * in one native SVG `<a href="…">`.
 *
 * When `innerSvg` is empty (branch-only hit overlay for a comb member whose
 * full shaft stays painted outside), emits only the branch hit stroke, focus
 * halo, and optional external-link arrow inside the anchor. Refuses nested anchors.
 */
export function wrapSvgEdgeWithLink(innerSvg: string, options: WrapSvgEdgeOptions): string {
  const link = validateDiagramLink(options.link, options.relationId);
  if (innerSvg.length > 0 && containsSvgAnchor(innerSvg)) return innerSvg;
  const extra = options.relationId === undefined ? "" : ` data-link-relation="${escapeLinkXml(options.relationId)}"`;
  let hit = "";
  let focus = "";
  if (options.hitPathD !== undefined && options.hitPathD.length > 0) {
    const safeD = escapeLinkXml(options.hitPathD);
    hit = `<path class="diagram-edge-hit" d="${safeD}" fill="none" stroke="transparent" stroke-width="${EDGE_HIT_STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`;
    focus = `<path class="diagram-edge-focus" d="${safeD}" fill="none" stroke="none" pointer-events="none" aria-hidden="true"/>`;
  } else if (options.hitPoints !== undefined && options.hitPoints.length > 0) {
    const safePts = escapeLinkXml(options.hitPoints);
    hit = `<polyline class="diagram-edge-hit" points="${safePts}" fill="none" stroke="transparent" stroke-width="${EDGE_HIT_STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`;
    focus = `<polyline class="diagram-edge-focus" points="${safePts}" fill="none" stroke="none" pointer-events="none" aria-hidden="true"/>`;
  }
  if (innerSvg.length === 0 && hit.length === 0) return "";
  const mark =
    link.external === true
      ? renderExternalLinkMark(
          options.externalMark ?? defaultEdgeExternalMarkPlacement(options.hitPoints, options.hitPathD, innerSvg),
        )
      : "";
  return `${openAnchor(link, "diagram-entity-link diagram-edge-link", options.policy, extra)}${hit}${focus}${innerSvg}${mark}</a>`;
}

/** True when two links describe the exact same destination, label and external flag. */
export function diagramLinksEqual(
  left: DiagramEntityLink | undefined,
  right: DiagramEntityLink | undefined,
): boolean {
  if (left === right) return true;
  if (left === undefined || right === undefined) return false;
  return (
    left.href === right.href &&
    left.title === right.title &&
    Boolean(left.external) === Boolean(right.external)
  );
}

const samePoint = (a: Vec2, b: Vec2): boolean =>
  Math.abs(a.x - b.x) <= 1e-3 && Math.abs(a.y - b.y) <= 1e-3;

/**
 * Extract the unshared branch portion of one comb member's polyline so that a
 * multi-destination comb links only its independently selectable branches and
 * never assigns one member's URL to the shared trunk (§6.4).
 */
export function combUniqueBranchPoints(
  points: readonly Vec2[],
  siblingPolylines: readonly (readonly Vec2[])[],
): readonly Vec2[] | undefined {
  if (points.length < 2 || siblingPolylines.length === 0) return points.length >= 2 ? points : undefined;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const sharedAtStart = siblingPolylines.some((other) => other.length >= 2 && samePoint(other[0]!, first));
  const sharedAtEnd = siblingPolylines.some((other) => other.length >= 2 && samePoint(other[other.length - 1]!, last));
  if (sharedAtStart && !sharedAtEnd) {
    // Fan-out: shared trunk starts at index 0. Find the longest common prefix with any sibling.
    let sharedLen = 1;
    for (const other of siblingPolylines) {
      let k = 0;
      while (k < points.length && k < other.length && samePoint(points[k]!, other[k]!)) k += 1;
      if (k > sharedLen) sharedLen = k;
    }
    const startIndex = Math.max(0, Math.min(sharedLen - 1, points.length - 2));
    const branch = points.slice(startIndex);
    return branch.length >= 2 ? branch : undefined;
  }
  if (sharedAtEnd && !sharedAtStart) {
    // Fan-in: shared trunk ends at the last point. Find the longest common suffix with any sibling.
    let sharedLen = 1;
    for (const other of siblingPolylines) {
      let k = 0;
      while (
        k < points.length &&
        k < other.length &&
        samePoint(points[points.length - 1 - k]!, other[other.length - 1 - k]!)
      ) {
        k += 1;
      }
      if (k > sharedLen) sharedLen = k;
    }
    const endExclusive = Math.min(points.length, Math.max(2, points.length - sharedLen + 1));
    const branch = points.slice(0, endExclusive);
    return branch.length >= 2 ? branch : undefined;
  }
  return undefined;
}
