// GitHub CI only. Keep this guard before build/server/driver imports and launch.
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.CI !== 'true'
    || !process.env.GITHUB_RUN_ID || !process.env.CHROME_BIN) {
  throw new Error('Diagram first paint runs only in GitHub CI with CHROME_BIN');
}

const { mkdir, writeFile, mkdtemp, rm } = await import('node:fs/promises');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');
const { buildHarness, root } = await import('./build.mjs');
const { viewportCases, expectedLegendAnchor, expectedLegendStyles, expectedVisibleCounts, foldTargets } = await import('./scenes.js');
const { segmentInterval, exposedSegments, sharedTrackCovers, categoryToneFindings, centredBodyFindings, centredContainerContentFindings, combinedLegendFindings, compactCardFindings, connectorFindings, headOverlapFindings, roundedElbowFindings, linkStrokeWidthFindings, legendFindings, verticalEconomyFindings } = await import('./geometry.mjs');
const { preview } = await import('vite');
const { default: puppeteer } = await import('puppeteer-core');
const assert = (await import('node:assert/strict')).default;

const artifacts = process.env.DIAGRAM_ARTIFACTS;
assert.ok(artifacts, 'DIAGRAM_ARTIFACTS is required');
await mkdir(artifacts, { recursive: true });
const work = await mkdtemp(join(tmpdir(), 'diagram-first-paint-'));
let server;
let browser;
let completed = 0;
const failures = [];
const parity = new Map();

