/** The scene engine and both renderers share the same card/zone chrome. */
import type { EntityPresentation, OccurrenceRef } from "@sentropic/diagram-core";
import {
  anatomyCardGeometry,
  anatomyZoneGeometry,
  layoutCard, layoutZone, projectCardProps, projectZoneProps, lineBoxHeight, cardMeasureFromLines, zoneDescriptionOf, WRAP_TOLERANCE,
  CARD_GEOMETRY, type AlignPinned, type AnatomyPinned, type CardLineMeasure, type DepthPinned,
} from "../presentation/diagramCardModel.js";
import { DEFAULT_ALLOCATED_LINES, type HeaderMeasurement, type LineMeasurer, type LineLayout } from "./measure.js";

/** Allocation of a slot measured whole (owner 02/12: never shortened). */
const WHOLE = Number.MAX_SAFE_INTEGER;

export function measureSceneBox(
  presentation: (EntityPresentation & AnatomyPinned & AlignPinned & DepthPinned) | undefined, occurrence: OccurrenceRef,
  width: number | undefined, collapsed: boolean, measure: LineMeasurer, containerPadding?: number, completeText = false,
  /**
   * hf-narrow r7 L2b (design §2): measure the card with the phone anatomy — no
   * kicker line, no secondary line, a content-driven box height. The painter is
   * handed the same flag, so the box measured here is the box it draws.
   */
  narrowMobile = false,
  /**
   * hf-narrow L6d (design §1 budget, §2 anatomy): measure the zone with the
   * phone anatomy — its header retires the kicker line and the box shrinks by
   * it. The painter is handed the same flag (`projectZoneProps`), so the zone
   * measured here is the zone it draws.
   */
  narrowZone = false,
) {
  const zone = presentation?.form === "container" || presentation?.form === "legend";
  const measured = new Map<string, LineLayout>();
  const at = (text: string, role: Parameters<LineMeasurer>[0]["role"], availableWidth: number, allocatedLines = DEFAULT_ALLOCATED_LINES[role]) => {
    const key = JSON.stringify([text, role, availableWidth, allocatedLines]);
    let layout = measured.get(key);
    if (layout === undefined) {
      layout = measure({ text, role, availableWidth, allocatedLines, folded: collapsed });
      measured.set(key, layout);
    }
    return layout;
  };
  const adapter: CardLineMeasure = (text, role, availableWidth, allocatedLines) => {
    // Slot budgets keep the frozen default allocation; a complete slot
    // (owner 02/12: never shortened) asks for more and is measured whole.
    const measuredRole = zone && !collapsed && role === "body" ? "subtitle" : role;
    const layout = at(text, measuredRole, availableWidth, allocatedLines > DEFAULT_ALLOCATED_LINES[measuredRole] ? WHOLE : DEFAULT_ALLOCATED_LINES[measuredRole]);
    return { lines: layout.lines, tooWide: layout.width > availableWidth,
      lineWidths: layout.lines.map(() => layout.width) };
  };
  const cardMeasure = !zone || collapsed ? cardMeasureFromLines(measure, collapsed, adapter) : adapter;
  // Reserving an icon even when a host cannot resolve it is conservative.
  const resolveGlyph = () => ({ face: "" });
  const projected = zone
    ? projectZoneProps(presentation, { entityId: occurrence, collapsed, ...(width === undefined ? {} : { width }), ...(containerPadding === undefined ? {} : { containerPadding }), toggleLabel: "toggle", resolveGlyph, ...(narrowZone ? { narrowMobile: narrowZone } : {}) })
    : projectCardProps(presentation, { entityId: occurrence, resolveGlyph, narrowMobile });
  const props = projected.kind === "label" ? { entityId: occurrence, title: presentation?.text.title ?? "", body: [] } : projected.props;
  const layout = projected.kind === "zone"
    ? layoutZone({ ...projected.props, autoSize: true, completeText }, cardMeasure)
    // hf-narrow r7 L5 (design §1/§2): a paired phone card wraps inside the width
    // the pair plan afforded, the same width the painter hands it, so the box
    // measured here is the box drawn there. Wide cards keep their anatomy width.
    : layoutCard({ ...props, autoSize: true, completeText,
        ...(narrowMobile && width !== undefined ? { width } : {}) } as Parameters<typeof layoutCard>[0], cardMeasure);
  const card = "collapsed" in layout ? layout.card : layout;
  const effectiveCardGeometry = anatomyCardGeometry(card?.anatomyFallback ?? presentation?.anatomy);
  const zoneGeo = anatomyZoneGeometry(presentation?.anatomy);
  const header = "collapsed" in layout ? layout.header : undefined;
  const textWidth = card?.headerTextWidth ?? header!.headerTextWidth;
  // A container header (both states) is complete: its slots are measured
  // whole, exactly as the layout measured them, so the cache serves both.
  const complete = projected.kind === "zone";
  const headerLines = complete ? WHOLE : undefined;
  const headerWidth = complete ? textWidth + WRAP_TOLERANCE : textWidth;
  const rawKicker = presentation?.text.kicker === undefined ? undefined : at(presentation.text.kicker, "kicker", headerWidth, headerLines);
  const rawTitle = at(presentation?.text.title ?? "", "title", headerWidth, headerLines);
  const rawSubtitle = header === undefined || presentation?.text.subtitle === undefined ? undefined
    : at(presentation.text.subtitle, "subtitle", header.subtitleWidth + WRAP_TOLERANCE, WHOLE);
  // Owner 02/12 (DS-DEFECTS D1): a container description is its body/detail
  // text, wrapped across the frame (`descriptionWidth`) and never shortened.
  const descriptionText = header === undefined ? undefined : zoneDescriptionOf(presentation?.text);
  const rawDescription = header === undefined || descriptionText === undefined ? undefined
    : at(descriptionText, "subtitle", header.descriptionWidth + WRAP_TOLERANCE, WHOLE);
  const bounded = (raw: LineLayout | undefined, lines: readonly { text: string }[] | undefined, size: number): LineLayout | undefined =>
    raw === undefined ? undefined : { ...raw, lines: lines?.map(line => line.text) ?? [], height: (lines?.length ?? 0) * lineBoxHeight(size), overflow: false };
  const kicker = bounded(rawKicker, card?.kicker ?? header?.kicker, CARD_GEOMETRY.kicker.size);
  const title = bounded(rawTitle, card?.title ?? header?.title, CARD_GEOMETRY.title.size)!;
  const subtitle = bounded(rawSubtitle, header?.subtitle, CARD_GEOMETRY.body.size);
  const description = bounded(rawDescription, header?.description, CARD_GEOMETRY.body.size);
  const height = header === undefined
    ? projected.kind === "label" ? (kicker?.height ?? 0) + title.height : card!.headerBlockHeight
    : header.ruleY - zoneGeo.headerInset;
  const measuredHeader: HeaderMeasurement = {
    occurrence,
    ...(kicker === undefined ? {} : { kicker }), title,
    ...(subtitle === undefined ? {} : { subtitle }),
    ...(description === undefined ? {} : { description }), height,
    overflow: (kicker?.overflow ?? false) || title.overflow || (subtitle?.overflow ?? false) || (description?.overflow ?? false),
  };
  const footerReserve = header === undefined || header.footer.length === 0 ? 0
    : header.footer.length * lineBoxHeight(zoneGeo.footer.size)
      + zoneGeo.ruleHeight + 2 * zoneGeo.ruleMargin + zoneGeo.footerBottomInset;
  const innerWidth = layout.box.width - 2 * (containerPadding ?? zoneGeo.contentInsetInline);
  const footerWidth = card === undefined ? innerWidth
    : card.contentRight - effectiveCardGeometry.headerInset;
  const cardFooter: LineLayout | undefined = card !== undefined && card.footerLines.length > 1 ? {
    lines: card.footerLines.map(line => line.text),
    width: Math.max(...card.footerLines.map(line => measure({ text: line.text, role: "footer",
      availableWidth: footerWidth, allocatedLines: 1, folded: collapsed }).width)),
    height: card.footerLines.length * lineBoxHeight(effectiveCardGeometry.footer.size),
    overflow: card.diagnostics.some(diagnostic => diagnostic.slot === "footer" && diagnostic.reason === "truncated"),
  } : undefined;
  return { width: layout.box.width, height: layout.box.height, header: measuredHeader,
    bodyWidth: card?.bodyWidth ?? innerWidth,
    footerWidth, cardFooter, footerReserve, diagnostics: layout.diagnostics };
}
