import { escapeXml } from "./xmlEscape.js";

// The one fold-button rule text (BRIEF-BOUTON-2). Every selector requires the
// button's own marker attribute, so nothing matches a generic class, a BPMN
// marker or host content. The first rule carries the token remap that used to
// be an inline `style` attribute: on the button itself the ghost hover token
// resolves to the visible secondary-hover grey, and the focus ring to the
// interactive border, in themed and token-less hosts alike. Live hosts ship
// this text in their stylesheet (contracts/host.css); standalone serializers
// embed it once, only when a real fold button is painted. A test asserts the
// shipped stylesheet contains this text verbatim.
// Child combinators are safe here: this text is embedded raw by serializers
// and shipped as a file, never round-tripped through shape text escaping.
export const toggleStyle = `
[data-fold-button]{--st-component-control-hoverBackground:var(--st-component-button-secondaryHoverBackground,var(--st-semantic-action-secondaryHover,#e2e8f0));--st-component-iconButton-focusRing:var(--st-semantic-border-interactive,#2563eb)}
[data-fold-button][role="button"]{cursor:pointer;outline:none}
[data-fold-button][role="button"]:hover>rect:first-of-type{fill:var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle))}
[data-fold-button]:focus-visible>rect:first-of-type{stroke:var(--st-component-iconButton-focusRing, var(--st-semantic-border-interactive));stroke-width:2;vector-effect:non-scaling-stroke}
[data-fold-button]>rect:first-of-type{rx:var(--st-component-iconButton-radius, .375rem)}
[data-fold-button][role="button"]>rect.hit{fill:transparent;stroke:none;width:max(44px,44px / var(--st-diagram-zoom,var(--st-diagram-fit,1)));height:max(44px,44px / var(--st-diagram-zoom,var(--st-diagram-fit,1)));transform-box:fill-box;transform:translate(-50%,-50%)}
`;

/**
 * Lucide Minus/Plus path data (24x24 viewBox) shared by every toggle glyph.
 * Keep the `d: "..."` object-property form: the third-party-notice scanner
 * (`PATH_DATA_RE` in `scripts/generate-third-party-notices.mjs`) only
 * recognises `d="..."` and `d: "..."`, so a bare string constant is invisible
 * to it and the lucide notice would be dropped on regeneration.
 */
export const FOLD_TOGGLE_MINUS = { d: "M5 12h14" } as const;
export const FOLD_TOGGLE_PLUS = { d: "M12 5v14" } as const;
/** Rendered glyph size in card-local units. */
export const FOLD_TOGGLE_GLYPH_SIZE = 14;

/**
 * Promote inert engine fold glyphs to buttons, whatever order their
 * attributes are written in. This is the one promotion shared by the
 * decision-dossier renderer and the tests: a glyph group carrying
 * `data-toggle`, `data-fold-button`, `data-collapsed` and
 * `aria-hidden="true"` gains `role="button"`, `tabindex="0"` and
 * `aria-expanded` (the inverse of `data-collapsed`); every other
 * attribute is left untouched and non-fold groups are unchanged.
 */
export function promoteFoldToggle(svg: string): string {
  return svg.replace(/<g\b[^>]*\bdata-toggle="true"[^>]*>/g, (tag) => {
    if (!/\bdata-fold-button\b/.test(tag) || !/\baria-hidden="true"/.test(tag)) return tag;
    const collapsed = /\bdata-collapsed="(true|false)"/.exec(tag)?.[1];
    if (!collapsed) return tag;
    return tag.replace(/\baria-hidden="true"/, `role="button" tabindex="0" aria-expanded="${collapsed === "false"}"`);
  });
}

/** The +/- toggle glyph in its slot box (card-local coordinates). */
export function toggleGlyph(
  toggle: { collapsed: boolean; label: string },
  box: { x: number; y: number; size: number },
  fallback = "var(--st-semantic-text-primary)",
): string {
  const center = box.size / 2;
  // Lucide Minus / Plus (the DS glyphs), 14px at small button density.
  // Apply the 24×24 viewBox transform directly. ERD cards must remain
  // plain groups inside the scene's single SVG viewport.
  const size = FOLD_TOGGLE_GLYPH_SIZE;
  const inset = center - size / 2;
  const glyph = `<g transform="translate(${inset} ${inset}) scale(${size / 24})" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${FOLD_TOGGLE_MINUS.d}"/>${toggle.collapsed ? `<path d="${FOLD_TOGGLE_PLUS.d}"/>` : ""}</g>`;
  return `<g class="st-diagramCard-toggle" data-toggle="true" data-collapsed="${toggle.collapsed}" data-fold-button="" transform="translate(${box.x} ${box.y})" color="var(--st-component-iconButton-text, ${escapeXml(fallback)})" aria-hidden="true"><title>${escapeXml(toggle.label)}</title><rect width="${box.size}" height="${box.size}" fill="transparent"/>${glyph}<rect class="hit" x="${center}" y="${center}" fill="transparent"/></g>`;
}