// This function executes inside Chrome. Every geometric value comes from DOM
// layout, SVG paint or the computed transform, never layout-engine fixtures.
function measure() {
  const figure = document.querySelector('.st-diagramSceneFigure');
  const portrait = figure.dataset.layoutTarget === 'narrow';
  const frame = figure.querySelector('.st-diagramSceneFigure-viewport');
  const extent = figure.querySelector('.st-diagramSceneFigure-extent');
  const world = figure.querySelector('.st-diagramSceneFigure-world');
  const box = element => {
    const r = element.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  };
  const matrix = new DOMMatrixReadOnly(getComputedStyle(world).transform);
  const transform = [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f];
  const scale = Math.hypot(matrix.a, matrix.b);
  const layer = world.querySelector('.st-diagramSceneFigure-edges');
  const r7LinkLabel = '[data-scene-label][data-connector-mode="r7"]';
  const processConnectors = layer?.hasAttribute('data-process-connectors');
  const above = element => layer !== null
    && (layer.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const labels = [...figure.querySelectorAll('[data-scene-label],.st-diagramSceneFigure-label')]
    .map(element => {
      const style = getComputedStyle(element);
      return {
        id: element.dataset.sceneLabel ?? element.textContent,
        isEdgeLabel: element.hasAttribute('data-scene-label'),
        repaired: element.hasAttribute('data-repaired-label'),
        carrier: portrait ? element.dataset.sceneLabel : undefined,
        ...(!portrait && !processConnectors && element.matches(r7LinkLabel) ? {
          r7LinkLabel: true,
          opaquePill: above(element) && /^rgb\([^/]+\)$/.test(style.backgroundColor)
            && style.opacity === '1' && (parseFloat(style.borderTopLeftRadius) > 0
              || element.querySelector('.st-diagramSceneFigure-bundleHeader') !== null),
        } : {}),
        ...box(element),
      };
    });
  // Include actual text ink, which can overflow its allocated label/card box.
  const walker = document.createTreeWalker(world, NodeFilter.SHOW_TEXT);
  const paintsText = text => {
    for (let element = text.parentElement; element && element !== world; element = element.parentElement) {
      const style = getComputedStyle(element);
      // Numbered flows also carry clipped screen-reader descriptions and
      // transparent focus targets. Their ranges do not paint any text ink.
      if (style.display === 'none' || style.visibility === 'hidden'
        || style.opacity === '0' || style.clipPath === 'inset(50%)') return false;
    }
    return true;
  };
  let text;
  while ((text = walker.nextNode())) {
    if (!text.textContent.trim() || text.parentElement.closest('defs,title,desc,[hidden]') || !paintsText(text)) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    const edgeLabel = text.parentElement.closest('[data-scene-label]');
    const carrier = text.parentElement.closest('[data-flow-badge]')?.dataset.flowBadge
      ?? (portrait ? edgeLabel?.dataset.sceneLabel : undefined);
    const isEdgeLabel = edgeLabel !== null;
    const pill = text.parentElement.closest(r7LinkLabel)?.dataset.sceneLabel;
    for (const r of range.getClientRects()) labels.push({ id: text.textContent,
      left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height,
      isEdgeLabel,
      ...(pill === undefined ? {} : { pill }),
      ...(carrier === undefined ? {} : { carrier }) });
  }
  const parsePathPoints = d => {
    const tokens = (d ?? '').match(/[MLQ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
    const pts = [];
    let i = 0, cmd = '', curr;
    while (i < tokens.length) {
      const tok = tokens[i];
      if (/^[MLQ]$/i.test(tok)) { cmd = tok.toUpperCase(); i += 1; continue; }
      if (cmd === 'M' || cmd === 'L') {
        curr = { x: Number(tokens[i]), y: Number(tokens[i + 1]) }; i += 2;
        pts.push(curr);
        if (cmd === 'M') cmd = 'L';
      } else if (cmd === 'Q') {
        const cx = Number(tokens[i]), cy = Number(tokens[i + 1]);
        const ex = Number(tokens[i + 2]), ey = Number(tokens[i + 3]); i += 4;
        if (curr) pts.push({ x: 0.25 * curr.x + 0.5 * cx + 0.25 * ex, y: 0.25 * curr.y + 0.5 * cy + 0.25 * ey });
        curr = { x: ex, y: ey };
        pts.push(curr);
      } else break;
    }
    return pts;
  };
  const paths = [...figure.querySelectorAll('[data-scene-edge]')].map(element => {
    const style = getComputedStyle(element);
    const ctm = element.getScreenCTM();
    const nonScaling = style.vectorEffect === 'non-scaling-stroke';
    const strokeScale = nonScaling ? 1 : Math.hypot(ctm.a, ctm.b);
    const strokeWidthCss = parseFloat(style.strokeWidth);
    const stroke = strokeWidthCss * strokeScale / 2;
    const d = element.tagName.toLowerCase() === 'path' ? (element.getAttribute('d') ?? null) : null;
    const raw = d !== null
      ? parsePathPoints(d)
      : Array.from(element.points ?? [], point => ({ x: point.x, y: point.y }));
    const points = raw.map(point => {
      const p = new DOMPoint(point.x, point.y).matrixTransform(ctm);
      return { x: p.x, y: p.y };
    });
    let targetDock;
    const tipAttr = element.dataset.edgeTip;
    if (tipAttr) {
      const [tx, ty] = tipAttr.split(',').map(Number);
      if (Number.isFinite(tx) && Number.isFinite(ty)) {
        const tp = new DOMPoint(tx, ty).matrixTransform(ctm);
        targetDock = { x: tp.x, y: tp.y };
      }
    }
    const rawPullback = element.dataset.edgePullback;
    const pullbackWorld = rawPullback === undefined ? 0 : (Number(rawPullback) || 0);
    return {
      id: element.dataset.sceneEdge,
      combCarrier: element.dataset.combCarrier,
      d,
      nonScaling,
      stroke,
      strokeWidthCss,
      emphasis: element.dataset.edgeEmphasis ?? 'default',
      arrowhead: element.dataset.edgeArrowhead ?? 'arrow',
      flow: Boolean(element.dataset.flowStep || element.dataset.flowBundle),
      erd: false,
      points,
      ...(targetDock === undefined ? {} : { targetDock }),
      pullbackWorld,
    };
  });
  const leaders = [...figure.querySelectorAll('[data-scene-leader]')].map(element => {
    const matrix = element.getScreenCTM();
    const point = length => {
      const { x, y } = element.getPointAtLength(length).matrixTransform(matrix);
      return { x, y };
    };
    return { id: element.dataset.sceneLeader, start: point(0), end: point(element.getTotalLength()) };
  });
  const heads = [...figure.querySelectorAll('[data-connector-part="head"]')].map(element => {
    const r = box(element);
    return {
      id: element.dataset.headFor ?? element.getAttribute('data-head-for') ?? 'head',
      ...r,
    };
  });
  // Only a surface painted AFTER the connector layer hides a connector: no
  // layer of the scene sets a z-index, so document order is paint order.
  // Cards, collapsed zones and numbered badges follow the layer; an expanded
  // zone frame precedes it. A frame that followed it would hide every route
  // inside the zone, which the connector check below reports. Keep a
  // conservative opaque interior (excluding rounded corners), so hidden route
  // portions cannot cause a clearance failure against the text painted over them.
  // The connector layer is masked underneath zone footers and on-route labels.
  const group = layer?.querySelector('[data-scene-connectors]');
  const groupMatrix = group?.getScreenCTM();
  const cutouts = groupMatrix == null ? [] : [...layer.querySelectorAll('mask rect[data-scene-cutout]')].map(rect => {
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(name => Number(rect.getAttribute(name)));
    const a = new DOMPoint(x, y).matrixTransform(groupMatrix), b = new DOMPoint(x + width, y + height).matrixTransform(groupMatrix);
    return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
  });
  const surfaces = [...world.querySelectorAll('.st-diagramCard,.st-diagramZone,.st-diagramSceneFigure-flowBadge,.st-diagramSceneFigure-legend')].filter(above).flatMap(element => {
    const style = getComputedStyle(element);
    if (!/^rgb\([^/]+\)$/.test(style.backgroundColor) || style.opacity !== '1') return [];
    const r = box(element);
    const inset = Math.max(...['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius']
      .map(key => parseFloat(style[key]) || 0)) * scale;
    // Decompose every opaque rounded box into its exact union of two central
    // rectangles and four corner disks so flat sides occlude terminal legs while
    // curved corners remain unclipped.
    const radius = Math.min(inset, r.width / 2, r.height / 2);
    if (radius <= 0) return [r];
    return [
      { left: r.left + radius, top: r.top, right: r.right - radius, bottom: r.bottom },
      { left: r.left, top: r.top + radius, right: r.right, bottom: r.bottom - radius },
      ...[r.left + radius, r.right - radius].flatMap(x =>
        [r.top + radius, r.bottom - radius].map(y => ({ x, y, radius }))),
    ];
  });
  const occluders = [...surfaces, ...cutouts];
  const frameBox = box(frame);
  const scrollbars = [frame.offsetWidth - frame.clientWidth, frame.offsetHeight - frame.clientHeight];
  return { camera: window.__camera, architecture: window.__architecture, fitToWindow: figure.hasAttribute('data-fit-to-window'),
    portrait, scale, transform, world: box(world), frame: frameBox, scrollbars, leaders,
    viewport: { ...frameBox, right: frameBox.right - scrollbars[0], bottom: frameBox.bottom - scrollbars[1],
      width: frameBox.width - scrollbars[0], height: frameBox.height - scrollbars[1] },
    // The rendered extent includes all scene bounds and the two 1 px paint
    // insets. Recover the fit BEFORE the readability clamp from DOM geometry.
    content: box(extent),
    drawingHeight: parseFloat(extent.style.height),
    drawingWidth: parseFloat(extent.style.width),
    pageOverflowsX: document.documentElement.scrollWidth > window.innerWidth,
    overviewLabelSize: frame.style.getPropertyValue('--st-diagram-overview-edge-label-size'),
    overflow: [getComputedStyle(frame).overflowX, getComputedStyle(frame).overflowY],
    clearance: parseFloat(getComputedStyle(figure).getPropertyValue('--st-component-diagramScene-labelPadding')) * scale,
    refused: figure.dataset.sceneRefused ?? null,
    scroll: [frame.scrollWidth, frame.clientWidth, frame.scrollHeight, frame.clientHeight, frame.scrollLeft, frame.scrollTop],
    outerScroll: (() => { const el = figure.querySelector('.st-diagramSceneFigure-frame');
      return [el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight]; })(),
    nodes: [...figure.querySelectorAll('[data-scene-occurrence]')].map(element => ({
      id: element.dataset.sceneOccurrence,
      kind: element.dataset.sceneKind ?? null,
      ...box(element),
    })),
    cardSlots: [...figure.querySelectorAll('[data-scene-occurrence]')].flatMap(element => {
      const card = element.querySelector('.st-diagramCard');
      if (!card) return [];
      const headerText = card.querySelector('.st-diagramCardHeader-text');
      const bodyArea = card.querySelector('.st-diagramCard-body');
      return [{
        id: element.dataset.sceneOccurrence,
        card: box(card),
        headerText: headerText ? box(headerText) : null,
        bodyArea: bodyArea ? box(bodyArea) : null,
        titleLines: [...card.querySelectorAll('.st-diagramCard-title')].map(box),
        bodyLines: [...card.querySelectorAll('.st-diagramCard-line,.st-diagramCard-detail')].map(box),
      }];
    }),
    connectorLabels: [...figure.querySelectorAll('[data-scene-label]')].map(element => element.dataset.sceneLabel),
    r7LabelSizes: [...figure.querySelectorAll('[data-scene-label][data-connector-mode="r7"]')]
      .map(element => parseFloat(getComputedStyle(element).fontSize) * scale),
    legend: (() => {
      const el = figure.querySelector('[data-scene-legend]');
      if (!el) return null;
      return {
        id: 'legend',
        ...box(el),
        belowFrame: el.parentElement === figure && !frame.contains(el),
        anchor: el.dataset.legendAnchor ?? null,
        styles: [...el.querySelectorAll('[data-legend-style]')].map(row => row.dataset.legendStyle),
      };
    })(),
    authoredLegends: [...figure.querySelectorAll('[data-authored-legend]')].map(el => ({
      id: el.dataset.sceneOccurrence ?? 'authored-legend',
      ...box(el),
      styles: [...el.querySelectorAll('[data-legend-style]')].map(box),
      hasToggle: el.querySelector('button[aria-expanded]') !== null,
    })),
    legendKeySwatches: [...figure.querySelectorAll('[data-legend-key-swatch]')].map(box),
    tonePaint: {
      swatches: [...figure.querySelectorAll('[data-legend-key-swatch]')].map(el => ({
        backgroundColor: getComputedStyle(el).backgroundColor,
      })),
      cards: [...figure.querySelectorAll('.st-diagramCard[data-tone]')].map(el => {
        const s = getComputedStyle(el);
        return {
          id: el.dataset.entity ?? '',
          tone: el.dataset.tone ?? '',
          borderLeftColor: s.borderLeftColor,
          borderTopColor: s.borderTopColor,
        };
      }),
      zones: [...figure.querySelectorAll('.st-diagramZone--expanded[data-tone]')].map(el => {
        const s = getComputedStyle(el);
        return {
          id: el.dataset.entity ?? '',
          tone: el.dataset.tone ?? '',
          backgroundColor: s.backgroundColor,
          borderColor: s.borderTopColor || s.borderColor,
        };
      }),
    },
    relations: window.__relations ?? null,
    labels, paths, leaders, heads, occluders };
}

// Read each row using page scrolling only. Check actual text and swatch ink,
// including clipping inside the legend itself, and restore the page position.
function inspectPageLegend() {
  const figure = document.querySelector('.st-diagramSceneFigure');
  const frame = figure.querySelector('.st-diagramSceneFigure-frame');
  const legend = figure.querySelector(':scope > [data-scene-legend]');
  if (!legend) return ['legend must be a direct child of the figure'];
  const initial = [scrollX, scrollY];
  const failures = [];
  const px = 1 / 64;
  const visibleOptions = { opacityProperty: true, visibilityProperty: true };
  const covered = (rect, item) => {
    const inset = Math.min(1, rect.width / 4, rect.height / 4);
    return [rect.left + inset, rect.right - inset].some(x =>
      [rect.top + inset, rect.bottom - inset].some(y => !item.contains(document.elementFromPoint(x, y))));
  };
  const scroll = y => window.scrollTo({ top: y, left: initial[0], behavior: 'instant' });
  const page = document.scrollingElement;
  const positions = () => [legend.getBoundingClientRect(), frame.getBoundingClientRect()];
  try {
    const [key, drawing] = positions();
    if (key.top + px < drawing.bottom) failures.push('legend overlaps drawing frame');
    if (key.height <= 0 || key.left < -px || key.right > page.clientWidth + px ||
        key.top + scrollY < -px || key.bottom + scrollY > page.scrollHeight + px) {
      failures.push('legend box outside page scroll range');
    }
    const details = legend.querySelector('details');
    if (details && !details.open) failures.push('legend starts closed');
    const items = legend.querySelectorAll('.st-diagramSceneFigure-legendTitle, .st-diagramSceneFigure-legendItem');
    if (items.length < 2) failures.push('legend has no readable entries');
    for (const item of items) {
      if (!item.checkVisibility(visibleOptions)) {
        failures.push('invisible legend item: ' + item.textContent.trim());
      }
      const bounds = item.getBoundingClientRect();
      scroll(scrollY + bounds.top + (bounds.height - page.clientHeight) / 2);
      const ink = [];
      for (const swatch of item.querySelectorAll('svg')) {
        if (!swatch.checkVisibility(visibleOptions)) failures.push('invisible legend swatch: ' + item.textContent.trim());
        ink.push(swatch.getBoundingClientRect());
      }
      const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
      let textRects = 0;
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (!text.textContent.trim()) continue;
        const label = text.parentElement;
        if (!label.checkVisibility(visibleOptions)) failures.push('invisible legend text: ' + text.textContent);
        if (parseFloat(getComputedStyle(label).fontSize) < 16) {
          failures.push('legend text is smaller than 16 CSS px: ' + text.textContent);
        }
        const range = document.createRange();
        range.selectNodeContents(text);
        const rects = range.getClientRects();
        textRects += rects.length;
        ink.push(...rects);
      }
      const [visible] = positions();
      if (!textRects || ink.some(rect => rect.width <= 0 || rect.height <= 0 ||
          rect.left < Math.max(0, visible.left) - px || rect.right > Math.min(page.clientWidth, visible.right) + px ||
          rect.top < Math.max(0, visible.top) - px || rect.bottom > Math.min(page.clientHeight, visible.bottom) + px ||
          covered(rect, item))) {
        failures.push('clipped or covered legend item: ' + item.textContent.trim());
      }
    }
    return failures;
  } finally {
    window.scrollTo({ left: initial[0], top: initial[1], behavior: 'instant' });
  }
}

async function checkPageLegend(page, state, scene, viewportWidth) {
  if (viewportWidth <= 480 && (scene === 'architecture-folded' || scene === 'architecture-unfolded')) {
    assert.equal(state.legend?.anchor, 'bottom', 'phone architecture legend belongs below the frame');
  }
  if (state.legend?.anchor === 'bottom' && viewportWidth <= 480) {
    assert.equal(state.legend.belowFrame, true, 'phone legend is outside the camera');
    assert.deepEqual(await page.evaluate(inspectPageLegend), [], 'ordinary page scroll exposes the entire legend');
  }
}

async function checkPageLegendRejectsHiddenContent(page) {
  const legend = '.st-diagramSceneFigure > [data-scene-legend]';
  for (const [content, expected] of [
    [`${legend} { max-height: 35px !important; overflow: hidden !important }`, /^clipped or covered legend item:/],
    [`${legend} .st-diagramSceneFigure-legendLabel { opacity: 0 !important }`, /^invisible legend text:/],
    ['body::after { content: ""; position: fixed; inset: 0; z-index: 2147483647; background: white }', /^clipped or covered legend item:/],
  ]) {
    const style = await page.addStyleTag({ content });
    try {
      assert.ok((await page.evaluate(inspectPageLegend)).some(failure => expected.test(failure)), content);
    } finally {
      await style.evaluate(element => element.remove());
    }
  }
}

// Svelte mounts before the load event. The other frameworks are imported on
// demand and mount after it, so their first layout runs after load. This limit
// covers that mount and first layout, counted from load. The 2000 ms deadline in
// settle() then covers only what is left until the drawing is painted. Svelte's
// first layout runs before load, so neither limit covers it.
const MOUNT_LIMIT_MS = 5000;

async function open(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__mounted, { timeout: MOUNT_LIMIT_MS });
  } catch (cause) {
    if (cause?.name !== 'TimeoutError') throw cause;
    throw new Error(`mount: the figure did not mount within ${MOUNT_LIMIT_MS} ms after load`, { cause });
  }
}

