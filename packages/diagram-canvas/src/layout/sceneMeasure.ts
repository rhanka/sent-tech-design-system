/** The scene engine and both renderers share the same card/zone chrome. */
import type { EntityPresentation, OccurrenceRef } from "@sentropic/diagram-core";
import {
  anatomyCardGeometry,
  anatomyZoneGeometry,
  layoutCard, layoutZone, projectCardProps, projectZoneProps, lineBoxHeight, cardMeasureFromLines,
  CARD_GEOMETRY, type AlignPinned, type AnatomyPinned, type CardLineMeasure, type DepthPinned,
} from "../presentation/diagramCardModel.js";
import { DEFAULT_ALLOCATED_LINES, type HeaderMeasurement, type LineMeasurer, type LineLayout } from "./measure.js";

export function measureSceneBox(
  presentation: (EntityPresentation & AnatomyPinned & AlignPinned & DepthPinned) | undefined, occurrence: OccurrenceRef,
  width: number, collapsed: boolean, measure: LineMeasurer, containerPadding?: number,
) {
  const zone = presentation?.form === "container" || presentation?.form === "legend";
  const measured = new Map<string, LineLayout>();
  const at = (text: string, role: Parameters<LineMeasurer>[0]["role"], availableWidth: number) => {
    const key = JSON.stringify([text, role, availableWidth]);
    let layout = measured.get(key);
    if (layout === undefined) {
      layout = measure({ text, role, availableWidth, allocatedLines: DEFAULT_ALLOCATED_LINES[role], folded: collapsed });
      measured.set(key, layout);
    }
    return layout;
  };
  const adapter: CardLineMeasure = (text, role, availableWidth) => {
    const layout = at(text, zone && !collapsed && role === "body" ? "subtitle" : role, availableWidth);
    return { lines: layout.lines, tooWide: layout.width > availableWidth,
      lineWidths: layout.lines.map(() => layout.width) };
  };
  const cardMeasure = !zone || collapsed ? cardMeasureFromLines(measure, collapsed, adapter) : adapter;
  // Reserving an icon even when a host cannot resolve it is conservative.
  const resolveGlyph = () => ({ face: "" });
  const projected = zone
    ? projectZoneProps(presentation, { entityId: occurrence, collapsed, width, ...(containerPadding === undefined ? {} : { containerPadding }), toggleLabel: "toggle", resolveGlyph })
    : projectCardProps(presentation, { entityId: occurrence, resolveGlyph });
  const props = projected.kind === "label" ? { entityId: occurrence, title: presentation?.text.title ?? "", body: [] } : projected.props;
  const layout = projected.kind === "zone"
    ? layoutZone({ ...projected.props, autoSize: true }, cardMeasure)
    : layoutCard({ ...props, autoSize: true } as Parameters<typeof layoutCard>[0], cardMeasure);
  const card = "collapsed" in layout ? layout.card : layout;
  const effectiveCardGeometry = anatomyCardGeometry(card?.anatomyFallback ?? presentation?.anatomy);
  const zoneGeo = anatomyZoneGeometry(presentation?.anatomy);
  const header = "collapsed" in layout ? layout.header : undefined;
  const textWidth = card?.headerTextWidth ?? header!.headerTextWidth;
  const rawKicker = presentation?.text.kicker === undefined ? undefined : at(presentation.text.kicker, "kicker", textWidth);
  const rawTitle = at(presentation?.text.title ?? "", "title", textWidth);
  const rawSubtitle = header === undefined || presentation?.text.subtitle === undefined ? undefined
    : at(presentation.text.subtitle, "subtitle", header.subtitleWidth);
  const bounded = (raw: LineLayout | undefined, lines: readonly { text: string }[] | undefined, size: number): LineLayout | undefined =>
    raw === undefined ? undefined : { ...raw, lines: lines?.map(line => line.text) ?? [], height: (lines?.length ?? 0) * lineBoxHeight(size), overflow: false };
  const kicker = bounded(rawKicker, card?.kicker ?? header?.kicker, CARD_GEOMETRY.kicker.size);
  const title = bounded(rawTitle, card?.title ?? header?.title, CARD_GEOMETRY.title.size)!;
  const subtitle = bounded(rawSubtitle, header?.subtitle, CARD_GEOMETRY.body.size);
  const blockHeight = Math.max(projected.kind === "label" || presentation?.icon === "none" ? 0 : effectiveCardGeometry.iconSize, (kicker?.height ?? 0) + title.height);
  const height = header === undefined ? blockHeight : blockHeight + zoneGeo.headerRuleGap
    + (subtitle === undefined || subtitle.lines.length === 0 ? 0 : zoneGeo.subtitleGap + subtitle.height);
  const measuredHeader: HeaderMeasurement = {
    occurrence,
    ...(kicker === undefined ? {} : { kicker }), title,
    ...(subtitle === undefined ? {} : { subtitle }), height,
    overflow: (kicker?.overflow ?? false) || title.overflow || (subtitle?.overflow ?? false),
  };
  const footerReserve = header === undefined || header.footer.length === 0 ? 0
    : header.footer.length * lineBoxHeight(zoneGeo.footer.size)
      + zoneGeo.ruleHeight + 2 * zoneGeo.ruleMargin + zoneGeo.footerBottomInset;
  const footerWidth = card === undefined ? width - 2 * (containerPadding ?? zoneGeo.contentInsetInline)
    : card.contentRight - effectiveCardGeometry.headerInset;
  const cardFooter: LineLayout | undefined = card?.footerLines.length === 2 ? {
    lines: card.footerLines.map(line => line.text),
    width: Math.max(...card.footerLines.map(line => measure({ text: line.text, role: "footer",
      availableWidth: footerWidth, allocatedLines: 1, folded: collapsed }).width)),
    height: card.footerLines.length * lineBoxHeight(effectiveCardGeometry.footer.size),
    overflow: card.diagnostics.some(diagnostic => diagnostic.slot === "footer" && diagnostic.reason === "truncated"),
  } : undefined;
  return { width: layout.box.width, height: layout.box.height, header: measuredHeader,
    bodyWidth: card?.bodyWidth ?? width - 2 * (containerPadding ?? zoneGeo.contentInsetInline),
    footerWidth, cardFooter, footerReserve, diagnostics: layout.diagnostics };
}
