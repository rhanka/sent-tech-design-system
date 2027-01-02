import { FOLD_TOGGLE_HOVER_FILL } from "./diagramCardModel.js";
import { escapeXml } from "./xmlEscape.js";

// A live host promotes the glyph to a button and publishes camera zoom.
// Static SVG remains inert. A whole scene emits this stylesheet just once.
// Descendant combinators only: shape serializers escape `>` in text content,
// and this stylesheet must survive that round-trip unchanged.
export const toggleStyle = `
.st-diagramCard-toggle[role="button"]{cursor:pointer;outline:none}
.st-diagramCard-toggle[role="button"]:hover rect:first-of-type{fill:${FOLD_TOGGLE_HOVER_FILL}}
.st-diagramCard-toggle:focus-visible rect:first-of-type{stroke:var(--st-component-iconButton-focusRing, var(--st-semantic-border-interactive,#2563eb));stroke-width:2;vector-effect:non-scaling-stroke}
.st-diagramCard-toggle rect{rx:var(--st-component-iconButton-radius, .375rem)}
.st-diagramCard-toggle[role="button"] rect.hit{fill:transparent;stroke:none;width:max(44px,44px / var(--st-diagram-zoom,var(--st-diagram-fit,1)));height:max(44px,44px / var(--st-diagram-zoom,var(--st-diagram-fit,1)));transform-box:fill-box;transform:translate(-50%,-50%)}
`;

/** Lucide Minus/Plus path data (24x24 viewBox) shared by every toggle glyph. */
export const FOLD_TOGGLE_MINUS_PATH = "M5 12h14";
export const FOLD_TOGGLE_PLUS_PATH = "M12 5v14";
/** Rendered glyph size in card-local units. */
export const FOLD_TOGGLE_GLYPH_SIZE = 14;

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
  const glyph = `<g transform="translate(${inset} ${inset}) scale(${size / 24})" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${FOLD_TOGGLE_MINUS_PATH}"/>${toggle.collapsed ? `<path d="${FOLD_TOGGLE_PLUS_PATH}"/>` : ""}</g>`;
  return `<g class="st-diagramCard-toggle" data-toggle="true" data-collapsed="${toggle.collapsed}" transform="translate(${box.x} ${box.y})" color="var(--st-component-iconButton-text, ${escapeXml(fallback)})" aria-hidden="true"><title>${escapeXml(toggle.label)}</title><rect width="${box.size}" height="${box.size}" fill="transparent"/>${glyph}<rect class="hit" x="${center}" y="${center}"/></g>`;
}