async function settle(page) {
  await page.waitForFunction(() => window.__mounted && window.__camera
    && document.querySelector('[data-scene-occurrence]'), { timeout: 2000 });
  await page.evaluate(() => document.fonts.ready);
  // Observe stable painted geometry across frames, without ever fitting or
  // resizing the page. Do not wait for a passing assertion to hide bad state.
  await page.evaluate(async measureSource => {
    const snapshot = (0, eval)(`(${measureSource})`);
    let previous;
    let stable = 0;
    const deadline = performance.now() + 2000;
    while (performance.now() < deadline) {
      await new Promise(requestAnimationFrame);
      const state = JSON.stringify(snapshot());
      stable = state === previous ? stable + 1 : 0;
      previous = state;
      if (stable >= 3 && !document.querySelector('[aria-busy="true"]')) return;
    }
    throw new Error('Diagram geometry did not settle');
  }, measure.toString());
}

const epsilon = 1 / 64; // CSS layout precision, not a visual clearance allowance.

// Distance to the actual painted segment, including bends only where they
// occur. A polyline's combined bounding rectangle contains unpainted space.
function segmentDistance(box, a, b) {
  if (segmentInterval(box, a, b) !== undefined) return 0;
  const dx = b.x - a.x, dy = b.y - a.y;
  const pointToBox = p => Math.hypot(Math.max(box.left - p.x, 0, p.x - box.right),
    Math.max(box.top - p.y, 0, p.y - box.bottom));
  const pointToSegment = (x, y) => {
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
  };
  return Math.min(pointToBox(a), pointToBox(b),
    ...[box.left, box.right].flatMap(x => [box.top, box.bottom].map(y => pointToSegment(x, y))));
}

