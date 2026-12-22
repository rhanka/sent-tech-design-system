import { useEffect, useId } from "preact/hooks";
import { resolveDirectDiagramTone } from "@sentropic/diagram-canvas/categoryTone";
import {
  anatomyZoneGeometry,
  defaultCardMeasure,
  layoutZone,
  resolveDiagramAlign,
  zoneCollapsedCardProps,
  zoneFullText,
  type CardLineMeasure,
  type DiagramZoneProps as DiagramZoneData,
  type ZoneDiagnostic,
} from "@sentropic/diagram-canvas/diagramCardModel";
import { css, defined } from "./diagram/css.js";
import { lineStyle } from "./diagram/DiagramCardHeader.js";
import { DiagramZoneHeader } from "./diagram/DiagramZoneHeader.js";
import { DiagramCard, SURFACE2_HOVER_VARS } from "./DiagramCard.js";
import type { ComponentChildren } from "./runtime.js";

export interface DiagramZoneProps extends DiagramZoneData {
  /** Text measurer, shared with the card and the pure renderer. */
  measure?: CardLineMeasure;
  /** Collapse/expand intent. The component owns no fold state: `collapsed` is a prop. */
  onToggle?: (event: { entityId: string; collapsed: boolean }) => void;
  /** Select intent: a click on the zone. */
  onSelect?: (event: { entityId: string }) => void;
  /** One call per diagnostic the layout raises. */
  onDiagnostic?: (diagnostic: ZoneDiagnostic) => void;
  /** Content of the expanded frame, positioned by the host. */
  children?: ComponentChildren;
}

const BORDER = "var(--st-component-diagramZone-borderWidth, 1.5px)";
const V2_HEADER_VARS =
  ";--st-component-diagramCard-iconSize:var(--st-component-diagramCardCompact-iconSize, 52px);--st-component-diagramCard-iconTextGap:var(--st-component-diagramCardCompact-iconTextGap, 4px);--st-component-diagramZone-headerInset:var(--st-component-diagramCardCompact-headerInset, 12px)";

/**
 * `DiagramZone` — the diagram card that contains other cards. Collapsed, it is
 * the atomic `DiagramCard`; expanded, it paints the frame, header, rules and
 * footer at the offsets of the shared zone layout. Port of the Svelte
 * `DiagramZone`: same DOM, class names and attributes.
 */
