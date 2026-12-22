/** Guards for author content. Renderers print text as text and never as HTML. */

import type { DossierJsonObject } from "./types.js";

// Browsers drop these characters inside a URL scheme, so they are removed first.
const URL_NOISE = /[\u0000-\u0020\u007f-\u00a0\u2028\u2029]/g;
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const RASTER_DATA = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=]+$/i;
const IMAGE_KEY = /(?:src|poster)$/;
const LINK_KEY = /(?:href|^action|^formaction)$/;
const ANY_URL_KEY = /(?:^data|url|uri)$/;
const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype", "style", "class", "classname", "srcdoc", "innerhtml", "outerhtml", "dangerouslysetinnerhtml"]);

const schemeOf = (url: string): string | undefined => SCHEME.exec(url.replace(URL_NOISE, ""))?.[1]?.toLowerCase();

/** `http(s)`, `blob`, base64 raster data and relative image URLs. SVG data URLs are refused. */
export function isSafeImageUrl(url: string): boolean {
  if (url.trim() === "") return false;
  const scheme = schemeOf(url);
  if (scheme === undefined || scheme === "https" || scheme === "http" || scheme === "blob") return true;
  return scheme === "data" && RASTER_DATA.test(url.trim());
}

/** `http(s)`, `mailto` and relative links. */
export function isSafeLinkUrl(url: string): boolean {
  if (url.trim() === "") return false;
  const scheme = schemeOf(url);
  return scheme === undefined || scheme === "https" || scheme === "http" || scheme === "mailto";
}

/** A link never gets an image-only URL (`blob:`, `data:`), and an image never gets `mailto:`. */
function isSafeForKey(name: string, value: string): boolean {
  if (name.endsWith("srcset")) return value.split(/,\s+/).every(isSafeImageUrl);
  if (IMAGE_KEY.test(name)) return isSafeImageUrl(value);
  if (LINK_KEY.test(name)) return isSafeLinkUrl(value);
  return !ANY_URL_KEY.test(name) || isSafeLinkUrl(value) || isSafeImageUrl(value);
}

/**
 * JSON props safe to spread on a chart or a component slot. Event handlers,
 * raw HTML, inline styles, prototype keys, unsafe URLs and non-JSON values are
 * dropped at every depth.
 */
export function sanitizeVisualProps(props: DossierJsonObject | undefined): Record<string, unknown> {
  return props === undefined ? {} : cleanObject(props, new Set());
}

function cleanObject(source: DossierJsonObject, parents: Set<object>): Record<string, unknown> {
  parents.add(source);
  const target: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    const name = key.toLowerCase();
    if (name.startsWith("on") || name.startsWith("bind:") || BLOCKED_KEYS.has(name)) continue;
    if (typeof value === "string" && !isSafeForKey(name, value)) continue;
    const clean = cleanValue(value, parents);
    if (clean !== undefined) target[key] = clean;
  }
  parents.delete(source);
  return target;
}

function cleanValue(value: unknown, parents: Set<object>): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "object" || parents.has(value)) return undefined;
  if (!Array.isArray(value)) return cleanObject(value as DossierJsonObject, parents);
  parents.add(value);
  const items = value.map((item) => cleanValue(item, parents)).filter((item) => item !== undefined);
  parents.delete(value);
  return items;
}
