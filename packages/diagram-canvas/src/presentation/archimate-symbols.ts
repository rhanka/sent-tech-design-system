/**
 * ArchiMate notation slice (M1.4a).
 *
 * Standard ArchiMate silhouettes, upper-left icons and base layer hues
 * (owner Q6/Q7: shapes respect the ArchiMate standard with the standard
 * icons at the upper left of the cards; colours stay the base ArchiMate
 * hues, adapted at the margin for both themes).
 *
 * The two card records live in `registry.ts` (Canvas) and its Svelte twin
 * under the `archimate-` names so live cards, the static SVG renderer and
 * both themes paint the same paths: only the standard mark, never the
 * decorative duotone diamond.
 */

export type ArchimateM1Kind = "application-component" | "grouping" | "association";

/** 16 px upper-left icon box shared by the M1 marks. */
export const ARCHIMATE_MARK_VIEWBOX = "0 0 16 16" as const;
export const ARCHIMATE_MARK_SLOT = "upper-left" as const;
export const ARCHIMATE_MARK_SIZE = 16 as const;

const COMPONENT_ICON = "M4.5 1.5H14.5V14.5H4.5Z M4.5 4.5H1.5V6.5H4.5 M4.5 9.5H1.5V11.5H4.5";

/** 16-unit corner marks keyed by the icon slot in diagram-notation@2. */
const SHARED_ICONS: Readonly<Record<string, string>> = {
  actor: "M10 3.5a2 2 0 1 0-4 0 2 2 0 1 0 4 0ZM3.5 7H12.5M8 5.5V10L5.5 14.5M8 10l2.5 4.5",
  role: "M4 4H12a3 4 0 0 1 0 8H4a3 4 0 1 1 0-8 3 4 0 0 1 0 8",
  collaboration: "M10 8a4.5 4.5 0 1 0-9 0 4.5 4.5 0 1 0 9 0ZM15 8a4.5 4.5 0 1 0-9 0 4.5 4.5 0 1 0 9 0Z",
  interface: "M1 8H7m8 0a4 4 0 1 0-8 0 4 4 0 1 0 8 0Z",
  "process": "M1 5H8V2L15 8 8 14V11H1Z",
  function: "M2 8L8 2l6 6v6l-6-4-6 4Z",
  interaction: "M7 2a6 6 0 0 0 0 12ZM9 2a6 6 0 0 1 0 12Z",
  event: "M1.5 3H11l3.5 5-3.5 5H1.5L5 8Z",
  service: "M5 4h6a4 4 0 0 1 0 8H5a4 4 0 1 1 0-8Z",
  object: "M1.5 2.5h13v11h-13ZM1.5 6h13",
  contract: "M1.5 2.5h13v11h-13ZM1.5 6h13m-13 4h13",
  representation: "M1.5 2.5h13v10c-4 3-8-3-13 0Z",
  product: "M1.5 2.5h13v11h-13ZM1.5 6H8V2.5",
  component: COMPONENT_ICON,
  node: "M1.5 5.5 5.5 2h9v9l-4 3H1.5ZM1.5 5.5h9l4-3.5m-4 3.5V14",
  device: "M1.5 2.5h13V11h-13ZM8 11v3m-4 0h8",
  "communication-network": "M7 3 3 7m6-4 4 4m0 2-4 4m-6-4 4 4M9 2a1 1 0 1 0-2 0 1 1 0 1 0 2 0Zm0 12a1 1 0 1 0-2 0 1 1 0 1 0 2 0ZM3 8a1 1 0 1 0-2 0 1 1 0 1 0 2 0Zm12 0a1 1 0 1 0-2 0 1 1 0 1 0 2 0Z",
  path: "M4 5 1 8l3 3m8-6 3 3-3 3M1 8h4m2 0h2m2 0h4",
  artifact: "M3 1.5h7l3 3v10H3ZM10 1.5v3h3",
  equipment: "M6.5 1.5h3l.5 2 1.5 1 2-.4 1.5 2.6L13.5 8l1.5 1.3-1.5 2.6-2-.4-1.5 1-.5 2h-3l-.5-2-1.5-1-2 .4L1 9.3 2.5 8 1 6.7l1.5-2.6 2 .4 1.5-1Zm4 6.5a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0Z",
  facility: "M1.5 14V7L6 4v3l4-3v3l4.5-3v10ZM4 10h1m2.5 0h1m2.5 0h1",
  "distribution-network": "M4 5 1 8l3 3m8-6 3 3-3 3M1 8h14",
  material: "M8 1.5l6 3.25v6.5L8 14.5l-6-3.25v-6.5ZM2 4.75 8 8l6-3.25M8 8v6.5",
  driver: "M8 1v14M1 8h14M3 3l10 10M3 13 13 3",
  assessment: "M11 6.5a4.5 4.5 0 1 0-9 0 4.5 4.5 0 1 0 9 0ZM10 10l4 4",
  goal: "M14.5 8a6.5 6.5 0 1 0-13 0 6.5 6.5 0 1 0 13 0ZM11 8a3 3 0 1 0-6 0 3 3 0 1 0 6 0ZM8 8h.1",
  outcome: "M10 2A6 6 0 1 0 14 7M8.5 5A3 3 0 1 0 11 8M8 8l6-6m-3 0h3v3",
  meaning: "M4 12a2.5 2.5 0 1 1 .3-5 3.5 3.5 0 0 1 6.8-1.2 3.1 3.1 0 1 1 .9 6.2Z",
  value: "M14.5 8a6.5 4 0 1 0-13 0 6.5 4 0 1 0 13 0Z",
  capability: "M2 14V10h4V6h4V2h4v12ZM6 10h4V6m0 4h4m-4 0v4m-4-4v4",
  "value-stream": "M1 3h9l5 5-5 5H1l5-5Z",
  "work-package": "M4 3h8a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5H4a2.5 2.5 0 0 1-2.5-2.5v-5A2.5 2.5 0 0 1 4 3Z",
  location: "M8 14.5S3 9 3 6.5a5 5 0 1 1 10 0c0 2.5-5 8-5 8ZM10 6.5a2 2 0 1 0-4 0 2 2 0 1 0 4 0Z",
};

