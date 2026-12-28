/** Browser-only font read; the layout/cache still own geometry. */
import { CARD_GEOMETRY, EDGE_LABEL_GEOMETRY, createCardMeasure,
  type CardLineMeasure } from './diagramCardModel.js';
import type { SceneModel, ScenePresentation } from '@sentropic/diagram-canvas/diagramSceneModel';

// A planned title line has a fixed height. If the browser wraps it again
// after fonts load, it will paint over the next line. Retry only this case,
// once per font measurement, keeping the metrics of unaffected scenes.
export type BrowserCardMeasure = CardLineMeasure & {
  refitOverflowingTitle?: (frame: HTMLElement, scene: SceneModel) => BrowserCardMeasure | undefined;
};

function canRefitTitle(entry: ScenePresentation['entities'][string] | undefined) {
  return entry?.form === 'card' && entry.completeTitle !== false && !entry.fixedComponent
    && !entry.titlePriority && !entry.legacyFooterCaption;
}

function refitOverflowingTitle(frame: HTMLElement, scene: SceneModel): BrowserCardMeasure | undefined {
  for (const line of frame.querySelectorAll<HTMLElement>('[data-scene-kind="card"] .st-diagramCard-title')) {
    if (!line.clientWidth || (line.scrollHeight <= line.clientHeight + 1 && line.scrollWidth <= line.clientWidth + 1)) continue;
    const id = line.closest('[data-scene-occurrence]')?.getAttribute('data-scene-occurrence');
    const entry = scene.nodes.find(node => node.occurrence === id)?.presentation;
    if (!canRefitTitle(entry)) continue;
    return measureRenderedSceneFont(frame, scene, undefined, { overflow: line });
  }
}

export function measureRenderedSceneFont(frame: HTMLElement, scene: SceneModel, _previous?: CardLineMeasure,
  { overflow, prewarm }: { overflow?: HTMLElement; prewarm?: ScenePresentation | undefined } = {}): BrowserCardMeasure | undefined {
  const card = frame.querySelector<HTMLElement>('.st-diagramCard, .st-diagramZone--expanded');
  if (card === null) return undefined;
  const context = frame.ownerDocument.createElement('canvas').getContext('2d');
  if (context === null) return undefined;
  const root = getComputedStyle(card);
  const selectors = { kicker: '.st-diagramCard-kicker', title: '.st-diagramCard-title',
    body: '.st-diagramCard-line, .st-diagramZone-subtitle', footer: '.st-diagramCard-footer, .st-diagramZone-footer' };
  // A folded container can paint at 24px. Leaf layout starts at the
  // card's theme size and scales its own probes for smaller title retries.
  const leafTitle = overflow ?? (root.getPropertyValue('--st-diagramScene-measureLeafTitle').trim() === '1'
    ? frame.querySelector<HTMLElement>('[data-scene-kind="card"] .st-diagramCard-title')
    : null);
  const fonts = Object.fromEntries(Object.entries(selectors).map(([role, selector]) => {
    const element = (role === "title" ? leafTitle : null) ?? frame.querySelector<HTMLElement>(selector);
    const geometry = CARD_GEOMETRY[role as keyof typeof selectors];
    if (element === null) return [role, {
      font: geometry.weight + ' ' + geometry.size + 'px ' + (root.fontFamily || 'Inter, system-ui, sans-serif'),
      spacing: role === 'kicker' ? 0.04 * geometry.size : 0,
    }];
    const style = getComputedStyle(element);
    // A compact zone scales its title in layoutCard. A preset that can
    // expose refittable cards needs their base size before the first click.
    const baseTitleSize = role === 'title' && (leafTitle !== null ||
      (prewarm && element.style.fontSize !== '' && element.closest('[data-scene-kind="zone"]') !== null
        && Object.values(prewarm.entities).some(canRefitTitle)))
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
  const retry = leafTitle ? {} : { refitOverflowingTitle };
  if (!scene.r7Connectors || scene.processConnectors) {
    return Object.assign(createCardMeasure(widthOf, cardVersion, true, role => heights[role]), retry);
  }
  const label = frame.querySelector<HTMLElement>('.st-diagramSceneFigure-edgeLabel, .st-diagramSceneFigure-legendLabel');
  const labelStyle = label === null ? undefined : getComputedStyle(label);
  // Read the painted font, including overrides and overview enlargement.
  // The layout scales edge-label metrics from its reference size.
  const labelSize = parseFloat(labelStyle?.fontSize ?? '') || EDGE_LABEL_GEOMETRY.size;
  const referenceScale = EDGE_LABEL_GEOMETRY.size / labelSize;
  const labelFont = (labelStyle?.fontWeight || EDGE_LABEL_GEOMETRY.weight) + ' ' +
    labelSize + 'px ' + (labelStyle?.fontFamily || root.fontFamily || 'Inter, system-ui, sans-serif');
  const labelSpacing = parseFloat(labelStyle?.letterSpacing ?? '') || 0;
  const labelWidth = (text: string) => {
    context.font = labelFont;
    return (context.measureText(text).width + text.length * labelSpacing) * referenceScale + 2;
  };
  const labelProbeWidth = labelWidth('Mm09 É—');
  const labelMetrics = context.measureText('Mg');
  const labelHeight = ((labelMetrics.fontBoundingBoxAscent ?? 0) + (labelMetrics.fontBoundingBoxDescent ?? 0)) * referenceScale;
  const labelVersion = cardVersion + ':edge-label:' + JSON.stringify([labelFont, labelSpacing, labelProbeWidth, labelHeight]);
  const measured = createCardMeasure(widthOf, labelVersion, true, role => heights[role]);
  const measureLabel = createCardMeasure(labelWidth, labelVersion, true, () => labelHeight);
  // A14 uses the loaded face for ellipses even when line counts do not change.
  return Object.assign(measured, retry, {
    edgeLabel: (text: string, width: number, lines: number) => measureLabel(text, 'body', width, lines),
  });
}
