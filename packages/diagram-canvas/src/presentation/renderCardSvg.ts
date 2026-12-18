/**
 * `renderCardSvg` — pure atomic-card SVG renderer (DC-1).
 *
 * Plain TypeScript, no Svelte import. Ships on the
 * `@sentropic/design-system-svelte/diagram-render` subpath. Consumes the
 * same geometry source as the Svelte `DiagramCard`: the `diagramCard`
 * component tokens plus the `diagram-canvas` `measure.ts` constants, via
 * `./diagramCardModel.js` (shared projection + line layout).
 *
 * Exactly one rule element, drawn non-scaling (§5.4, DIF-07, DH-04); fixed
 * 460 × 200 box; square corners; footer pinned at 9.25. Long slots use
 * measured ellipses (owner A14); title/description retain the complete text
 * and informational diagnostics report the hidden length.
 */
import {
  anatomyCardGeometry,
  cardFullText,
  defaultCardMeasure,
  layoutCard,
  projectCardProps,
  type CardDiagnostic,
  type CardLayout,
  type CardLineMeasure,
  type CardPresentationInput,
  type DiagramCardProps,
  type DiagramGlyphPaths,
} from "./diagramCardModel.js";
import {
  resolveDirectDiagramTone,
  type DiagramTonePaint,
} from "./categoryTone.js";
import {
  DIAGRAM_GLYPH_BASE,
  getDiagramGlyph,
} from "./registry.js";
import { getProfilePainter, hasProfilePainter } from "./profilePainters.js";

export type {
  CardDiagnostic,
  CardLayout,
  CardLineMeasure,
  CardPresentationInput,
  DiagramCardProps,
  DiagramGlyphPaths,
};
export { projectCardProps };

function escapeXml(value: string): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const FONT_STACK = "var(--st-font-sans, system-ui, sans-serif)";

/**
 * ArchiMate standard mark at (x, y): only the standard silhouette in the
 * upper-left icon slot, never the decorative duotone diamond (owner Q6).
 * The stroke resolves the `--st-archimate-*` token with the base layer hue
 * as fallback, so unthemed hosts still paint the base hue (owner Q7).
 */
export function archimateMarkGroupFor(
  name: string,
  x: number,
  y: number,
  size: number,
): string {
  const mark = getProfilePainter("archimate").getArchimateGlyph(name);
  if (mark === undefined) return "";
  const scale = size / 64;
  const ink = name === "archimate-grouping"
    ? "var(--st-component-diagramCard-text, var(--st-semantic-text-primary))"
    : "var(--st-component-diagramIcon-faceStroke, var(--st-semantic-feedback-info))";
  const dash = mark.dashed === true ? ` stroke-dasharray="5 3"` : "";
  return `<g class="st-diagramCard-icon" data-diagram-icon="${escapeXml(name)}" data-archimate-mark="true" transform="translate(${x} ${y}) scale(${scale})" aria-hidden="true">` +
    `<path d="${escapeXml(mark.face)}" fill="var(--st-semantic-surface-raised)" stroke="${ink}" stroke-width="2" stroke-linejoin="round"${dash}/>` +
    (mark.line === undefined
      ? ""
      : `<path d="${escapeXml(mark.line)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`) +
    `</g>`;
}

