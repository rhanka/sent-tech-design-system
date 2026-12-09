// ArchiMate primitives (RECIPE §7, SPEC §4). Concept visuals are never
// typed: shape, icon and layer come from `archimate2Notation` in the built
// diagram-core package; the mark path from `archimateTypeIconPath` in the
// built diagram-canvas package (SPEC §4 table is the cross-check).
const path = require('node:path');
const { rect, esc, widthOf } = require('./draw.cjs');
const { t } = require('./r7.cjs');

const CORE = path.resolve(__dirname, '../../../packages/diagram-core/dist/index.js');
const CANVAS_SYMBOLS = path.resolve(__dirname, '../../../packages/diagram-canvas/dist/presentation/archimate-symbols.js');
const core = require(CORE);
const symbols = require(CANVAS_SYMBOLS);
const ENTITY_TYPES = core.archimate2Notation.entityTypes;
const iconPath = symbols.archimateTypeIconPath;

// SPEC §4 cross-check: concept id -> [shape, layer]
const EXPECTED = {
  'business-actor': ['rect-square', 'business'],
  'business-role': ['rect-square', 'business'],
  'business-process': ['rect-rounded', 'business'],
  'application-service': ['rect-rounded', 'application'],
  'application-component': ['rect-square', 'application'],
  'application-interface': ['rect-square', 'application'],
  'application-function': ['rect-rounded', 'application'],
  'application-process': ['rect-rounded', 'application'],
  'data-object': ['rect-top-band', 'application'],
  'technology-service': ['rect-rounded', 'technology'],
  'node': ['box-3d', 'technology'],
  'artifact': ['rect-dogear', 'technology'],
  'driver': ['rect-chamfered', 'motivation'],
  'goal': ['rect-chamfered', 'motivation'],
  'requirement': ['rect-chamfered', 'motivation'],
  'capability': ['rect-rounded', 'strategy'],
  'work-package': ['rect-rounded', 'implementation'],
  'deliverable': ['rect-wave', 'implementation'],
  'plateau': ['rect-square', 'implementation'],
  'gap': ['rect-wave', 'implementation'],
  'grouping': ['frame-dashed-tab', 'grouping'],
  'junction': ['circle-junction', 'junction']
};

function resolveConcept(conceptId) {
  const e = ENTITY_TYPES[conceptId];
  if (!e) throw new Error('archimate.cjs: unknown concept ' + conceptId);
  let layer;
  if (typeof e.layerToken === 'string') layer = e.layerToken;
  else if (e.layerToken && e.layerToken.attribute === 'layer') layer = e.layerToken.default;
  else layer = null;
  const exp = EXPECTED[conceptId];
  if (exp && (exp[0] !== e.shape || (layer !== null && exp[1] !== layer))) {
    throw new Error('archimate.cjs: SPEC §4 cross-check mismatch for ' + conceptId +
      ': got [' + e.shape + ', ' + layer + '], expected [' + exp[0] + ', ' + exp[1] + ']');
  }
  return { shape: e.shape, icon: e.icon, layer };
}