export function DiagramZone({ measure = defaultCardMeasure, onToggle, onSelect, onDiagnostic, children, ...rest }: DiagramZoneProps) {
  const zone = { autoSize: true, x: 0, y: 0, ...defined(rest) };
  const { entityId, collapsed, toggleLabel, anatomy, containerPadding, x, y, tone, proposed, title } = zone;
  const geometry = anatomyZoneGeometry(anatomy);
  // Like Svelte, which enumerates its zone props, `titlePriority` and
  // `preferAtomic` never reach `layoutZone` nor the collapsed card: the
  // truncation stays the Svelte one even when a host sets them.
  const { titlePriority: _titlePriority, preferAtomic: _preferAtomic, ...layoutZoneProps } = zone as typeof zone & { preferAtomic?: boolean };
  // Children geometry belongs to the host layout: no child specs here.
  const layout = layoutZone(layoutZoneProps, measure, []);
  const { header } = layout;
  const paint = zone.tonePaint ?? resolveDirectDiagramTone(tone);
  const surface = layout.surface ?? "surface1";
  const stampedDepth = zone.depth !== undefined || zone.depthParityStart !== undefined;
  const surfaceStyle = paint !== undefined
    ? `;background:${paint.zoneSurface ?? ""};border-color:${paint.zoneBorder ?? paint.border}`
    : stampedDepth
      ? `;background:var(--st-component-diagramZone-${surface}, var(--st-semantic-surface-${surface === "surface1" ? "raised" : "subtle"}))`
      : "";
  const overflowSlot = layout.diagnostics.find((diagnostic) => diagnostic.code === "zone-overflow" && diagnostic.reason !== "fallback-v1")?.slot;
  const unknownIcon = layout.diagnostics.some((diagnostic) => diagnostic.code === "zone-icon-unknown");
  const descriptionId = useId();

  const diagnosticsKey = JSON.stringify(layout.diagnostics);
  useEffect(() => {
    for (const diagnostic of layout.diagnostics) onDiagnostic?.(diagnostic);
  }, [entityId, diagnosticsKey]);

  // Layout coordinates start at the frame edge, absolute children at the
  // padding box: the border is subtracted once, here.
  const frameTop = (frameY: number) => `calc(${frameY - y}px - ${BORDER})`;
  const frameInset = (inset: number) => `calc(${inset}px - ${BORDER})`;
  const contentInset = frameInset(containerPadding ?? geometry.contentInsetInline);
  const ruleStyle = (ruleY: number) => css(`top:${frameTop(ruleY)};left:${frameInset(geometry.ruleInsetStart)};right:${frameInset(geometry.ruleInsetEnd)}`);
  const headerRightInset = anatomy === "v2" ? geometry.headerInset : containerPadding ?? geometry.contentInsetInline;
  const toggle = toggleLabel === undefined
    ? undefined
    : { collapsed, label: toggleLabel, onToggle: () => onToggle?.({ entityId, collapsed }) };
  const fullText = zoneFullText(zone);

  return (
    <div
      className="st-diagramZone-pos"
      style={css(`left:${x}px;top:${y}px`)}
      data-entity={entityId}
      data-collapsed={collapsed ? "true" : "false"}
      data-zone-overflow={overflowSlot}
      data-zone-icon-unknown={unknownIcon ? "" : undefined}
    >
      {collapsed ? (
        <DiagramCard {...zoneCollapsedCardProps(layoutZoneProps)} {...(toggle === undefined ? {} : { toggle })} measure={measure} {...(onSelect === undefined ? {} : { onSelect })} />
      ) : (
        <div
          className={`st-diagramZone st-diagramZone--expanded${resolveDiagramAlign(anatomy, zone.align) === "center" ? " st-diagramZone--center" : ""}${proposed === true ? " st-diagramZone--proposed" : ""}${anatomy === "v2" ? " st-diagramZone--v2" : ""}`}
          style={css(`width:${layout.box.width}px;height:${layout.box.height}px${surfaceStyle}`)}
          data-tone={tone}
          data-proposed={proposed === true ? "true" : undefined}
          role="group"
          title={fullText}
          aria-label={title}
          aria-describedby={descriptionId}
          onClick={() => onSelect?.({ entityId })}
        >
          <span id={descriptionId} hidden>{fullText}</span>
          {header === undefined ? null : (
            <div
              className="st-diagramZone-header"
              style={css(`top:${frameTop(y + geometry.headerInset)};left:${frameInset(geometry.headerInset)};right:${frameInset(headerRightInset)};height:${header.ruleY - geometry.headerRuleGap - y - geometry.headerInset}px${anatomy === "v2" ? V2_HEADER_VARS : ""}${stampedDepth && layout.surface === "surface2" ? SURFACE2_HOVER_VARS : ""}`)}
            >
              <DiagramZoneHeader
                kicker={header.kicker}
                title={header.title}
                subtitle={header.subtitle}
                description={header.description}
                iconName={layout.icon.name}
                iconGlyph={layout.icon.glyph}
                iconSize={header.iconBox?.size}
                headerInset={geometry.headerInset}
                headerRightInset={headerRightInset}
                headerTextWidth={header.headerTextWidth}
                headerBlockHeight={header.headerBlockHeight}
                subtitleWidth={header.subtitleWidth}
                descriptionWidth={header.descriptionWidth}
                toggle={toggle}
                toggleTopInset={geometry.toggleTopInset}
              />
            </div>
          )}
          {header === undefined ? null : <div className="st-diagramZone-rule" style={ruleStyle(header.ruleY)} aria-hidden="true" />}
          {header === undefined ? null : (
            <div className="st-diagramZone-content" style={css(`top:${frameTop(header.contentTop)};left:${contentInset};right:${contentInset};bottom:${frameInset(containerPadding ?? geometry.contentInsetBottom)}`)}>
              {children}
            </div>
          )}
          {header === undefined || header.footer.length === 0 || header.footerRuleY === undefined ? null : (
            <div className="st-diagramZone-footerRule" style={ruleStyle(header.footerRuleY)} aria-hidden="true" />
          )}
          {header === undefined || header.footer.length === 0 ? null : (
            <div className="st-diagramZone-footer" style={css(`left:${contentInset};right:${contentInset};bottom:var(--st-component-diagramZone-footerBottomInset, var(--st-component-diagramCard-footerBottomInset, 9.25px))`)}>
              {header.footer.map((line, index) => <span key={index} className="st-diagramZone-footerLine" style={lineStyle(line)}>{line.text}</span>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