function equalGeometry(actual, expected, path = 'geometry') {
  if (typeof expected === 'number') {
    assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= epsilon,
      `${path}: ${actual} != ${expected} within ${epsilon} CSS px`);
  } else if (expected !== null && typeof expected === 'object') {
    assert.deepEqual(Object.keys(actual), Object.keys(expected), `${path} structure`);
    for (const key of Object.keys(expected)) equalGeometry(actual[key], expected[key], `${path}.${key}`);
  } else assert.equal(actual, expected, path);
}

function parityGeometry(state) {
  const bounds = ({ id, left, top, width, height }) => ({ id,
    x: (left - state.world.left) / state.scale, y: (top - state.world.top) / state.scale,
    width: width / state.scale, height: height / state.scale });
  return { camera: state.camera, scale: state.scale,
    viewport: { width: state.viewport.width, height: state.viewport.height },
    origin: { x: state.world.left - state.viewport.left, y: state.world.top - state.viewport.top },
    nodes: state.nodes.map(bounds), labels: state.labels.map(bounds),
    legend: state.legend === null ? null : { ...bounds(state.legend), anchor: state.legend.anchor, styles: state.legend.styles },
    edges: state.paths.map(path => ({ id: path.id, stroke: path.stroke / state.scale,
      points: path.points.map(point => ({ x: (point.x - state.world.left) / state.scale,
        y: (point.y - state.world.top) / state.scale })) })) };
}

function checkNarrowArchimate(state) {
  assert.equal(state.refused, null, 'scene must render');
  assert.equal(state.nodes.length, 9, 'all nine cards must render');
  const rows = new Map();
  for (const card of state.nodes) {
    rows.set(card.top, (rows.get(card.top) ?? 0) + 1);
    assert.ok(Math.abs(card.width / state.scale - 260) < 0.25, 'card keeps its authored width');
    assert.ok(Math.abs(card.height / state.scale - 146.25) < 0.25, 'card keeps its authored height');
  }
  assert.deepEqual([...rows.values()].sort(), [1, 2, 2, 2, 2], 'four two-card rows and one final card');
  assert.ok(Math.abs(state.viewport.height - state.drawingHeight) <= epsilon, 'viewport takes the drawing height');
  const expectedScale = Math.min(state.camera.maxZoom, state.scale * (state.viewport.width - 2) / (state.drawingWidth - 2));
  assert.ok(Math.abs(state.scale - expectedScale) <= 0.00101, 'first zoom fits the width');
  assert.equal(state.pageOverflowsX, false, 'no page overflow');
  assert.deepEqual(state.overflow, ['hidden', 'hidden'], 'no inner scroll on either axis');
  assert.equal(state.scroll[0], state.scroll[1], 'no horizontal overflow');
  assert.equal(state.scroll[2], state.scroll[3], 'no vertical overflow');
  assert.equal(state.camera.pans, false, 'no camera panning at fit');
  assert.equal(state.overviewLabelSize, '', 'edge labels scale with the drawing');
  assert.equal(state.connectorLabels.length, 9, 'all nine connector labels must render');
  for (const label of state.labels.filter(label => label.isEdgeLabel)) {
    assert.ok(label.left >= state.viewport.left - epsilon && label.right <= state.viewport.right + epsilon
      && label.top >= state.viewport.top - epsilon && label.bottom <= state.viewport.bottom + epsilon,
    `edge label ${label.id} is inside the drawing viewport`);
  }
}

