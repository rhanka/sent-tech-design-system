import { escapeXml } from "./xmlEscape.js";

// A live host promotes the glyph to a button and publishes camera zoom.
// Static SVG remains inert. A whole scene emits this stylesheet just once.
export const toggleStyle = `
.st-diagramCard-toggle[role="button"]{cursor:pointer;outline:none}
.st-diagramCard-toggle[role="button"]:hover>rect:first-of-type{fill:var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle))}
.st-diagramCard-toggle:focus-visible>rect:first-of-type{stroke:var(--st-component-iconButton-focusRing, var(--st-semantic-border-interactive));stroke-width:2;vector-effect:non-scaling-stroke}
.st-diagramCard-toggle>rect{rx:var(--st-component-iconButton-radius, .375rem)}
.st-diagramCard-toggle[role="button"]>rect.hit{fill:transparent;stroke:none;width:max(44px,44px / var(--st-diagram-zoom,var(--st-diagram-fit,1)));height:max(44px,44px / var(--st-diagram-zoom,var(--st-diagram-fit,1)));transform-box:fill-box;transform:translate(-50%,-50%)}
`;

/** The +/- toggle glyph in its slot box (card-local coordinates). */
export function toggleGlyph(
  toggle: { collapsed: boolean; label: string },
  box: { x: number; y: number; size: number },
  fallback = "var(--st-semantic-text-primary)",
): string {
  const center = box.size / 2;
  const arm = 7;
  const glyph = toggle.collapsed
    ? `<path d="M ${center - arm} ${center} H ${center + arm} M ${center} ${center - arm} V ${center + arm}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    : `<path d="M ${center - arm} ${center} H ${center + arm}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`;
  return `<g class="st-diagramCard-toggle" data-toggle="true" data-collapsed="${toggle.collapsed ? "true" : "false"}" transform="translate(${box.x} ${box.y})" color="var(--st-component-iconButton-text, ${escapeXml(fallback)})" aria-hidden="true"><title>${escapeXml(toggle.label)}</title><rect width="${box.size}" height="${box.size}" fill="transparent"/>${glyph}<rect class="hit" x="${center}" y="${center}"/></g>`;
}