// Keep the old paths out of the lazy painter when the scene uses the Sparx set.
const LEGACY_ICONS: Readonly<Record<string, string>> = {
  "system-software": "M14.5 8a6.5 6.5 0 1 0-13 0 6.5 6.5 0 1 0 13 0ZM12 8a4 4 0 1 0-8 0 4 4 0 1 0 8 0Z",
  principle: "M4 1.5h8l2.5 2.5v8L12 14.5H4L1.5 12V4ZM8 4.5V9m0 2.5h.1",
  requirement: "M2 3h12v10H2ZM2 13 14 3",
  constraint: "M14 8A6 6 0 1 0 2 8a6 6 0 1 0 12 0ZM4 12l8-8",
  resource: "M2 6h2v8H2Zm5-4h2v12H7Zm5 2h2v10h-2Z",
  "course-of-action": "M8 2a6 6 0 1 0 6 6m-6-3a3 3 0 1 0 3 3M8 8c0-4 2-6 6-6m-3-1 3 1-1 3",
  plateau: "M2 2.5h12V5H2ZM2 6.75h12v2.5H2ZM2 11h12v2.5H2Z",
  gap: "M14 8A6 6 0 1 0 2 8a6 6 0 1 0 12 0ZM2.5 6h11m-11 4h11",
};

function sharedIcon(icon: string): string | undefined {
  return Object.hasOwn(SHARED_ICONS, icon) ? SHARED_ICONS[icon] : undefined;
}

export function archimateTypeIconPath(icon: string): string | undefined {
  return Object.hasOwn(LEGACY_ICONS, icon) ? LEGACY_ICONS[icon] : sharedIcon(icon);
}

/**
 * Base ArchiMate layer hues, adapted at the margin for both themes (owner
 * Q7). The renderers resolve them through `--st-archimate-*` tokens with
 * these values as fallback, so unthemed hosts still paint the base hues.
 */
export const ARCHIMATE_LAYER_HUES = {
  application: { light: "#4D7DD1", dark: "#7BA3E0" },
} as const;

export interface ArchimateMark {
  readonly kind: ArchimateM1Kind;
  /** Card/zone silhouette for this kind. */
  readonly shape: "component-box" | "grouping-frame" | "connector";
  /** Standard icon path in the 16 px upper-left box; absent when the standard defines none. */
  readonly iconPath?: string;
  readonly layer: "application" | "none";
}