function check(state, scene, viewportWidth) {
  if (scene === 'narrow-archimate') return checkNarrowArchimate(state);
  assert.equal(state.refused, null, 'scene must render');
  const counts = expectedVisibleCounts(scene);
  assert.ok(state.nodes.length >= counts.minNodes, `must render at least ${counts.minNodes} nodes`);
  assert.ok(state.frame.width > 0 && state.frame.height > 0, 'nonempty frame');
  assert.ok(Number.isFinite(state.camera.fitZoom), 'finite fit');
  assert.ok(state.scale > 0, 'positive display scale');
  const phone = state.architecture && viewportWidth <= 480;
  const floor = phone ? 0.45 : 0.30;
  if (phone || !state.fitToWindow) assert.ok(state.scale >= floor, `display scale ${state.scale} < ${floor}`);
  assert.ok(Number.isFinite(state.clearance) && state.clearance > 0, 'clearance token must resolve');
  if (counts.expectEdges || counts.expectLabels) {
    if (counts.expectEdges) assert.ok(state.paths.length > 0, 'scene must have connectors');
    if (counts.expectLabels) assert.ok(state.labels.length > 0, 'scene must have labels');
  } else if (scene === 'three-cards-compact') {
    // DE-1 compact-face gate: 352 × 154 cards, centred body centre within
    // 1/64 px of body-area centre, title and body inside slots at desktop
    // and phone widths.
    assert.deepEqual(compactCardFindings({ cardSlots: state.cardSlots, labels: state.labels,
      bodyText: 'First paint', expectedWidth: 352, expectedHeight: 154, scale: state.scale, epsilon, inkTolerance: 2 }), [], 'compact card anatomy');
  } else {
    // Owner card-body-centring: every card centres its single-line
    // `First paint` body ink horizontally in the frozen body box
    // (centre-x 232 card px) and drops the block by half the spare space
    // (ink inside [104, 172] card px vertically — never top- or
    // bottom-aligned; bodyArea [86, 190] midpoint 138).
    assert.deepEqual(centredBodyFindings({ nodes: state.nodes, labels: state.labels,
      text: 'First paint', bodyCx: 232, minTop: 104, maxBottom: 172, scale: state.scale, tolerance: 2 }), [], 'body centring');
  }
  const worldWidth = (state.content.width - 2) / state.scale;
  const worldHeight = (state.content.height - 2) / state.scale;
  const widthFit = (state.viewport.width - 2) / worldWidth;
  const unclampedFit = Math.min(widthFit, (state.viewport.height - 2) / worldHeight);
  assert.ok(Number.isFinite(unclampedFit) && unclampedFit > 0, 'finite geometric fit');
  const overflow = [state.content.width > state.viewport.width + 0.5,
    state.content.height > state.viewport.height + 0.5];
  if (overflow[0]) assert.ok(state.scrollbars[1] > 0, 'horizontal scrolling must exercise a visible classic scrollbar');
  const reachableRight = state.viewport.right + (state.overflow[0] === 'auto' ? state.scroll[0] - state.scroll[1] : 0);
  const reachableBottom = state.viewport.bottom + (state.overflow[1] === 'auto' ? state.scroll[2] - state.scroll[3] : 0);
  const legendOnPage = viewportWidth <= 480 && state.legend?.belowFrame && state.legend.anchor === 'bottom';
  // The camera can pan oversized cards. Only their painted portions can
  // overlap the page legend beyond the drawing viewport.
  const legendNodes = legendOnPage ? state.nodes.map(node => ({
    ...node, left: Math.max(node.left, state.viewport.left), right: Math.min(node.right, state.viewport.right),
    top: Math.max(node.top, state.viewport.top), bottom: Math.min(node.bottom, state.viewport.bottom),
  })).filter(node => node.left < node.right && node.top < node.bottom) : state.nodes;
  const drawing = [...state.nodes, ...state.labels, ...(state.legend === null || legendOnPage ? [] : [state.legend]), ...state.paths.flatMap(path => path.points.map(point => ({
    id: path.id, left: point.x - path.stroke, right: point.x + path.stroke,
    top: point.y - path.stroke, bottom: point.y + path.stroke,
  })))];
  for (const paint of drawing) {
    assert.ok(paint.left >= state.viewport.left - epsilon && paint.top >= state.viewport.top - epsilon
      && paint.right <= reachableRight + epsilon && paint.bottom <= reachableBottom + epsilon,
    `drawing clipped by viewport or visible scrollbar: ${paint.id}`);
  }
  assert.ok(state.outerScroll[0] <= state.outerScroll[1] && state.outerScroll[2] <= state.outerScroll[3],
    `outer frame overflows: ${state.outerScroll}`);
  if (state.portrait && (phone || !state.fitToWindow)) {
    if (widthFit >= floor) assert.equal(overflow[0], false, 'portrait framing fits the width at readable scale');
    if (overflow[0]) assert.equal(state.scale, floor, 'wide portrait content stops at the readability floor');
  } else if ((state.fitToWindow && !phone) || unclampedFit >= floor) {
    assert.deepEqual(overflow, [false, false], `feasible fit ${unclampedFit} must not scroll`);
  } else {
    assert.equal(state.scale, floor, 'infeasible fit must stop at the readability floor');
  }
  for (const [axis, index] of [['x', 0], ['y', 1]]) {
    assert.equal(state.scroll[index * 2] > state.scroll[index * 2 + 1], overflow[index],
      `${axis} scroll extent must match geometric overflow: ${state.scroll}`);
    assert.equal(state.overflow[index], overflow[index] ? 'auto' : 'hidden', `${axis} scrolling policy`);
  }
  assert.equal(state.camera.pans, overflow.some(Boolean), 'camera panning must match overflowing axes');
  assert.deepEqual(state.scroll.slice(4), [0, 0], 'fit starts at the scroll origin');
  const visiblePaths = state.paths.map(path => {
    assert.ok(path.points.length >= 2 && Number.isFinite(path.stroke), `measurable connector ${path.id}`);
    return { ...path, segments: path.points.slice(1).flatMap((point, i) =>
      exposedSegments(path.points[i], point, state.occluders, path.stroke)) };
  });
  // Every visible relation has a painted connector touching both boxes it
  // joins: a label never floats between two cards without its line.
  assert.deepEqual(connectorFindings({ paths: state.paths, labels: state.connectorLabels, nodes: state.nodes,
    occluders: state.occluders, relations: state.relations ?? undefined, tolerance: 1 }), [], 'connectors');
  if (state.portrait) {
    for (const label of state.labels.filter(label => label.id === label.carrier)) {
      const route = state.paths.find(path => path.id === label.carrier)?.points ?? [];
      const leader = state.leaders.find(path => path.id === label.carrier);
      const anchor = leader === undefined ? label : {
        left: leader.start.x - epsilon, right: leader.start.x + epsilon,
        top: leader.start.y - epsilon, bottom: leader.start.y + epsilon,
      };
      assert.ok(route.slice(1).some((point, i) => segmentInterval(anchor, route[i], point) !== undefined),
        `label ${label.id} must attach to its own connector`);
      if (leader !== undefined) {
        assert.ok(segmentDistance(label, leader.end, leader.end) <= epsilon,
          `leader must reach label ${label.id}`);
      }
    }
  }
  assert.deepEqual(combinedLegendFindings({ legend: state.legend, authoredLegends: state.authoredLegends,
    nodes: state.nodes, labels: state.labels, paths: state.paths }), [], 'combined legend count <= 1 and zero overlap');
  for (const authored of state.authoredLegends) {
    assert.equal(authored.hasToggle, false, `authored legend ${authored.id} must omit fold toggle`);
    assert.ok(authored.styles.length >= 2, `authored legend ${authored.id} must render combined link-style rows`);
    for (const row of authored.styles) {
      assert.ok(row.left >= authored.left - epsilon && row.right <= authored.right + epsilon
        && row.top >= authored.top - epsilon && row.bottom <= authored.bottom + epsilon,
      `authored legend ${authored.id} row overflows frame`);
    }
  }
  if (state.authoredLegends.length > 0) {
    assert.ok(state.legendKeySwatches.length >= 2, 'authored legend must paint legend-key swatches');
    for (const swatch of state.legendKeySwatches) {
      assert.ok(swatch.width > 0 && swatch.height > 0, 'legend-key swatch must have non-zero painted dimensions');
    }
  }
  if (scene.startsWith('r7-')) {
    assert.deepEqual(roundedElbowFindings({ paths: state.paths, maxRadius: 16 }), [], 'r7 rounded elbow radius cap');
    assert.deepEqual(linkStrokeWidthFindings({ paths: state.paths, emphasisWidth: 5 }), [], 'r7 link stroke widths');
    assert.deepEqual(headOverlapFindings({ heads: state.heads }), [], 'r7 arrowhead non-overlap');
    assert.ok(state.r7LabelSizes.length > 0, 'r7 edge labels must render');
    for (const size of state.r7LabelSizes) {
      assert.ok(size + epsilon >= 8, `r7 edge label renders at ${size} CSS px (< 8)`);
    }
    const expectedStyles = expectedLegendStyles(scene);
    assert.deepEqual(legendFindings({ legend: state.legend, nodes: legendNodes, expectedAnchor: expectedLegendAnchor(scene, viewportWidth) ?? 'right',
      ...(expectedStyles === null ? {} : { expectedStyles }) }), [], 'r7 link legend order and anchor');
    if (scene === 'r7-category-tone' || scene.startsWith('r7-category-tone--folded')) {
      assert.deepEqual(categoryToneFindings(state.tonePaint), [], 'r7 category tones match legend swatches');
    }
  }
  if (scene.startsWith('h2-')) {
    assert.deepEqual(verticalEconomyFindings({ nodes: state.nodes, scale: state.scale, maxVerticalGap: 144 }),
      [], 'h2 vertical economy: no empty vertical band gap > 144 px');
    const expectedStyles = expectedLegendStyles(scene);
    const expectedAnchor = expectedLegendAnchor(scene, viewportWidth);
    if (expectedStyles !== null) {
      assert.deepEqual(roundedElbowFindings({ paths: state.paths, maxRadius: 16 }), [], 'h2 rounded elbow radius cap');
      assert.deepEqual(linkStrokeWidthFindings({ paths: state.paths, emphasisWidth: 5 }), [], 'h2 link stroke widths');
      assert.deepEqual(headOverlapFindings({ heads: state.heads }), [], 'h2 arrowhead non-overlap');
      assert.deepEqual(legendFindings({ legend: state.legend, nodes: legendNodes, expectedAnchor: expectedAnchor ?? 'right', expectedStyles }),
        [], 'h2 link legend order and anchor');
    }
    if (scene === 'h2-stacked-zones' || scene.startsWith('h2-stacked-zones--folded')) {
      const nodeById = new Map(state.nodes.map(n => [n.id, n]));
      const expectedChildren = [
        ['occurrence:e.zone-one', ['occurrence:e.c1']],
        ['occurrence:e.zone-two', ['occurrence:e.c2', 'occurrence:e.c3']],
        ['occurrence:e.zone-three', ['occurrence:e.c4', 'occurrence:e.c5', 'occurrence:e.c6']],
        ['occurrence:e.sub-narrow', ['occurrence:e.s1']],
      ];
      const zones = expectedChildren.flatMap(([zoneId, childIds]) => {
        const zoneNode = nodeById.get(zoneId);
        const children = childIds.map(id => nodeById.get(id)).filter(Boolean);
        if (!zoneNode || zoneNode.kind !== 'zone' || children.length === 0) return [];
        return [{ ...zoneNode, children }];
      });
      assert.deepEqual(centredContainerContentFindings({ zones, tolerance: 1 }), [], 'widened stacked zones centring');
    }
    if (scene === 'h2-aspect-16-9') {
      // Measure actual painted drawing bounds rather than `.st-diagramSceneFigure-extent`,
      // which carries `min-width: 100%; min-height: 100%` and includes centering margin.
      const left = Math.min(...drawing.map(p => p.left));
      const right = Math.max(...drawing.map(p => p.right));
      const top = Math.min(...drawing.map(p => p.top));
      const bottom = Math.max(...drawing.map(p => p.bottom));
      const ratio = (right - left) / (bottom - top);
      // DE3-L6a1 Rule V-1: zero empty vertical sigmaBands slack (Node: ~1.8201; Chrome DOM text metrics: ~1.8534;
      // pinned <= 1.05x consistently with reference-gates.test.ts).
      assert.ok(ratio >= (16 / 9) * 0.98 && ratio <= (16 / 9) * 1.05,
        `h2-aspect-16-9 nominal ratio ${ratio.toFixed(4)} outside expected [1.742, 1.867] range without sigmaBands`);
    }
  }
  // Label placement reserves the non-scaling stroke in world units at 0.45.
  // Below that scale the actual stroke uses more of the projected clearance.
  const strokeReserveScale = Math.min(1, state.scale / 0.45);
  const pills = new Map(state.labels.filter(label => label.r7LinkLabel).map(label => [label.id, label]));
  const leaders = new Map(state.leaders.map(leader => [leader.id, leader]));
  const centres = new Map();
  for (const [id, pill] of pills) {
    const own = visiblePaths.find(path => path.id === id);
    assert.ok(own && pill.opaquePill, `label ${id} must paint an opaque pill above its connector`);
    const leader = leaders.get(id);
    if (leader !== undefined) {
      const { x, y } = leader.start;
      assert.ok(own.segments.some(([a, b]) =>
        segmentDistance({ left: x, right: x, top: y, bottom: y }, a, b) <= epsilon),
      `label ${id} leader must start on its own visible connector`);
      assert.ok(segmentDistance(pill, leader.end, leader.end) <= epsilon, `label ${id} leader must reach its pill`);
      continue;
    }
    const x = (pill.left + pill.right) / 2, y = (pill.top + pill.bottom) / 2;
    assert.ok(own.segments.some(([a, b]) => {
      if (a.x !== b.x && a.y !== b.y) return false;
      if (!pill.repaired) return segmentDistance({ left: x, right: x, top: y, bottom: y }, a, b) <= epsilon;
      const interval = segmentInterval(pill, a, b);
      if (!interval) return false;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      return Math.min(interval[0], 1 - interval[1]) * length + epsilon >= state.clearance;
    }), `label ${id} must sit on a straight visible run of its connector`);
    centres.set(id, own);
  }
  for (const label of state.labels) {
    assert.ok(label.left >= state.frame.left - epsilon && label.top >= state.frame.top - epsilon
      && label.right <= state.frame.left + state.scroll[0] + epsilon
      && label.bottom <= state.frame.top + state.scroll[2] + epsilon,
    `label unreachable within scroll extent: ${label.id}`);
    const pill = pills.get(label.pill ?? label.id);
    const own = pill === undefined ? undefined : centres.get(pill.id);
    for (const path of visiblePaths) {
      // Badges, portrait labels and verified on-route pills can cover their own carrier.
      if (label.carrier === path.id || own === path) continue;
      const strokeShortfall = path.nonScaling ? path.stroke * (1 - strokeReserveScale) : 0;
      const minimumGap = Math.max(0, state.clearance - strokeShortfall);
      for (const [a, b] of path.segments) {
        const distance = segmentDistance(label, a, b) - path.stroke;
        if (distance + epsilon < minimumGap && own?.combCarrier !== undefined
          && own.combCarrier === path.combCarrier) {
          const reach = minimumGap + path.stroke;
          // The comb can cover a coincident piece of its shared track. A
          // distinct branch still has to clear the capsule and the text.
          if (sharedTrackCovers({ left: label.left - reach, top: label.top - reach,
            right: label.right + reach, bottom: label.bottom + reach }, a, b, own.segments, epsilon)) continue;
        }
        assert.ok(distance + epsilon >= minimumGap,
          `label ${label.id} clearance ${distance} < ${minimumGap} at connector ${path.id}`);
      }
    }
  }
}

