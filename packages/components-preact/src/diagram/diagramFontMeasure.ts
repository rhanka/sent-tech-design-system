/** Browser-only font read; the layout/cache still own geometry. */
import { CARD_GEOMETRY, EDGE_LABEL_GEOMETRY, createCardMeasure,
  type CardLineMeasure } from './diagramCardModel.js';
import type { SceneModel } from '@sentropic/diagram-canvas/diagramSceneModel';

export function measureRenderedSceneFont(frame: HTMLElement, scene: SceneModel, _previous: CardLineMeasure): CardLineMeasure | undefined {
  const card = frame.querySelector<HTMLElement>('.st-diagramCard, .st-diagramZone--expanded');
  if (card === null) return undefined;
  const context = frame.ownerDocument.createElement('canvas').getContext('2d');
  if (context === null) return undefined;
  const root = getComputedStyle(card);
  const selectors = { kicker: '.st-diagramCard-kicker', title: '.st-diagramCard-title',
    body: '.st-diagramCard-line, .st-diagramZone-subtitle', footer: '.st-diagramCard-footer, .st-diagramZone-footer' };
  // A folded container can paint its title at 24px. Complete leaf titles
  // wrap at the card's base size before layout applies a smaller type size.
  const completeTitle = scene.nodes.some((node) => node.presentation?.completeTitle === true);
  const fonts = Object.fromEntries(Object.entries(selectors).map(([role, selector]) => {
    const element = frame.querySelector<HTMLElement>(selector);
    const geometry = CARD_GEOMETRY[role as keyof typeof selectors];
    if (element === null) return [role, {
      font: geometry.weight + ' ' + geometry.size + 'px ' + (root.fontFamily || 'Inter, system-ui, sans-serif'),
      spacing: role === 'kicker' ? 0.04 * geometry.size : 0,
    }];
    const style = getComputedStyle(element);
    const baseTitleSize = role === 'title' && completeTitle
      ? style.getPropertyValue('--st-component-diagramCard-titleFontSize').trim() || geometry.size + 'px'
      : undefined;
    const actualFont = baseTitleSize !== undefined && baseTitleSize !== style.fontSize
      ? (style.fontWeight || geometry.weight) + ' ' + baseTitleSize + ' ' + (style.fontFamily || root.fontFamily)
      : style.font;
    return [role, { font: actualFont || (style.fontWeight || geometry.weight) + ' ' +
      (style.fontSize || geometry.size + 'px') + ' ' + (style.fontFamily || root.fontFamily || 'Inter, system-ui, sans-serif'),
      spacing: parseFloat(style.letterSpacing) || (role === 'kicker' ? 0.04 * geometry.size : 0) }];
  })) as Record<keyof typeof selectors, { font: string; spacing: number }>;
  const widthOf = (text: string, role: keyof typeof selectors) => {
    const font = fonts[role];
    context.font = font.font;
    const normalized = role === 'kicker' ? text.toUpperCase() : text;
    return context.measureText(normalized).width + normalized.length * font.spacing + 2;
  };
  const version = 'computed-font:' + JSON.stringify(fonts) + ':' + Object.keys(fonts).map(role => widthOf('Mm09 É—', role as keyof typeof selectors)).join(',');
  const heights = Object.fromEntries(Object.keys(fonts).map(role => {
    context.font = fonts[role as keyof typeof selectors].font;
    const metrics = context.measureText('Mg');
    return [role, (metrics.fontBoundingBoxAscent ?? 0) + (metrics.fontBoundingBoxDescent ?? 0)];
  })) as Record<keyof typeof selectors, number>;
  const cardVersion = version + ':' + JSON.stringify(heights);
  if (!scene.r7Connectors || scene.processConnectors) {
    return createCardMeasure(widthOf, cardVersion, true, role => heights[role]);
  }
  const label = frame.querySelector<HTMLElement>('.st-diagramSceneFigure-edgeLabel, .st-diagramSceneFigure-legendLabel');
  const labelStyle = label === null ? undefined : getComputedStyle(label);
  // Layout scales this base measurement for the scene's label size. A folded
  // card's body can already be 18 px, so measuring it and scaling by 18/24
  // would shrink the connector text a second time.
  const labelFont = (labelStyle?.fontWeight || EDGE_LABEL_GEOMETRY.weight) + ' ' +
    EDGE_LABEL_GEOMETRY.size + 'px ' + (labelStyle?.fontFamily || root.fontFamily || 'Inter, system-ui, sans-serif');
  const labelSpacing = parseFloat(labelStyle?.letterSpacing ?? '') || 0;
  const labelWidth = (text: string) => {
    context.font = labelFont;
    return context.measureText(text).width + text.length * labelSpacing + 2;
  };
  const labelProbeWidth = labelWidth('Mm09 É—');
  const labelMetrics = context.measureText('Mg');
  const labelHeight = (labelMetrics.fontBoundingBoxAscent ?? 0) + (labelMetrics.fontBoundingBoxDescent ?? 0);
  const labelVersion = cardVersion + ':edge-label:' + JSON.stringify([labelFont, labelSpacing, labelProbeWidth, labelHeight]);
  const measured = createCardMeasure(widthOf, labelVersion, true, role => heights[role]);
  const measureLabel = createCardMeasure(labelWidth, labelVersion, true, () => labelHeight);
  // A14 uses the loaded face for ellipses even when line counts do not change.
  return Object.assign(measured, {
    edgeLabel: (text: string, width: number, lines: number) => measureLabel(text, 'body', width, lines),
  });
}
