import { useEffect, useId } from "preact/hooks";
import { resolveDirectDiagramTone } from "@sentropic/diagram-canvas/categoryTone";
import {
  anatomyCardGeometry,
  cardFullText,
  defaultCardMeasure,
  layoutCard,
  resolveDiagramAlign,
  type CardDiagnostic,
  type CardLineMeasure,
  type DiagramCardProps as DiagramCardData,
} from "@sentropic/diagram-canvas/diagramCardModel";
import { css, defined } from "./diagram/css.js";
import { DiagramCardHeader, lineStyle } from "./diagram/DiagramCardHeader.js";

export interface DiagramCardProps extends DiagramCardData {
  /** Text measurer. Defaults to the deterministic greedy wrapper. */
  measure?: CardLineMeasure;
  /** Select intent: a click on the card. */
  onSelect?: (event: { entityId: string }) => void;
  /** One call per diagnostic the layout raises. */
  onDiagnostic?: (diagnostic: CardDiagnostic) => void;
}

const V2_VARS =
  ";--st-component-diagramCard-width:var(--st-component-diagramCardCompact-width, 352px);--st-component-diagramCard-padding:var(--st-component-diagramCardCompact-padding, 6px);--st-component-diagramCard-accentWidth:var(--st-component-diagramCardCompact-accentWidth, 6px);--st-component-diagramCard-iconSize:var(--st-component-diagramCardCompact-iconSize, 52px);--st-component-diagramCard-iconTextGap:var(--st-component-diagramCardCompact-iconTextGap, 4px)";
export const SURFACE2_HOVER_VARS =
  ";--st-component-control-hoverBackground:var(--st-component-button-secondaryHoverBackground, var(--st-semantic-action-secondaryHover, var(--st-semantic-border-subtle)));--st-component-iconButton-hoverBackground:var(--st-component-button-secondaryHoverBackground, var(--st-semantic-action-secondaryHover, var(--st-semantic-border-subtle)))";

/**
 * `DiagramCard` — the atomic diagram card, drawn from the shared card layout
 * (`layoutCard`), the same geometry the pure `renderCardSvg` consumes. Port of
 * the Svelte `DiagramCard`: same DOM, class names and attributes.
 */
export function DiagramCard({ measure = defaultCardMeasure, onSelect, onDiagnostic, ...rest }: DiagramCardProps) {
  const data: DiagramCardData = { autoSize: true, ...defined(rest) };
  const { entityId, tone, tonePaint, surface, surfaceTint, proposed, toggle, align, bodyMode, collapsed } = data;
  // The painted depth surface is not an input of the shared layout. Like
  // Svelte, which enumerates its layout props, `titlePriority` and
  // `preferAtomic` never reach `layoutCard`: the truncation stays the
  // Svelte one even when a host sets them.
  const { surface: _surface, surfaceTint: _surfaceTint, titlePriority: _titlePriority, preferAtomic: _preferAtomic, ...layoutData } = data;
  const layout = layoutCard(layoutData, measure);
  const anatomy = layout.anatomyFallback ?? data.anatomy;
  const geometry = anatomyCardGeometry(anatomy);
  const paint = tonePaint ?? resolveDirectDiagramTone(tone);
  const surfaceStyle = surface === undefined
    ? ""
    : `;--st-component-diagramCard-surface:var(--st-component-diagramZone-${surface}, var(--st-semantic-surface-${surface === "surface1" ? "raised" : "subtle"}))${surface === "surface2" ? SURFACE2_HOVER_VARS : ""}`;
  // One longhand per side: updating a `border-color` shorthand in an inline
  // style object would reset the accent of the left border.
  const toneStyle = paint === undefined
    ? ""
    : `;border-top-color:${paint.border};border-right-color:${paint.border};border-bottom-color:${paint.border};border-left-color:${paint.accent}${surfaceTint === true && surface === undefined && paint.zoneSurface !== undefined ? `;--st-component-diagramCard-surface:${paint.zoneSurface}` : ""}`;
  const widthStyle = layout.box.width === geometry.width ? "" : `;width:${layout.box.width}px`;
  const overflowSlot = layout.diagnostics.find((diagnostic) =>
    diagnostic.code === "card-overflow" && diagnostic.reason !== "fallback-v1" && diagnostic.reason !== "title-priority")?.slot;
  const unknownIcon = layout.diagnostics.some((diagnostic) => diagnostic.code === "card-icon-unknown");
  const fullText = cardFullText(data);
  const descriptionId = useId();

  const diagnosticsKey = JSON.stringify(layout.diagnostics);
  useEffect(() => {
    for (const diagnostic of layout.diagnostics) onDiagnostic?.(diagnostic);
  }, [entityId, diagnosticsKey]);

  return (
    <div
      className={`st-diagramCard${bodyMode === "subtitle" ? " st-diagramCard--subtitle" : ""}${resolveDiagramAlign(anatomy, align) === "center" ? " st-diagramCard--center" : ""}${proposed === true ? " st-diagramCard--proposed" : ""}${anatomy === "v2" ? " st-diagramCard--v2" : ""}`}
      data-entity={entityId}
      data-tone={tone}
      data-proposed={proposed === true ? "true" : undefined}
      style={css(`height:${layout.box.height}px${anatomy === "v2" ? V2_VARS : ""}${surfaceStyle}${toneStyle}${widthStyle}`)}
      data-card-overflow={overflowSlot}
      data-card-icon-unknown={unknownIcon ? "" : undefined}
      role="group"
      title={fullText}
      aria-label={fullText}
      aria-describedby={descriptionId}
      onClick={() => onSelect?.({ entityId })}
    >
      <span id={descriptionId} hidden>{fullText}</span>
      <DiagramCardHeader
        kicker={layout.kicker}
        title={layout.title}
        iconName={layout.icon.name}
        iconGlyph={layout.icon.glyph}
        iconSize={layout.iconBox?.size}
        headerTextWidth={layout.headerTextWidth}
        headerBlockHeight={layout.headerBlockHeight}
        toggle={toggle}
      />
      {collapsed ? null : <div className="st-diagramCard-gap" aria-hidden="true" />}
      {collapsed ? null : (
        <div className="st-diagramCard-body" style={css(`margin-left:${layout.bodyX - geometry.headerInset}px;width:${layout.bodyWidth}px`)}>
          {layout.body.map((line, index) => <span key={index} className={line.secondary ? "st-diagramCard-detail" : "st-diagramCard-line"} style={lineStyle(line, 24)}>{line.text}</span>)}
        </div>
      )}
      {collapsed ? null : (
        <div className="st-diagramCard-foot">
          {layout.ruleY === undefined ? null : <div className="st-diagramCard-rule" aria-hidden="true" />}
          {layout.footerLines.length === 0 ? null : (
            <div className="st-diagramCard-footer">
              {layout.footerLines.map((line, index) => <span key={index} className="st-diagramCard-footerLine" style={lineStyle(line, 24)}>{line.text}</span>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