// silhouette path for a w×h box at the origin (RECIPE §7)
function silhouette(shape, w, h, conceptId, stub) {
  const k = stub ? 0.5 : 1; // stub: halved constants (SPEC §8)
  const rBehaviour = 14 * k, rService = 18 * k;
  switch (shape) {
    case 'rect-square': return 'M0 0 H' + w + ' V' + h + ' H0 Z';
    case 'rect-rounded': {
      // RECIPE §7 / referential: one rounded rectangle, rx 14 (18 for a
      // service), every corner inside the w×h box. Clockwise from the
      // top-left tangent: the arc endpoints are absolute coordinates and
      // every sweep flag turns the outline the same way.
      const r = /service$/.test(conceptId || '') ? rService : rBehaviour;
      return 'M' + r + ' 0 H' + (w - r) +
        ' A' + r + ' ' + r + ' 0 0 1 ' + w + ' ' + r +
        ' V' + (h - r) +
        ' A' + r + ' ' + r + ' 0 0 1 ' + (w - r) + ' ' + h +
        ' H' + r +
        ' A' + r + ' ' + r + ' 0 0 1 0 ' + (h - r) +
        ' V' + r +
        ' A' + r + ' ' + r + ' 0 0 1 ' + r + ' 0 Z';
    }
    case 'rect-top-band': return 'M0 0 H' + w + ' V' + h + ' H0 Z M0 ' + (16 * k) + ' H' + w;
    case 'rect-dogear': {
      const c = 16 * k;
      return 'M0 0 H' + (w - c) + ' L' + w + ' ' + c + ' V' + h + ' H0 Z M' + (w - c) + ' 0 V' + c + ' H' + w;
    }
    case 'rect-chamfered': {
      const c = 10 * k;
      return 'M' + c + ' 0 H' + (w - c) + ' L' + w + ' ' + c + ' V' + (h - c) + ' L' + (w - c) + ' ' + h +
        ' H' + c + ' L0 ' + (h - c) + ' V' + c + ' Z';
    }
    case 'box-3d': {
      const d = 10 * k;
      return 'M0 ' + d + ' L' + d + ' 0 H' + w + ' V' + (h - d) + ' L' + (w - d) + ' ' + h + ' H0 Z' +
        ' M0 ' + d + ' H' + (w - d) + ' L' + w + ' 0 M' + (w - d) + ' ' + d + ' V' + h;
    }
    // RECIPE §7 rect-wave / SPEC §4 (F-21): one period, depth 12 (6 for a
    // stub), two quadratic arcs. Crest at .75w on h − 12, trough at .25w on the
    // box bottom h, mid-width crossing at h − 6, so the bounding box of the
    // outline is exactly w × h and the `S` port is (w/2, h − 6).
    case 'rect-wave': {
      const a = 12 * k;
      // A quadratic arc stays inside its control polygon and reaches the
      // control's level only at a parameter below 1. With the arc starting at
      // h − a/2 and ending at h − a, the trough touches the box bottom h when
      // the control sits at h + (a/2)·√2; any lower and the outline overshoots
      // h (a `h + a` control gives 201.71 on a 200 box), which would put the
      // painted bottom below the element box and pull the `S` port off the
      // outline.
      const t = a / 2 * Math.SQRT2;
      return 'M0 0 H' + w + ' V' + (h - a) +
        ' Q ' + (0.75 * w) + ' ' + (h - a * 1.5) + ', ' + (w / 2) + ' ' + (h - a / 2) +
        ' Q ' + (0.25 * w) + ' ' + (h + t) + ', 0 ' + (h - a) + ' Z';
    }
    case 'frame-dashed-tab': return 'M0 0 H' + w + ' V' + h + ' H0 Z';
    default: throw new Error('archimate.cjs: no silhouette for shape ' + shape);
  }
}

