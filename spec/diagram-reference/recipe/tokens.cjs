// Token roles only (RECIPE §2). No colour literal lives here: every value
// is read from the built tokens package of the same commit.
const path = require('node:path');

const TOKENS = path.resolve(__dirname, '../../../packages/tokens/dist');
const lightT = require(path.join(TOKENS, 'index.js')); // { semantic, component, ... }
const darkCMod = require(path.join(TOKENS, 'component.dark.js')); // { componentDark }
const darkSMod = require(path.join(TOKENS, 'semantic.dark.js')); // { semanticDark }

const LAYERS = ['business', 'application', 'technology', 'motivation', 'strategy', 'implementation'];

function buildRoles(semantic, component, dark) {
  const ds = component.diagramScene;
  const am = component.diagramArchimate;
  const dc = component.diagramCard;
  const dz = component.diagramZone;
  const tone = component.diagramTone.primary;
  // Stop condition (§2): stale dist.
  if (ds === undefined || am === undefined) {
    throw new Error('tokens.cjs: component.diagramScene or component.diagramArchimate undefined (stale dist/)');
  }
  const roles = {};
  roles.page = semantic.surface.default;
  roles.text = semantic.text.primary;
  roles.textSecondary = semantic.text.secondary;
  roles.rule = semantic.border.subtle;
  roles['card.surface'] = dc.surface;
  roles['card.border'] = dc.border;
  roles['card.text'] = dc.text;
  roles['card.secondaryText'] = dc.secondaryText;
  roles['card.rule'] = dc.rule;
  roles['zone.surface1'] = dz.surface1;
  roles['zone.surface2'] = dz.surface2;
  roles['zone.border'] = dz.border;
  roles.link = ds.linkStroke;
  if (dark) {
    // SPEC F-4: label tokens are literals; dark uses the semantic values.
    roles['label.surface'] = semantic.surface.raised;
    roles['label.border'] = semantic.border.strong;
    roles['label.text'] = semantic.text.primary;
  } else {
    roles['label.surface'] = ds.labelSurface;
    roles['label.border'] = ds.labelBorder;
    roles['label.text'] = ds.labelText;
  }
  roles['status.new.fill'] = tone.zoneSurface;
  roles['status.new.accent'] = tone.accent;
  roles['status.third.fill'] =
    'color-mix(in srgb, ' + semantic.text.secondary + ' 20%, ' + dc.surface + ')';
  roles['status.third.border'] = semantic.text.secondary;
  for (const layer of LAYERS) {
    const cap = layer[0].toUpperCase() + layer.slice(1);
    roles['am.' + layer + '.fill'] = am[layer + 'Fill'];
    roles['am.' + layer + '.border'] = am[layer + 'Border'];
    roles['am.' + layer + '.text'] = am[layer + 'Text'];
    roles['am.' + layer + '.icon'] = am[layer + 'Icon'];
  }
  roles['am.grouping.fill'] = am.groupingFill;
  roles['am.grouping.tabFill'] = am.groupingTabFill;
  roles['am.grouping.border'] = am.groupingBorder;
  roles['am.grouping.text'] = am.groupingText;
  roles['am.junction.fill'] = am.junctionFill;
  roles['am.junction.border'] = am.junctionBorder;
  roles['bpmn.stroke'] = ds.flowStroke;
  roles['bpmn.fill'] = semantic.surface.subtle;
  roles['bpmn.laneBorder'] = semantic.border.strong;
  if (!dark) {
    roles['chart.increase'] = semantic.feedback.success;
    roles['chart.decrease'] = semantic.feedback.error;
    roles['chart.total'] = semantic.data.category1;
    for (let i = 1; i <= 8; i++) roles['chart.category' + i] = semantic.data['category' + i];
    roles['chart.grid'] = semantic.border.subtle;
    roles['chart.connector'] = semantic.border.strong;
  }
  const numbers = {
    linkStrokeWidth: parseFloat(ds.linkStrokeWidth),
    linkDashDashed: ds.linkDashDashed,
    linkDashDotted: ds.linkDashDotted,
    edgeCornerRadius: parseFloat(ds.edgeCornerRadius),
    edgeLabelFontSize: parseFloat(ds.edgeLabelFontSize),
    labelPadding: parseFloat(ds.labelPadding),
    card: {
      width: parseFloat(dc.width), height: parseFloat(dc.height),
      borderWidth: parseFloat(dc.borderWidth), accentWidth: parseFloat(dc.accentWidth),
      iconSize: parseFloat(dc.iconSize),
      kickerFontSize: parseFloat(dc.kickerFontSize), kickerFontWeight: dc.kickerFontWeight,
      titleFontSize: parseFloat(dc.titleFontSize), titleFontWeight: dc.titleFontWeight,
      bodyFontSize: parseFloat(dc.bodyFontSize), bodyFontWeight: dc.bodyFontWeight,
      footerFontSize: parseFloat(dc.footerFontSize), footerFontWeight: dc.footerFontWeight
    },
    zone: {
      borderWidth: parseFloat(dz.borderWidth),
      kickerFontSize: parseFloat(dc.kickerFontSize), kickerFontWeight: dc.kickerFontWeight,
      titleFontSize: parseFloat(dc.titleFontSize), titleFontWeight: dc.titleFontWeight,
      subtitleFontSize: parseFloat(dz.subtitleFontSize), subtitleFontWeight: dz.subtitleFontWeight,
      proposedDashArray: dz.proposedDashArray
    },
    archimate: {
      borderWidth: parseFloat(am.borderWidth),
      cornerRadiusBehaviour: parseFloat(am.cornerRadiusBehaviour),
      cornerRadiusService: parseFloat(am.cornerRadiusService),
      chamferMotivation: parseFloat(am.chamferMotivation),
      cubeDepth: parseFloat(am.cubeDepth),
      junctionDiameter: parseFloat(am.junctionDiameter),
      groupingDashArray: am.groupingDashArray,
      gapDashArray: am.gapDashArray
    }
  };
  return { roles, numbers };
}

// `measure` (§3) is a true-metric table from measure.cjs. It is attached here
// so every helper that sizes a slot reads numbers.measure; without it the
// helpers fall back to the widthOf estimate.
function loadRoles(theme, measure) {
  const built = theme === 'dark'
    ? buildRoles(darkSMod.semanticDark, darkCMod.componentDark, true)
    : buildRoles(lightT.semantic, lightT.component, false);
  if (measure) {
    built.numbers.measure = measure;
    built.roles._measure = measure;
  }
  return built;
}

module.exports = { loadRoles };
