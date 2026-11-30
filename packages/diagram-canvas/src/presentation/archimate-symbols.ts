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
        iconPath: "M4.5 1.5H14.5V14.5H4.5Z M4.5 4.5H1.5V6.5H4.5 M4.5 9.5H1.5V11.5H4.5",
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
  componentIconPath: "M4.5 1.5H14.5V14.5H4.5Z M4.5 4.5H1.5V6.5H4.5 M4.5 9.5H1.5V11.5H4.5",
  componentIconSlot: ARCHIMATE_MARK_SLOT,
  componentIconSize: ARCHIMATE_MARK_SIZE,
  applicationHues: { ...ARCHIMATE_LAYER_HUES.application },
  groupingShape: "grouping-frame",
  associationShape: "connector",
} as const;