/** Standard mark paths in the shared 64-unit icon box (upper-left placement). */
export interface ArchimateGlyph {
  readonly face: string;
  readonly line?: string;
  /** Standard grouping frame: dashed outline, no fill. */
  readonly dashed?: true;
}

const ARCHIMATE_GLYPHS: Readonly<Record<string, ArchimateGlyph>> = {
  "archimate-application-component": {
    face: "M18 6H58V58H18Z M18 18H8V26H18 M18 38H8V46H18",
  },
  "archimate-grouping": { face: "M8 8H56V56H8Z", dashed: true },
};

/** An ArchiMate standard mark paints without the decorative base diamond. */
export function isArchimateGlyphName(name: string): boolean {
  return Object.hasOwn(ARCHIMATE_GLYPHS, name);
}

/**
 * Resolve an `archimate-` glyph name to its standard-mark paths. Returns
 * `undefined` for any other name — the duotone registry owns those, and an
 * unknown `archimate-` ref is reported by the caller (M1.4b).
 */
export function getArchimateGlyph(name: string): ArchimateGlyph | undefined {
  return Object.hasOwn(ARCHIMATE_GLYPHS, name) ? ARCHIMATE_GLYPHS[name] : undefined;
}

/**
 * Bind an ArchiMate entity or relation type to its M1 scene/card mark.
 * Unknown kinds return `undefined` so the caller reports the ref (M1.4b).
 */
export function archimateMarkFor(typeId: string): ArchimateMark | undefined {
  switch (typeId) {
    case "application-component":
      return {
        kind: "application-component",
        shape: "component-box",
        iconPath: COMPONENT_ICON,
        layer: "application",
      };
    case "grouping":
      return { kind: "grouping", shape: "grouping-frame", layer: "none" };
    case "association":
      return { kind: "association", shape: "connector", layer: "none" };
    default:
      return undefined;
  }
}

/**
 * Pinned neutral specimen (M1.4a): the paths and upper-left position both
 * hosts and the exported SVG must reproduce, in both themes.
 */
export const ARCHIMATE_M1_SPECIMEN = {
  componentIconPath: COMPONENT_ICON,
  componentIconSlot: ARCHIMATE_MARK_SLOT,
  componentIconSize: ARCHIMATE_MARK_SIZE,
  applicationHues: { ...ARCHIMATE_LAYER_HUES.application },
  groupingShape: "grouping-frame",
  associationShape: "connector",
} as const;

/**
 * ArchiMate 3.2 corner glyphs of the Sparx-faithful notation. They replace the
 * legacy marks of the same name for the scene painter only; every other icon
 * keeps the shared path.
 */
const ARCHIMATE_SPARX_ICON_OVERRIDES: Readonly<Record<string, string>> = {
  requirement: "M5 4h10l-4 8H1Z",
  constraint: "M5 4h2l-4 8H1Zm4 0h6l-4 8H5Z",
  principle: "M4 1.5h8q1 0 1 1v11q0 1-1 1H4q-1 0-1-1v-11q0-1 1-1ZM8 4.5V9m0 2.5h.1",
  resource: "M1.5 4h12v8h-12Zm12 2.5h1.5v3h-1.5M4.5 6v4m3-4v4m3-4v4",
  "course-of-action": "M9 5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0Zm2.5 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0ZM2 13c3 4 8 0 9-5m-4 2 4-2 1 4",
  plateau: "M8 3.5h6M5 8h6m-9 4.5h6",
  gap: "M13 8a5 5 0 1 0-10 0a5 5 0 1 0 10 0ZM1 6h14M1 10h14",
  "system-software": "M12 9a5 5 0 1 0-10 0a5 5 0 1 0 10 0ZM6 3.8a5 5 0 0 1 7.4 6.5",
};

/** Corner glyph path of the Sparx-faithful notation, in the 16 unit icon box. */
export function archimateSparxIconPath(icon: string): string | undefined {
  return Object.hasOwn(ARCHIMATE_SPARX_ICON_OVERRIDES, icon) ? ARCHIMATE_SPARX_ICON_OVERRIDES[icon] : sharedIcon(icon);
}