/** Icon pictogram group at (x, y) in the caller's coordinate space. */
export function iconGroupFor(
  name: string,
  glyph: DiagramGlyphPaths | undefined,
  x: number,
  y: number,
  size: number,
): string {
  if (name.startsWith("archimate-") && hasProfilePainter("archimate") && getProfilePainter("archimate").isArchimateGlyphName(name)) {
    return archimateMarkGroupFor(name, x, y, size);
  }
  if (glyph === undefined) return "";
  const scale = size / 64;
  const lineStroke = glyph.darkLine === true
    ? "var(--st-component-diagramIcon-lineDarkStroke, var(--st-semantic-feedback-info))"
    : "var(--st-component-diagramIcon-lineStroke, var(--st-semantic-surface-raised))";
  return `<g class="st-diagramCard-icon" data-diagram-icon="${escapeXml(name)}" transform="translate(${x} ${y}) scale(${scale})" aria-hidden="true">` +
    `<path d="${DIAGRAM_GLYPH_BASE}" fill="var(--st-component-diagramIcon-baseFill, color-mix(in srgb, var(--st-semantic-feedback-info) 18%, var(--st-semantic-surface-raised)))"/>` +
    `<path d="${escapeXml(glyph.face)}" fill="var(--st-component-diagramIcon-faceFill, color-mix(in srgb, var(--st-semantic-feedback-info) 75%, var(--st-semantic-surface-raised)))" stroke="var(--st-component-diagramIcon-faceStroke, var(--st-semantic-feedback-info))" stroke-width="1.5" stroke-linejoin="round"/>` +
    (glyph.line === undefined
      ? ""
      : `<path d="${escapeXml(glyph.line)}" fill="none" stroke="${lineStroke}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`) +
    (glyph.text === undefined
      ? ""
      : `<text x="32" y="47" text-anchor="middle" fill="var(--st-component-diagramIcon-lineStroke, var(--st-semantic-surface-raised))" font-size="13" font-weight="750">${escapeXml(glyph.text)}</text>`) +
    `</g>`;
}

function textLines(
  lines: readonly { text: string; x: number; baseline: number; size: number; weight: number; anchor?: "start" | "middle" }[],
  className: string,
  fill: string,
  extra: string,
): string {
  return lines
    .map(
      (line) =>
        `<text class="${className}" x="${line.x}" y="${line.baseline}" text-anchor="${line.anchor === "middle" ? "middle" : "start"}" font-size="${line.size}" font-weight="${line.weight}" fill="${fill}"${extra}>${escapeXml(line.text)}</text>`,
    )
    .join("");
}

/**
 * Card-local content (border, accent bar, icon, slots, rule, footer,
 * toggle) with no `<svg>` root — shared by `renderCardSvg` (wrapped in a
 * standalone root) and `renderZoneSvg` (wrapped in a translated `<g>` for
 * the collapsed zone, §6.2: the zone IS the card).
 */