try {
  await buildHarness(join(work, 'dist'));
  server = await preview({ configFile: false, envFile: false, root,
    build: { outDir: join(work, 'dist') }, preview: { host: '127.0.0.1', port: 0 } });
  const address = server.httpServer.address();
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, headless: true,
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  for (const framework of ['svelte', 'vue']) {
    for (const { viewport, scenes } of viewportCases) {
      for (const scene of scenes) {
        const name = `${framework}-${scene}-${viewport.width}x${viewport.height}`;
        const page = await browser.newPage();
        const errors = [];
        const consoleMessages = [];
        page.on('pageerror', error => errors.push(String(error)));
        page.on('console', message => consoleMessages.push(`[${message.type()}] ${message.text()}`));
        let initial;
        let after;
        try {
          await page.setViewport({ ...viewport, deviceScaleFactor: 1 });
          await open(page, `http://127.0.0.1:${address.port}/?framework=${framework}&scene=${scene}`);
          await settle(page);
          initial = await page.evaluate(measure);
          await checkPageLegend(page, initial, scene, viewport.width);
          if (scene === 'three-cards' && viewport.width !== 1440) {
            assert.equal(initial.portrait, true, 'phone figure uses portrait layout');
            const rows = new Map();
            for (const node of initial.nodes) rows.set(node.top, (rows.get(node.top) ?? 0) + 1);
            assert.deepEqual([...rows.values()].sort(), [1, 2], 'phone cards use two rows');
          }
          // Preserve the untouched state even if the later comparison fails.
          // Capturing beyond the viewport hides classic scrollbars in Chrome
          // and changes the geometry before the Ajuster comparison.
          await page.screenshot({ path: join(artifacts, `${name}-initial.png`), captureBeyondViewport: false });
          const fit = await page.$('button::-p-text(Ajuster)');
          assert.ok(fit, 'Ajuster button must exist');
          await fit.click();
          await settle(page);
          after = await page.evaluate(measure);
          await checkPageLegend(page, after, scene, viewport.width);
          assert.deepEqual(errors, [], 'no browser runtime errors');
          check(initial, scene, viewport.width);
          check(after, scene, viewport.width);
          assert.deepEqual(after.camera, initial.camera, 'initial camera must equal state after Ajuster');
          for (let i = 0; i < initial.transform.length; i++) {
            assert.ok(Math.abs(after.transform[i] - initial.transform[i]) <= 1e-3,
              `initial transform must equal state after Ajuster within 1e-3: ${initial.transform} vs ${after.transform}`);
          }
          assert.deepEqual(after.scroll, initial.scroll, 'initial scrolling must equal state after Ajuster');
          assert.deepEqual(after.outerScroll, initial.outerScroll, 'initial outer scrolling must equal state after Ajuster');
          equalGeometry(after, initial);
          const key = `${scene}-${viewport.width}x${viewport.height}`;
          const current = parityGeometry(initial);
          if (framework === 'svelte') parity.set(key, current);
          else {
            assert.ok(parity.has(key), `Svelte baseline must exist for ${key}`);
            equalGeometry(current, parity.get(key), `Svelte/Vue ${key}`);
          }
          if (scene === 'narrow-archimate') {
            await page.click('.st-diagramSceneFigure-viewAll');
            await settle(page);
            const overview = await page.evaluate(measure);
            checkNarrowArchimate(overview);
            assert.equal(overview.scale, initial.scale, 'View all keeps the width fit');
            assert.deepEqual(errors, [], 'no browser errors in View all');
          }
          const targets = foldTargets(scene);
          for (const targetId of targets) {
            const toggle = await page.$(`[data-scene-occurrence="${targetId}"] button[aria-expanded="true"]`);
            assert.ok(toggle, `${name} must expose an expanded zone fold toggle for ${targetId}`);
            await toggle.click();
            await settle(page);
            const folded = await page.evaluate(measure);
            const foldStateName = targets.length > 1 ? `${scene}--folded:${targetId}` : `${scene}--folded`;
            await checkPageLegend(page, folded, foldStateName, viewport.width);
            check(folded, foldStateName, viewport.width);
            const expand = await page.$(`[data-scene-occurrence="${targetId}"] button[aria-expanded="false"]`);
            assert.ok(expand, `${name} folded zone toggle for ${targetId} must remain interactive`);
            await expand.click();
            await settle(page);
            const unfolded = await page.evaluate(measure);
            // REQ-R7-18 / REQ-R7-30: verify automatic refit on unfold BEFORE any Ajuster click.
            await checkPageLegend(page, unfolded, scene, viewport.width);
            check(unfolded, scene, viewport.width);
            equalGeometry(parityGeometry(unfolded), current, `${name} automatic unfold refit (${targetId})`);
            const refit = await page.$('button::-p-text(Ajuster)');
            assert.ok(refit, 'Ajuster button must exist after unfold');
            await refit.click();
            await settle(page);
            const restored = await page.evaluate(measure);
            assert.deepEqual(restored.camera, unfolded.camera, `${name} unfold camera must equal state after Ajuster (${targetId})`);
            equalGeometry(restored, unfolded, `${name} unfold Ajuster idempotence (${targetId})`);
          }
          if (scene === 'r7-connectors') {
            await page.addStyleTag({ content: 'html{font-size:16px}.st-diagramSceneFigure{--st-component-diagramScene-edgeLabelFontSize:calc(1rem + 8px);--st-component-diagramScene-linkDashDashed:11px 7px}' });
            await page.evaluate(() => window.dispatchEvent(new Event('resize')));
            await settle(page);
            assert.deepEqual(await page.evaluate(() => {
              const figure = document.querySelector('.st-diagramSceneFigure');
              const styleOf = selector => getComputedStyle(figure.querySelector(selector));
              return [
                styleOf('.st-diagramSceneFigure-viewport').getPropertyValue('--st-diagram-edge-label-size').trim(),
                styleOf('[data-scene-edge][data-edge-stroke="dashed"]').strokeDasharray,
                styleOf('[data-edge-stroke="dashed"] [data-legend-swatch]').strokeDasharray,
              ];
            }), ['24px', '11px, 7px', '11px, 7px'], 'resolved label size and shared dash theme override');
            check(await page.evaluate(measure), scene, viewport.width);
          }
          if (framework === 'svelte' && scene === 'architecture-folded' && viewport.width === 390) {
            await checkPageLegendRejectsHiddenContent(page);
          }
          completed++;
          console.log(`PASS ${name}`);
        } catch (error) {
          failures.push(name);
          console.error(`FAIL ${name}: ${error.stack}`);
          await page.screenshot({ path: join(artifacts, `${name}-failure.png`), captureBeyondViewport: false });
          await writeFile(join(artifacts, `${name}.json`), JSON.stringify({ error: String(error), errors, consoleMessages, initial, after,
            svelteBaseline: parity.get(`${scene}-${viewport.width}x${viewport.height}`) }, null, 2));
        } finally {
          await page.close();
        }
      }
    }
  }
  // The same process fixture must show the same names and order through each
  // public host and the standalone renderer, with no camera-scaled phone key.
  for (const framework of ['svelte', 'vue', 'preact', 'react', 'angular', 'svg']) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    try {
      for (const width of [390, 1440]) {
        await page.setViewport({ width, height: 844 });
        await open(page, `http://127.0.0.1:${address.port}/?framework=${framework}&scene=process-roles`);
        if (framework === 'svg') await page.waitForSelector('svg[data-display-scale]');
        else await settle(page);
        assert.equal(await page.$$eval('.st-diagramProcessBox', boxes => boxes.length), 3, `${framework}: process cards`);
        assert.equal(await page.$$eval('[data-scene-edge]', edges => edges.length), 2, `${framework}: process transitions`);
        const phone = width === 390;
        const actual = await page.evaluate(() => Array.from(document.querySelectorAll('[data-process-legend]'), legend => {
          const frame = document.querySelector('.st-diagramSceneFigure-frame');
          const title = legend.querySelector('.st-diagramSceneFigure-legendTitle, :scope > text');
          const label = legend.querySelector('.st-diagramSceneFigure-legendLabel, [data-process-role] text');
          const sx = label instanceof SVGElement ? label.getScreenCTM().a : 1;
          return {
            title: title.textContent.trim(),
            rows: Array.from(legend.querySelectorAll('[data-process-role]'), row => [row.dataset.processRole, row.textContent.trim()]),
            anchor: legend.dataset.legendAnchor,
            below: frame === null ? legend.getBoundingClientRect().top >
              Math.max(...Array.from(legend.ownerSVGElement.querySelectorAll('[data-scene-occurrence]'), node => node.getBoundingClientRect().bottom)) :
              legend.parentElement === frame.parentElement && legend.getBoundingClientRect().top >= frame.getBoundingClientRect().bottom,
            font: parseFloat(getComputedStyle(label).fontSize) * sx,
          };
        }));
        assert.equal(actual.length, 1, `${framework} ${width}: one Roles legend`);
        const { font, ...content } = actual[0];
        assert.deepEqual(content, { title: 'Roles', rows: [['collect', 'Collect'], ['publish', 'Publish'], ['review', 'Review']],
          anchor: phone ? 'bottom' : 'right', below: phone }, `${framework} ${width}: Roles legend`);
        if (phone) assert.ok(font + epsilon >= 16, `${framework}: phone Roles text at ${font}px`);
        else if (framework !== 'svg') assert.ok(font + epsilon >= 18, `${framework}: desktop Roles text at ${font}px`);
        if (phone && framework !== 'svg') assert.deepEqual(await page.evaluate(inspectPageLegend), [], `${framework}: reachable Roles legend`);
      }
      console.log(`PASS ${framework} process Roles legend at 390 and 1440`);
    } catch (error) {
      await writeFile(join(artifacts, `process-roles-${framework}.html`), await page.content());
      throw new Error(`${framework} process Roles legend: ${errors.join('; ')}`, { cause: error });
    } finally {
      await page.close();
    }
  }
  const expected = 2 * viewportCases.reduce((count, { scenes }) => count + scenes.length, 0);
  assert.equal(completed, expected, `All ${expected} cases must pass; failures: ${failures.join(', ')}`);
} finally {
  await browser?.close();
  await server?.close();
  await rm(work, { recursive: true, force: true });
}
