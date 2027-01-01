import { cardLineMeasurer, renderSceneSvg } from '@sentropic/diagram-canvas/diagram-render';
import { defaultCardMeasure, sceneCardMeasure } from '@sentropic/diagram-canvas/diagramCardModel';
import { shippedSceneBindings as bindings, shippedSceneRegistry as registry } from '@sentropic/diagram-canvas/diagramSceneModel';
import { measureRenderedSceneFont } from '../../packages/components-svelte/src/lib/diagramFontMeasure.ts';
import { governance } from '../../packages/elements/tests/diagram-baseline/docs-scenes.json';

// This is the original presentation used by wide-arrows. The docs page and
// the gallery both add completeTitle: false, masking changes to the default.
const entries = Object.entries(governance.presentation.entities);
const containers = entries.filter(([, entry]) => entry.form === 'container').map(([id]) => id);

export async function measureGovernance(font) {
  if (entries.some(([, entry]) => entry.completeTitle !== undefined)) throw new Error('Expected unpinned titles');
  const inter = new FontFace('Inter', 'url(data:font/woff2;base64,' + font + ')', { weight: '100 900' });
  document.fonts.add(await inter.load());
  await document.fonts.ready;
  const card = document.createElement('div');
  card.className = 'st-diagramCard';
  document.body.append(card);
  function browserMeasure(family) {
    card.style.fontFamily = family;
    // Compare with the original R7 card metrics, independent of label sizing.
    const measured = measureRenderedSceneFont(document.body, { r7Connectors: false });
    if (!measured) throw new Error('Font measurement unavailable for ' + family);
    return sceneCardMeasure(measured);
  }
  const measures = {
    wide: defaultCardMeasure,
    inter: browserMeasure('Inter, sans-serif'),
    system: browserMeasure('"DejaVu Sans", "Liberation Sans", Arial, sans-serif'),
    fallback: sceneCardMeasure(defaultCardMeasure),
  };
  const drawings = [];
  for (const [name, measure] of Object.entries(measures)) {
    const measureLines = cardLineMeasurer(measure);
    for (const targetWidth of [1440, 390, 320]) for (const folded of [false, true]) {
      const titles = [], cards = [];
      const { scene } = renderSceneSvg({
        ...governance, registry, bindings, measureLines, targetWidth, collapsed: folded ? containers : [],
      }, {
        windowHeight: targetWidth < 900 ? 844 : 900,
        onComponentLayout(node, layout) {
          titles.push([node.occurrence, layout.title ?? layout.card?.title ?? layout.header.title]);
          const card = layout.card ?? (layout.header ? undefined : layout);
          if (card) cards.push({
            entity: node.entity, width: card.box.width, height: card.box.height,
            kicker: card.kicker[0]?.size, title: card.title[0]?.size, body: card.body[0]?.size, footer: card.footerLines[0]?.size,
          });
        },
      });
      drawings.push({
        name, targetWidth, folded, titles, cards,
        boxes: scene.nodes.map(node => [node.occurrence, node.rect]),
        routes: scene.edges.map(edge => [edge.occurrence, edge.points]),
      });
    }
  }
  return drawings;
}