export function renderCardContent(
  props: DiagramCardProps,
  measure: CardLineMeasure = defaultCardMeasure,
): { readonly content: string; readonly layout: ReturnType<typeof layoutCard> } {
  const layout = layoutCard(props, measure);
  const g = { ...anatomyCardGeometry(layout.anatomyFallback ?? props.anatomy), width: layout.box.width, height: layout.box.height };
  const parts: string[] = [`<title>${escapeXml(cardFullText(props))}</title><desc>${escapeXml(cardFullText(props))}</desc>`];
  // Border, then the accent bar over the left stroke (border-left look).
  // A proposed card is always drawn dashed, independently of the tint
  // (owner criterion 5); the dash pattern is the kit's `4 5`.
  // Owner addendum 1: a folded zone keeps its depth background; leaf cards
  // keep the resting card surface.
  const surfaceFill =
    props.surface === undefined
      ? "var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised))"
      : `var(--st-component-diagramZone-${props.surface}, var(--st-semantic-surface-${props.surface === "surface1" ? "raised" : "subtle"}))`;
  const tonePaint: DiagramTonePaint | undefined =
    props.tonePaint !== undefined
      ? (props.tonePaint as DiagramTonePaint)
      : resolveDirectDiagramTone(props.tone);
  const borderStroke =
    tonePaint?.border ??
    "var(--st-component-diagramCard-border, var(--st-semantic-border-strong))";
  const accentFill =
    tonePaint?.accent ??
    "var(--st-component-diagramCard-border, var(--st-semantic-border-strong))";
  parts.push(
    `<rect x="1" y="1" width="${g.width - 2}" height="${g.height - 2}" fill="${surfaceFill}" stroke="${escapeXml(borderStroke)}" stroke-width="${g.borderWidth}"${props.proposed === true ? ` stroke-dasharray="var(--st-component-diagramCard-proposedDashArray, 4 5)"` : ""}/>`,
  );
  parts.push(
    `<rect x="0" y="0" width="${g.accentWidth}" height="${g.height}" fill="${escapeXml(accentFill)}"/>`,
  );
  if (layout.iconBox !== undefined) {
    parts.push(
      iconGroupFor(layout.icon.name, layout.icon.glyph, layout.iconBox.x, layout.iconBox.y, layout.iconBox.size),
    );
  }
  if (layout.kicker.length > 0) {
    parts.push(
      textLines(
        layout.kicker,
        "st-diagramCard-kicker",
        "var(--st-component-diagramCard-secondaryText, var(--st-semantic-text-secondary))",
        ` letter-spacing="0.04em" style="text-transform:uppercase"`,
      ),
    );
  }
  if (layout.title.length > 0) {
    parts.push(
      textLines(
        layout.title,
        "st-diagramCard-title",
        "var(--st-component-diagramCard-text, var(--st-semantic-text-primary))",
        "",
      ),
    );
  }
  if (layout.body.length > 0) {
    const secondary = layout.body.filter((line) => line.secondary);
    const primary = layout.body.filter((line) => !line.secondary);
    if (primary.length > 0) {
      parts.push(
        textLines(
          primary,
          "st-diagramCard-body",
          "var(--st-component-diagramCard-text, var(--st-semantic-text-primary))",
          "",
        ),
      );
    }
    if (secondary.length > 0) {
      parts.push(
        textLines(
          secondary,
          "st-diagramCard-detail",
          "var(--st-component-diagramCard-secondaryText, var(--st-semantic-text-secondary))",
          "",
        ),
      );
    }
  }
  if (layout.ruleY !== undefined) {
    parts.push(
      `<line class="st-diagramCard-rule" x1="${layout.ruleX1}" x2="${layout.ruleX2}" y1="${layout.ruleY}" y2="${layout.ruleY}" stroke="var(--st-component-diagramCard-rule, var(--st-semantic-border-subtle))" stroke-width="${g.ruleHeight}" vector-effect="non-scaling-stroke"/>`,
    );
  }
  if (layout.footerLines.length > 0) {
    parts.push(
      textLines(
        layout.footerLines,
        "st-diagramCard-footer",
        "var(--st-component-diagramCard-text, var(--st-semantic-text-primary))",
        "",
      ),
    );
  }
  if (layout.toggleBox !== undefined && props.toggle !== undefined) {
    parts.push(toggleGlyph(props.toggle, layout.toggleBox));
  }
  return { content: parts.join(""), layout };
}

// A live host promotes the glyph to a button and publishes camera zoom.
// Static SVG remains inert. A whole scene emits this stylesheet just once.
export const toggleStyle = `
.st-diagramCard-toggle[role="button"]{cursor:pointer;outline:none}
.st-diagramCard-toggle[role="button"]:hover>rect:first-of-type{fill:var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle))}
.st-diagramCard-toggle:focus-visible>rect:first-of-type{stroke:var(--st-component-iconButton-focusRing, var(--st-semantic-border-interactive));stroke-width:2;vector-effect:non-scaling-stroke}
.st-diagramCard-toggle>rect{rx:var(--st-component-iconButton-radius, .375rem)}
.st-diagramCard-toggle>rect.hit{fill:transparent;stroke:none;width:max(44px,44px / var(--st-diagram-zoom,var(--st-diagram-fit,1)));height:max(44px,44px / var(--st-diagram-zoom,var(--st-diagram-fit,1)));transform-box:fill-box;transform:translate(-50%,-50%)}
`;