function silhouetteSvg(shape, x, y, w, h, fill, stroke, width, dash, conceptId, stub, id) {
  // Box and silhouette are recorded on the element so the build can check that
  // the painted silhouette is exactly the element box (§11, silhouette bbox).
  // `data-node` marks the element that paints the outline of a node (§11.14);
  // `data-outline` names the stroke whose width §11.20 measures, so a plate
  // without a stub still offers the element outline it is drawn with.
  const hook = (id ? ' data-node="' + esc(id) + '"' : '') + (stub ? ' data-outline="stub"' : ' data-outline="card"');
  return '<path class="am-silhouette" data-box="' + w + ' ' + h + '"' + hook +
    ' d="' + silhouette(shape, w, h, conceptId, stub) + '" transform="translate(' + x + ' ' + y + ')"' +
    ' fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + width + '"' +
    (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
}

// Text block of a 460×200 card (SPEC §4 anatomy + insets).
function cardTexts(x, y, shape, kickerFr, titleLines, bodyLines, textColor, slotShift) {
  const insetY = shape === 'rect-top-band' ? 16 : shape === 'box-3d' ? 10 : 0;
  const narrow = shape === 'box-3d' ? 10 : 0;
  let svg = t(x + 92, y + 30 + insetY, kickerFr.toUpperCase(), 22, { weight: 400, color: textColor, slot: 352 - narrow - slotShift, space: 0.88 });
  titleLines.forEach((line, i) => {
    svg += t(x + 92, y + 68.59 + insetY + i * 41.6, line, 32, { weight: 700, color: textColor, slot: 352 - narrow - slotShift });
  });
  const firstBody = 106.19 + (titleLines.length === 2 ? 41.59 : 0) + insetY;
  bodyLines.forEach((line, i) => {
    svg += t(x + 14, y + firstBody + i * 31.19, line, 24, { color: textColor, slot: 432 - narrow - slotShift });
  });
  return svg;
}

function markSvg(x, y, concept, roles) {
  if (!concept.icon) return '';
  const d = iconPath(concept.icon);
  if (d === undefined) throw new Error('archimate.cjs: no icon path for ' + concept.icon);
  return '<g transform="translate(' + (x + 16) + ' ' + (y + 8) + ') scale(4.375)">' +
    '<path d="' + d + '" fill="none" stroke="' + roles['am.' + concept.layer + '.icon'] +
    '" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></g>';
}

// 460×200 card. title/body are arrays of lines (authored breaks, SPEC §4).
// `id` names the node for the `data-node` hook and for the wave `S` port.
function amCard(x, y, conceptId, kickerFr, titleLines, bodyLines, roles, numbers, id) {
  const concept = resolveConcept(conceptId);
  const layer = concept.layer;
  const W = 460, H = 200;
  const dash = conceptId === 'gap' ? numbers.archimate.gapDashArray : null; // écart: dashed `6 4`
  let svg = silhouetteSvg(concept.shape, x, y, W, H,
    roles['am.' + layer + '.fill'], roles['am.' + layer + '.border'], numbers.archimate.borderWidth, dash, conceptId, false, id);
  svg += markSvg(x, y, concept, roles);
  svg += cardTexts(x, y, concept.shape, kickerFr, titleLines, bodyLines, roles['am.' + layer + '.text'], 0);
  return { svg, rect: { x, y, w: W, h: H, wave: concept.shape === 'rect-wave' } };
}

// Container (SPEC §6.1): same outline/fill at the given box; header as the
// top 144 of a card with one description line.
function amContainer(box, conceptId, kickerFr, title, bodyLine, roles, numbers, id) {
  const concept = resolveConcept(conceptId);
  const layer = concept.layer;
  let svg = silhouetteSvg(concept.shape, box.x, box.y, box.w, box.h,
    roles['am.' + layer + '.fill'], roles['am.' + layer + '.border'], numbers.archimate.borderWidth, null, conceptId, false, id);
  svg += markSvg(box.x, box.y, concept, roles);
  const insetY = concept.shape === 'rect-top-band' ? 16 : concept.shape === 'box-3d' ? 10 : 0;
  const narrow = concept.shape === 'box-3d' ? 10 : 0;
  svg += t(box.x + 92, box.y + 30 + insetY, kickerFr.toUpperCase(), 22, { weight: 400, color: roles['am.' + layer + '.text'], slot: box.w - 92 - 16 - narrow, space: 0.88 });
  svg += t(box.x + 92, box.y + 68.59 + insetY, title, 32, { weight: 700, color: roles['am.' + layer + '.text'], slot: box.w - 92 - 16 - narrow });
  svg += t(box.x + 14, box.y + 106.19 + insetY, bodyLine, 24, { color: roles['am.' + layer + '.text'], slot: box.w - 14 - 14 - narrow });
  return { svg, rect: { x: box.x, y: box.y, w: box.w, h: box.h } };
}

// Layer band (SPEC §4 "Layer band").
function band(box, title, subtitle, roles) {
  let svg = '<g data-node="band" data-band="">' + rect(box.x, box.y, box.w, box.h, roles['am.grouping.fill'], roles['am.grouping.border'], 0,
    'stroke-width="2" stroke-dasharray="' + '8 5' + '"');
  const kicker = 'COUCHE';
  // Tab width = widest header line + 32 (SPEC §4). Widths come from the true
  // metric table when available (§3), else from the widthOf estimate.
  const m = roles._measure;
  const w = (s, px, weight, space) => (m
    ? m.width(s, px, weight, space)
    : widthOf(s, px) * (weight === 700 ? 1.06 : 1) + (space || 0) * px * Array.from(s).length);
  const kw = w(kicker, 22, 400, 0.04);
  const tw = w(title, 32, 700, 0);
  const sw = w(subtitle, 24, 400, 0);
  const tabW = Math.ceil(Math.max(kw, tw, sw)) + 32;
  svg += rect(box.x, box.y, tabW, 128, roles['am.grouping.tabFill'], roles['am.grouping.border'], 0, 'stroke-width="2" data-tab="band"');
  svg += t(box.x + 16, box.y + 34, kicker, 22, { weight: 400, color: roles['am.grouping.text'], slot: tabW - 32, space: 0.88 });
  svg += t(box.x + 16, box.y + 72, title, 32, { weight: 700, color: roles['am.grouping.text'], slot: tabW - 32 });
  svg += t(box.x + 16, box.y + 108, subtitle, 24, { color: roles['am.grouping.text'], slot: tabW - 32 });
  svg += '</g>';
  return { svg, rect: { x: box.x, y: box.y, w: box.w, h: box.h }, tab: { x: box.x, y: box.y, w: tabW, h: 128 } };
}

// Junction Ø 20 (AM-8). kind: 'or' hollow, 'and' filled.
function junction(cx, cy, kind, roles, id) {
  const r = 10;
  const hook = id ? ' data-node="' + esc(id) + '"' : '';
  if (kind === 'or') {
    return { svg: '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"' + hook + ' fill="' + roles['am.junction.fill'] + '" stroke="' + roles['am.junction.border'] + '" stroke-width="2.5"/>', rect: { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r } };
  }
  return { svg: '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"' + hook + ' fill="' + roles['am.junction.border'] + '" stroke="' + roles['am.junction.border'] + '" stroke-width="2.5"/>', rect: { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r } };
}

// Specimen element 232×48 (SPEC §8).
function stub(x, y, conceptId, kickerFr, name, roles, id) {
  const concept = resolveConcept(conceptId);
  const layer = concept.layer;
  const W = 232, H = 48;
  const dash = conceptId === 'gap' ? '6 4' : null;
  const hook = id ? ' data-node="' + esc(id) + '"' : '';
  let svg;
  let tab = null;
  if (concept.shape === 'frame-dashed-tab') {
    // Grouping stub (SPEC §8, F-23): dashed 8 5 frame plus its tab at the
    // top-left corner. T = 16 + the true width of the kind label, rounded up;
    // the label sits inside the tab, the name under it.
    const m = roles._measure;
    const kw = m ? m.width(kickerFr.toUpperCase(), 11, 400, 0.04)
      : widthOf(kickerFr.toUpperCase(), 11) + 0.04 * 11 * Array.from(kickerFr).length;
    const T = Math.ceil(16 + kw);
    svg = '<g data-node="' + esc(id) + '">' + rect(x, y, W, H, roles['am.grouping.fill'], roles['am.grouping.border'], 0, 'stroke-width="2" stroke-dasharray="8 5" data-outline="stub"') +
      rect(x, y, T, 24, roles['am.grouping.tabFill'], roles['am.grouping.border'], 0, 'stroke-width="2" data-tab="stub"') + '</g>';
    tab = { x, y, w: T, h: 24, kind: 'stub' };
    svg += t(x + 8, y + 17, kickerFr.toUpperCase(), 11, { weight: 400, color: roles['am.' + layer + '.text'], slot: T - 16, space: 0.44 });
    svg += t(x + 8, y + 37, name, 13, { weight: 700, color: roles['am.' + layer + '.text'], slot: 216 });
    return { svg, rect: { x, y, w: W, h: H }, tab, kind: 'grouping' };
  }
  svg = silhouetteSvg(concept.shape, x, y, W, H,
    roles['am.' + layer + '.fill'], roles['am.' + layer + '.border'], 2, dash, conceptId, true, id);
  if (concept.icon) {
    const d = iconPath(concept.icon);
    if (d === undefined) throw new Error('archimate.cjs: no icon path for ' + concept.icon);
    svg += '<g transform="translate(' + (x + 8) + ' ' + (y + 6) + ')">' +
      '<path d="' + d + '" fill="none" stroke="' + roles['am.' + layer + '.icon'] +
      '" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></g>';
  }
  const insetY = concept.shape === 'rect-top-band' ? 6 : 0;
  svg += t(x + 30, y + 17 + insetY, kickerFr.toUpperCase(), 11, { weight: 400, color: roles['am.' + layer + '.text'], slot: 194, space: 0.44 });
  svg += t(x + 8, y + 37 + insetY, name, 13, { weight: 700, color: roles['am.' + layer + '.text'], slot: 216 });
  return { svg, rect: { x, y, w: W, h: H }, tab: null, kind: 'stub' };
}

// Compact pill 13 px, height 22 (L-5 / RECIPE §8) with the label.* roles.
// Geometry matches draw.cjs `pill`; the helper cannot take roles, so this
// local helper reproduces it (see report).
// Compact pill (SPEC §8, L-5): text 13 px, height 22. The nominal width is
// ceil(widthOf(s,13)) + 18; it grows to the true text width when that is
// larger, so the label never leaves its box (§3, §11.2).
function compactPill(cx, cy, s, roles) {
  const nominal = Math.ceil(widthOf(s, 13)) + 18;
  const m = roles && roles._measure;
  const w = m ? Math.max(nominal, Math.ceil(m.width(s, 13, 400, 0)) + 18) : nominal;
  return {
    svg: rect(cx - w / 2, cy - 11, w, 22, roles['label.surface'], roles['label.border'], 11, 'stroke-width="1"') +
      t(cx, cy + 4.5, s, 13, { anchor: 'middle', color: roles['label.text'], slot: w - 18 }),
    geom: { cx, cy, w, h: 22 }
  };
}

module.exports = { amCard, amContainer, band, junction, stub, compactPill, resolveConcept, silhouette };