/** The +/- toggle glyph in its slot box (card-local coordinates). */
export function toggleGlyph(
  toggle: { collapsed: boolean; label: string },
  box: { x: number; y: number; size: number },
): string {
  const center = box.size / 2;
  const arm = 7;
  const glyph = toggle.collapsed
    ? `<path d="M ${center - arm} ${center} H ${center + arm} M ${center} ${center - arm} V ${center + arm}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    : `<path d="M ${center - arm} ${center} H ${center + arm}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`;
  return `<g class="st-diagramCard-toggle" data-toggle="true" data-collapsed="${toggle.collapsed ? "true" : "false"}" transform="translate(${box.x} ${box.y})" color="var(--st-component-iconButton-text, var(--st-semantic-text-primary))" aria-hidden="true"><title>${escapeXml(toggle.label)}</title><rect width="${box.size}" height="${box.size}" fill="transparent"/>${glyph}<rect class="hit" x="${center}" y="${center}"/></g>`;
}

/** Content is always rendered (owner A11). The legacy refused variant remains for source compatibility. */
export type CardSvgResult =
  | {
      readonly kind: "rendered";
      readonly svg: string;
      readonly diagnostics: readonly CardDiagnostic[];
      readonly layout: CardLayout;
    }
  | {
      readonly kind: "refused";
      readonly diagnostics: readonly CardDiagnostic[];
      readonly layout: CardLayout;
    };

/**
 * Render one atomic card as a standalone SVG string. `measure` defaults to
 * the deterministic greedy wrapper; production hosts pass their measured
 * `LineMeasurer` adapter. Returns all content and any hard-cap diagnostics (owner A11).
 */
export function renderCardSvg(
  props: DiagramCardProps,
  measure: CardLineMeasure = defaultCardMeasure,
): CardSvgResult {
  const { content, layout } = renderCardContent(props, measure);
  const g = { ...anatomyCardGeometry(layout.anatomyFallback ?? props.anatomy), width: layout.box.width, height: layout.box.height };
  const overflowSlots = layout.diagnostics
    .filter((diagnostic) => diagnostic.code === "card-overflow" && diagnostic.reason !== "fallback-v1")
    .map((diagnostic) => diagnostic.slot);
  const unknownIcon = layout.diagnostics.some(
    (diagnostic) => diagnostic.code === "card-icon-unknown",
  );
  const firstOverflow = overflowSlots.length === 0 ? undefined : overflowSlots[0];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" class="st-diagramCard" data-entity="${escapeXml(props.entityId)}"${props.tone === undefined ? "" : ` data-tone="${escapeXml(props.tone)}"`}${props.proposed === true ? ' data-proposed="true"' : ""}${firstOverflow === undefined ? "" : ` data-card-overflow="${firstOverflow}"`}${unknownIcon ? ` data-card-icon-unknown=""` : ""} width="${g.width}" height="${g.height}" viewBox="0 0 ${g.width} ${g.height}" role="img" aria-label="${escapeXml(props.title)}" aria-description="${escapeXml(cardFullText(props))}" style="font-family:${FONT_STACK}">` +
    (props.toggle ? `<style>${toggleStyle}</style>` : "") + content +
    `</svg>`;
  return {
    kind: "rendered",
    svg,
    diagnostics: layout.diagnostics,
    layout,
  };
}

/**
 * Convenience: project an `EntityPresentation` then render it. Returns
 * `{ kind: "label" }` when the view carries no card presentation for the
 * entity — the host renders a simple label node and no card — and
 * `{ kind: "card", result }` otherwise, where `result` is the refused or
 * rendered `CardSvgResult`.
 */
export function renderCardSvgFromPresentation(
  presentation: CardPresentationInput | undefined,
  opts: { entityId: string; toggle?: DiagramCardProps["toggle"]; measure?: CardLineMeasure },
): { kind: "card"; result: CardSvgResult } | { kind: "label" } {
  const resolved = projectCardProps(presentation, {
    entityId: opts.entityId,
    ...(opts.toggle === undefined ? {} : { toggle: opts.toggle }),
    resolveGlyph: getDiagramGlyph,
  });
  if (resolved.kind !== "card") return { kind: "label" };
  return { kind: "card", result: renderCardSvg(resolved.props, opts.measure) };
}
