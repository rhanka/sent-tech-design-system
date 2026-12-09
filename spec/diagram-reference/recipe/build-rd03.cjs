// RD-03 plate build: renders the 19 plates, runs the RECIPE §11 checks,
// writes the manifest (§12) + typography.json. Run with:
//   NODE_PATH=/home/antoinefa/src/sent-tech-design-system/node_modules node build-rd03.cjs
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { loadRoles } = require('./tokens.cjs');
const { world, ENDS, endBase } = require('./r7.cjs');
const { t } = require('./r7.cjs');
const { rect, widthOf, esc } = require('./draw.cjs');
const { PLATES, BLOCKED } = require('./plates-rd03.cjs');
const { withBrowser, scratch } = require('./browser.cjs');
const measure = require('./measure.cjs');
const { optimize, chunk } = require('./png.cjs');

const OUT = path.resolve(__dirname, '../missing-targets/plates');
const RECIPE_DIR = __dirname;

// --- frame (§4) ------------------------------------------------------------

function frameSvg(plate, body, roles) {
  const { w, h } = plate;
  let head, rule = '';
  const headSize = plate.frame === 'wide' ? 20 : plate.frame === 'narrow' ? 16 : 19;
  const headX = plate.frame === 'wide' ? 20 : plate.frame === 'narrow' ? 8 : 16;
  const headY = plate.frame === 'wide' ? 30 : plate.frame === 'narrow' ? 26 : 30;
  head = t(headX, headY, plate.heading, headSize, { weight: 700, color: roles.text, slot: w - 2 * headX });
  if (plate.frame === '720') rule = rect(16, 44, w - 32, 1, roles.rule, 'none', 0);
  let inner;
  if (plate.frame === 'wide') inner = world(plate.tx, plate.ty, plate.scale, body);
  else if (plate.frame === 'narrow') inner = world(8.34, 44, 0.315, body);
  else inner = body;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h +
    '" font-family="Arial, sans-serif">' +
    rect(0, 0, w, h, roles.page, 'none', 0) + head + rule + inner + '</svg>';
}

// --- compact (§10.4, body of render.cjs compact(), verbatim) -----------------

function compact(bytes, maxColors, transparent) {
  const src = path.join(scratch, 'raster-input.png'), dst = path.join(scratch, 'raster-index.png');
  fs.writeFileSync(src, bytes);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', src, '-filter_complex_threads', '1',
    '-filter_complex', 'split[a][b];[a]palettegen=max_colors=' + maxColors + ':reserve_transparent=0[p];[b][p]paletteuse=dither=none',
    '-frames:v', '1', '-compression_level', '9', '-threads', '1', dst]);
  const buf = optimize(fs.readFileSync(dst));
  if (!transparent) return buf;
  let offset = 8;
  while (offset < buf.length) {
    const n = buf.readUInt32BE(offset), end = offset + n + 12;
    if (buf.toString('ascii', offset + 4, offset + 8) === 'PLTE') {
      const alpha = Buffer.alloc(n / 3, 255);
      for (let i = 0; i < alpha.length; i++) {
        const p = offset + 8 + i * 3;
        if (Math.min(...buf.subarray(p, p + 3)) >= 252) alpha[i] = 0;
      }
      if (!alpha.includes(0)) throw new Error('Papier introuvable');
      return Buffer.concat([buf.subarray(0, end), chunk('tRNS', alpha), buf.subarray(end)]);
    }
    offset = end;
  }
  throw new Error('Palette absente');
}

// raw RGB dump of a png buffer via ffmpeg
function toRgb(buf, w, h) {
  const src = path.join(scratch, 'rgb-input.png'), dst = path.join(scratch, 'rgb-out.raw');
  fs.writeFileSync(src, buf);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', dst]);
  const raw = fs.readFileSync(dst);
  if (raw.length !== w * h * 3) throw new Error('rgb dump size ' + raw.length + ' != ' + (w * h * 3));
  return raw;
}

// distinct colours of raw rgb + nearest-colour max deviation of palette colours
function colourDeviation(originalPng, palettePng, w, h) {
  const orig = toRgb(originalPng, w, h);
  const pal = toRgb(palettePng, w, h);
  const set = new Set();
  for (let i = 0; i < orig.length; i += 3) set.add((orig[i] << 16) | (orig[i + 1] << 8) | orig[i + 2]);
  const colours = [];
  for (const v of set) colours.push([(v >> 16) & 255, (v >> 8) & 255, v & 255]);
  const pset = new Set();
  for (let i = 0; i < pal.length; i += 3) pset.add((pal[i] << 16) | (pal[i + 1] << 8) | pal[i + 2]);
  let worst = 0;
  for (const v of pset) {
    const r = (v >> 16) & 255, gg = (v >> 8) & 255, b = v & 255;
    let best = Infinity;
    for (const [or, og, ob] of colours) {
      const d = Math.max(Math.abs(r - or), Math.abs(gg - og), Math.abs(b - ob));
      if (d < best) best = d;
      if (best === 0) break;
    }
    if (best > worst) worst = best;
  }
  return worst;
}

// --- geometry checks (§11.4–6) -------------------------------------------

const BPMN_ENDS = { 'none': 0, 'arrow-bpmn': 7, 'msg-circle': 0, 'msg-tri': 8 };

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function rectDist(a, b) {
  if (rectsOverlap(a, b)) {
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return -Math.min(ox, oy);
  }
  const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
}

function pointSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const s = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + s * dx), p[1] - (a[1] + s * dy));
}

function segRectDist(a, b, r) {
  const corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  // segment intersects rect?
  for (const c of corners) { /* fall through to distance below */ }
  const inside = p => p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h;
  if (inside(a) || inside(b)) return 0;
  // segment vs each rect edge
  const edges = [[corners[0], corners[1]], [corners[1], corners[2]], [corners[2], corners[3]], [corners[3], corners[0]]];
  let best = Infinity;
  for (const [c, d] of edges) {
    if (segSeg(a, b, c, d) === 0) return 0;
    best = Math.min(best, pointSeg(c, a, b), pointSeg(d, a, b));
  }
  best = Math.min(best, pointSeg(a, corners[0], corners[1]), pointSeg(b, corners[0], corners[1]),
    pointSeg(a, corners[1], corners[2]), pointSeg(b, corners[1], corners[2]),
    pointSeg(a, corners[2], corners[3]), pointSeg(b, corners[2], corners[3]),
    pointSeg(a, corners[3], corners[0]), pointSeg(b, corners[3], corners[0]));
  return best;
}

function segSeg(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  if (((o1 > 0) !== (o2 > 0)) && ((o3 > 0) !== (o4 > 0))) return 0;
  return Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
}

function segIntersectsRectInterior(a, b, r) {
  // shrink by epsilon: touching the border is allowed (port contacts),
  // interior crossing is not. Subdivide: sample-based exact check via
  // segment-rect intersection, then verify a midpoint lies strictly inside.
  const EPS = 0.001;
  const ir = { x: r.x + EPS, y: r.y + EPS, w: r.w - 2 * EPS, h: r.h - 2 * EPS };
  if (segRectDist(a, b, ir) > 0) return false;
  // a crossing must leave an interior segment: check the midpoint of the
  // portion inside via parametric clipping (Liang–Barsky)
  // fallback: dense sampling is unnecessary; use segRectDist==0 + not both
  // endpoints on the border. Endpoints on the border facing outward give
  // dist 0 with interior contact only at a point; interior crossing gives
  // dist 0 AND an interior witness: midpoint of a-b inside strict interior
  // OR an endpoint strictly inside.
  const insideStrict = p => p[0] > r.x + EPS && p[0] < r.x + r.w - EPS && p[1] > r.y + EPS && p[1] < r.y + r.h - EPS;
  if (insideStrict(a) || insideStrict(b)) return true;
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (insideStrict(mid)) return true;
  // long segment passing through: midpoint may miss; check intersections
  // fall back to segment-vs-rect with both endpoints outside but overlapping box
  if (segRectDist(a, b, ir) === 0) {
    // witness: quarter points
    for (const s of [0.25, 0.75]) {
      const p = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
      if (insideStrict(p)) return true;
    }
  }
  return false;
}

function rectContains(a, b) {
  return a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;
}

function containsPoint(r, p) {
  return p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h;
}

// ---------------------------------------------------------------------------
// Render + checks (§11)
// ---------------------------------------------------------------------------

const FORBIDDEN = ['airbus', 'd2d-anon', 'archi-cases-anon'];

function checkSvgColors(svg, roles, plateFile) {
  const fails = [];
  const allowed = new Set(Object.values(roles));
  // every hex / rgb(a) / oklch / hsl occurrence must be a token value
  const re = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|oklch\([^)]*\)|hsla?\([^)]*\)|color-mix\([^)]*\)/g;
  let m;
  while ((m = re.exec(svg)) !== null) {
    const v = m[0];
    if (v.startsWith('color-mix')) {
      const inner = v.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|oklch\([^)]*\)|hsla?\([^)]*\)/g) || [];
      for (const iv of inner) if (!allowed.has(iv)) fails.push(plateFile + ' non-token colour ' + iv + ' in ' + v);
      continue;
    }
    if (!allowed.has(v)) fails.push(plateFile + ' non-token colour ' + v);
  }
  return fails;
}

function checkSvgMarkers(svg, plateFile) {
  const fails = [];
  const low = svg.toLowerCase();
  for (const f of FORBIDDEN) if (low.includes(f)) fails.push(plateFile + ' forbidden marker ' + f);
  return fails;
}

function pngSize(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

// §11.11 to §11.21 — hooks in the page. Everything here is measured once on the
// rendered page and the SVG; nothing is read from the recipe's own numbers.
function INK(roleValues, envelope) {
  // Playwright hands the function the argument array as its single argument.
  if (Array.isArray(roleValues)) { envelope = roleValues[1]; roleValues = roleValues[0]; }
  const el = document.querySelector('body>svg');
  const root = el.getScreenCTM();
  // The geometry registered by the recipe is in the local units of the plate's
  // drawing group; a point or a box crosses into plate units by the same
  // transform as the painted ink (§11.14 to §11.23).
  const toP = p => [root.a * p[0] + root.c * p[1] + root.e, root.b * p[0] + root.d * p[1] + root.f];
  const box = b => ({ x: root.a * b.x + root.e, y: root.d * b.y + root.f, w: Math.abs(root.a) * b.w, h: Math.abs(root.d) * b.h });
  // The role table holds the authored values (`color-mix(…)`, `#hex`); the
  // page stores what Chrome computed from them. Both sides are normalised to
  // `rgb()` so a role and its painted ink stay comparable (§11.13, §11.19).
  const probe = document.createElement('span');
  probe.style.position = 'absolute';
  document.body.appendChild(probe);
  const resolve = v => {
    if (v == null) return null;
    probe.style.color = '';
    probe.style.color = v;
    return getComputedStyle(probe).color;
  };
  const roles = {};
  for (const k of Object.keys(roleValues)) roles[k] = typeof roleValues[k] === 'string' ? resolve(roleValues[k]) : null;
  document.body.removeChild(probe);
  const toPlate = n => {
    const b = n.getBBox();
    return { x: root.a * b.x + root.e, y: root.d * b.y + root.f, w: Math.abs(root.a) * b.width, h: Math.abs(root.d) * b.height };
  };
  const pts = [];
  for (const t of el.querySelectorAll('text')) {
    if (t.closest('[data-legend-frame]')) continue;
    pts.push(toPlate(t));
  }
  const swatches = [...el.querySelectorAll('[data-swatch]')].map(g => {
    const shape = g.querySelector('rect, circle');
    const rects = g.querySelectorAll('rect');
    return {
      kind: g.getAttribute('data-swatch'),
      fillRole: roles[g.getAttribute('data-fill-role') || ''] || null,
      borderRole: roles[g.getAttribute('data-border-role') || ''] || null,
      label: (g.closest('[data-legend-entry]') || g).querySelector('text') ? (g.closest('[data-legend-entry]') || g).querySelector('text').textContent : '',
      box: toPlate(g),
      fill: shape ? getComputedStyle(shape).fill : undefined,
      border: shape ? getComputedStyle(shape).stroke : undefined,
      strokeWidth: shape ? parseFloat(getComputedStyle(shape).strokeWidth) : undefined,
      dash: shape && getComputedStyle(shape).strokeDasharray !== 'none' ? getComputedStyle(shape).strokeDasharray : null,
      rects: rects.length,
      circle: g.querySelectorAll('circle').length
    };
  });
  const legendTexts = [...el.querySelectorAll('[data-legend-frame] text')].map(t => {
    const fr = t.closest('[data-legend-frame]');
    const fb = fr.getAttribute('data-box').split(' ').map(Number);
    return {
      label: t.textContent, bbox: toPlate(t),
      frame: { x: root.a * fb[0] + root.e, y: root.d * fb[1] + root.f, w: Math.abs(root.a) * fb[2], h: Math.abs(root.d) * fb[3] },
      padding: parseFloat(fr.getAttribute('data-legend-padding')) * Math.abs(root.a)
    };
  });
  // §11.16: a text is hidden when the element painted on top of the centre of
  // its bounding rectangle is not the text itself (or one of its tspans).
  const hidden = [];
  for (const t of el.querySelectorAll('text')) {
    const r = t.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit) continue;
    if (hit === t || t.contains(hit) || hit.contains(t)) continue;
    hidden.push(t.textContent);
  }
  // The outline of a node, sampled every 0.5 unit of its own geometry.
  const sample = n => {
    if (n.tagName.toLowerCase() === 'rect') {
      const x = +n.getAttribute('x'), y = +n.getAttribute('y'), w = +n.getAttribute('width'), h = +n.getAttribute('height');
      const out = [];
      const push = (x0, y0, x1, y1) => {
        const L = Math.hypot(x1 - x0, y1 - y0), k = Math.max(1, Math.round(L / 0.5));
        for (let i = 0; i <= k; i++) out.push([x0 + (x1 - x0) * i / k, y0 + (y1 - y0) * i / k]);
      };
      push(x, y, x + w, y); push(x + w, y, x + w, y + h); push(x + w, y + h, x, y + h); push(x, y + h, x, y);
      return out;
    }
    if (!n.getTotalLength) return null;
    const L = n.getTotalLength(), k = Math.max(2, Math.ceil(L / 0.5)), out = [];
    for (let i = 0; i <= k; i++) { const p = n.getPointAtLength(L * i / k); out.push([p.x, p.y]); }
    return out;
  };
  // The outlines are compared with data-p0/data-p1, which are written in the
  // user space of the plate's drawing group (the link's own parent). The node
  // therefore maps through its own CTM, not the root's: on the wide and narrow
  // frames the body group carries translate+scale, so the root CTM is a 1:1 map
  // and would leave the two sides in different units.
  const nodes = new Map();
  for (const n of el.querySelectorAll('[data-node]')) {
    const id = n.getAttribute('data-node');
    if (nodes.has(id)) continue;
    // A node hook may sit on a group (a grouping stub wraps its frame and its
    // tab): sample the first child that paints the outline. Every sample stays
    // in the user space of the drawing group, which is where the link ends are
    // written, so no CTM is applied on either side.
    const paint = n.tagName.toLowerCase() === 'g'
      ? (n.querySelector('[data-outline], rect, path, circle') || n) : n;
    const l = sample(paint);
    if (!l) continue;
    // A sampled outline is in the element's own user space (its `transform` is
    // not applied by `getPointAtLength`), so it crosses into screen space with
    // the element's CTM; the link ends cross with their path's CTM below.
    const m = paint.getScreenCTM();
    nodes.set(id, l.map(p => [m.a * p[0] + m.c * p[1] + m.e, m.b * p[0] + m.d * p[1] + m.f]));
  }
  // The recipe's own registry of what it painted, in local units: the plate
  // module returns it, so a check compares painted ink against the frame it
  // was drawn in rather than against a second copy of the numbers.
  const geo = window.__GEO || {};
  // computed stroke widths, in plate units (§11.20)
  // The painted stroke is the authored width times the scale the element is
  // actually painted at. On a wide or narrow plate the scale sits on the body
  // group, so the element's own CTM carries it (the root CTM is 1:1 there).
  const stroke = n => {
    const m = n.getScreenCTM();
    const k = m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : Math.abs(root.a);
    return parseFloat(getComputedStyle(n).strokeWidth) * k;
  };
  const links = [...el.querySelectorAll('[data-link]')].map(p => {
    // `data-p0`/`data-p1` are in the path's own user space; carry them into
    // screen space with the path's CTM so both sides compare directly (§11.14).
    const m = p.getScreenCTM();
    const q = a => { const v = a.split(' ').map(Number);
      return [m.a * v[0] + m.c * v[1] + m.e, m.b * v[0] + m.d * v[1] + m.f]; };
    return {
      id: p.getAttribute('data-link'), from: p.getAttribute('data-from'), to: p.getAttribute('data-to'),
      p0: q(p.getAttribute('data-p0')), p1: q(p.getAttribute('data-p1')), sw: stroke(p)
    };
  });
  const gateways = [...el.querySelectorAll('[data-node]')].filter(n => n.getAttribute('data-gateway') !== null).map(n => ({
    id: n.getAttribute('data-node'), box: toPlate(n)
  }));
  const markers = [...el.querySelectorAll('[data-marker]')].map(n => ({ id: n.getAttribute('data-marker'), box: toPlate(n), subPaths: (n.getAttribute('d').match(/M/g) || []).length }));
  // Band outline reading for §11.17. A band path carries `data-span`: how much of
  // its length each edge and closing segment takes, and when each edge reaches
  // the band's mid x. The edges are sampled by length, never by `getBBox()`,
  // because on a curved path Chromium returns the control-point hull.
  // A band is checked from its painted `d`, whose cubic segments are flattened
  // exactly rather than sampled at a fixed step: `getBBox()` returns the
  // control-point hull on a curved path, and a coarse arclength sample misses a
  // vertex by the curve's own sag. The cubics are subdivided by De Casteljau so
  // the extremes and the corner y at each face are the true ones.
  function bandOutline(d, m) {
    const toks = d.match(/[MLCZ]|-?\d*\.?\d+/g) || [];
    const pt = (x, y) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
    const pts = [];
    let i = 0, cur = null;
    const flatten = (p0, p1, p2, p3, depth) => {
      // Wang's criterion: the control points are within tol of the chord.
      const dx = p3.x - p0.x, dy = p3.y - p0.y, len = Math.hypot(dx, dy) || 1;
      const off = q => Math.abs((q.x - p0.x) * dy - (q.y - p0.y) * dx) / len;
      if (depth > 16 || (off(p1) < 0.01 && off(p2) < 0.01)) { pts.push(p3); return; }
      const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const a = mid(p0, p1), b = mid(p1, p2), c = mid(p2, p3);
      const ab = mid(a, b), bc = mid(b, c), abc = mid(ab, bc);
      flatten(p0, a, ab, abc, depth + 1);
      flatten(abc, bc, c, p3, depth + 1);
    };
    while (i < toks.length) {
      const t = toks[i++];
      if (t === 'M' || t === 'L') {
        cur = pt(Number(toks[i]), Number(toks[i + 1])); i += 2;
        pts.push(cur);
      } else if (t === 'C') {
        const p1 = pt(Number(toks[i]), Number(toks[i + 1]));
        const p2 = pt(Number(toks[i + 2]), Number(toks[i + 3]));
        const p3 = pt(Number(toks[i + 4]), Number(toks[i + 5]));
        i += 6;
        flatten(cur, p1, p2, p3, 0);
        cur = p3;
      } else if (t === 'Z') {
        cur = null;
      }
    }
    return pts;
  }
  function bandCorners(n) {
    const m = n.getScreenCTM() || root;
    const pts = bandOutline(n.getAttribute('d'), m);
    const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
    const face = x => {
      const ys = pts.filter(p => Math.abs(p.x - x) < 0.01).map(p => p.y);
      return { top: Math.min(...ys), bottom: Math.max(...ys) };
    };
    return { x0, x1, left: face(x0), right: face(x1) };
  }
  // A band's box cannot come from `getBBox()`: on a path with curves Chromium
  // returns the control-point hull, which is wider than the painted band, so a
  // visibly wrong curve could pass. The box is taken from the painted outline
  // itself, and the inner edges are read along the band's own curves.
  const bands = [...el.querySelectorAll('path[data-band]')].map(n => {
    const c = bandCorners(n);
    return {
      key: n.getAttribute('data-band'),
      box: { x: c.x0, y: c.left.top, w: c.x1 - c.x0, h: Math.max(c.left.bottom, c.right.bottom) - c.left.top },
      corners: { left: c.left, right: c.right }
    };
  });
  const tabs = [...el.querySelectorAll('[data-tab]')].map(n => ({ kind: n.getAttribute('data-tab'), box: toPlate(n) }));
  const headers = [...el.querySelectorAll('[data-header]')].map(n => ({ kind: n.getAttribute('data-header'), box: toPlate(n) }));
  const body = el.querySelector('[data-body]');
  // §11.21 measures where the body group lands on the plate, so its own
  // transform must count: `getBBox()` is in the group's user space and the
  // group's own CTM carries it (the root CTM does not).
  const bodyBox = body ? (() => {
    const b = body.getBBox(), m = body.getScreenCTM() || root;
    return { x: m.a * b.x + m.c * b.y + m.e, y: m.b * b.x + m.d * b.y + m.f,
      w: Math.abs(m.a) * b.width, h: Math.abs(m.d) * b.height };
  })() : null;
  // §11 check 24: the painted envelope of an end, in the group's own user
  // space. `getBoundingClientRect()` and `getBBox()` return the path without
  // its outline, which is how rounds 1 to 4 missed an end painting larger than
  // its SPEC size. The paint is read with `isPointInFill` and
  // `isPointInStroke`, the two tests SPEC §8 names, asked in the child's own
  // user space: the space of the SPEC §8 paths, where the outline is the
  // authored 2.1 and the plate scale sits outside, so a thin end is not rounded
  // away on the narrow plates.
  const ends = [...el.querySelectorAll('[data-end]')].map(g => {
    try {
    const word = g.getAttribute('data-end');
    const child = g.querySelector('path, circle');
    const m = g.getScreenCTM();
    // The scan runs in the space the SPEC §8 paths are written in, so the
    // outline is the authored 2.1 there and nothing scales it: the plate scale
    // lives in the group's transform, outside that space.
    const scale = m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1;
    if (!child) return { word, child: null, scale };
    const filled = getComputedStyle(child).fill !== 'none';
    const stroked = getComputedStyle(child).stroke !== 'none' && parseFloat(getComputedStyle(child).strokeWidth) > 0;
    const disc = child.tagName.toLowerCase() === 'circle'
      ? [+child.getAttribute('cx'), +child.getAttribute('cy'), +child.getAttribute('r')] : null;
    // The painted stroke is `isPointInStroke` and the painted fill is
    // `isPointInFill`, both asked in the child's own user space — the space of
    // the SPEC §8 paths, where the outline is the authored 2.1 and the plate
    // scale sits outside. Re-deriving them by hand would round every miter and
    // read the hollow ends short, which is how rounds 1 to 4 missed the defect.
    const svg = child.ownerSVGElement;
    const at = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p; };
    const insideFill = (x, y) => {
      if (disc) return (x - disc[0]) * (x - disc[0]) + (y - disc[1]) * (y - disc[1]) <= disc[2] * disc[2];
      return child.isPointInFill(at(x, y));
    };
    const insideOutline = (x, y) => child.isPointInStroke(at(x, y));
    const painted = (x, y) => (filled && insideFill(x, y)) || (stroked && insideOutline(x, y));
    // The grid step is ≤ 0.05 unit, as the check asks: NX × NY steps span the
    // box, so a point is never more than 0.05 from the nearest sample. The
    // extremes in x and y and the front are the only values the check reads.
    const w = (envelope && envelope[word]) || { len: 20, wid: 20 };
    // the scan box of check 24 (x, then the signed width across the axis), with
    // a margin of 6 units on each side so paint beyond the envelope is seen
    const gx0 = -(w.len + 6), gx1 = 6, gy0 = -(w.wid + 6), gy1 = w.wid + 6;
    const NX = Math.ceil((gx1 - gx0) / 0.05), NY = Math.ceil((gy1 - gy0) / 0.05);
    // One sweep gives everything the check reads: the x and y extremes of the
    // paint, and the front, which is the eastmost painted x of them all.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, front = null;
    for (let j = 0; j <= NY; j++) {
      const y = gy0 + (gy1 - gy0) * j / NY;
      for (let i = 0; i <= NX; i++) {
        const x = gx0 + (gx1 - gx0) * i / NX;
        if (!painted(x, y)) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (front === null || x > front) front = x;
      }
    }
    return { word, child: true, scale, filled, stroked, x0, x1, y0, y1, front, d: child.getAttribute('d') };
    } catch (err) { return { word, child: null, err: String(err), scale: 1 }; }
  });
  // §11 check 25: the T-M5 legend row, read from its own group, rects and
  // texts. `getBBox()` is enough here: these elements carry no stroke.
  const chartLegend = (() => {
    const g = el.querySelector('[data-chart-legend]');
    if (!g) return null;
    const b = g.getBBox();
    const entries = [...g.querySelectorAll('[data-chart-entry]')].map(e => {
      const r = e.querySelector('rect'), tx = e.querySelector('text');
      const rb = r ? r.getBBox() : null, tb = tx ? tx.getBBox() : null;
      return {
        kind: e.getAttribute('data-chart-entry'),
        tagOrder: [...e.children].map(n => n.tagName.toLowerCase()),
        rect: rb ? { x: rb.x, y: rb.y, w: rb.width, h: rb.height } : null,
        text: tb && tx ? { label: tx.textContent, x: tb.x, y: tb.y, w: tb.width, h: tb.height, baseline: parseFloat(tx.getAttribute('y')) } : null
      };
    });
    return {
      box: { x: b.x, y: b.y, w: b.width, h: b.height },
      groups: el.querySelectorAll('[data-chart-legend]').length,
      entries
    };
  })();
  const outline = [...el.querySelectorAll('[data-outline]')].map(n => ({ kind: n.getAttribute('data-outline'), sw: stroke(n) }));
  const linksSw = [...el.querySelectorAll('[data-link]')].map(n => stroke(n));
  const legendSurface = [...el.querySelectorAll('[data-legend-frame]')].map(f => getComputedStyle(f.parentNode.querySelector('rect')).fill);
  return {
    root: { a: root.a, b: root.b, c: root.c, d: root.d, e: root.e, f: root.f },
    ink: pts, swatches, legendTexts, hidden,
    nodes: [...nodes].map(([id, pts]) => ({ id, pts })), roles, links, gateways, markers, bands, tabs, headers,
    body: bodyBox, outline, linksSw, legendSurface, ends, chartLegend,
    fills: [...el.querySelectorAll('[data-hollow]')].map(n => ({ k: n.getAttribute('data-k'), tip: n.getAttribute('data-hollow').split(' ').map(Number), fill: getComputedStyle(n).fill })),
    // the registry, carried into plate units, plus the painted boxes it names
    geo: {
      borderKind: geo.borderKind || null,
      nodes: (geo.nodes || []).map(n => ({ kind: n.kind, id: n.id || null, box: box(n) })),
      links: (geo.links || []).map(l => ({ id: l.id, from: l.from, to: l.to }))
    }
  };
}

async function measurePage(page, name) {
  return page.locator('body>svg').evaluate(el => {
    const w = el.getBoundingClientRect();
    const runs = [...el.querySelectorAll('text')].map(t => {
      const r = t.getBoundingClientRect(), s = t.getScreenCTM();
      const slot = parseFloat(t.getAttribute('data-slot') || '9999');
      let len = 0;
      try { len = t.getComputedTextLength(); } catch (e) { len = 99999; }
      return {
        label: t.textContent,
        min: parseFloat(getComputedStyle(t).fontSize) * Math.hypot(s.a, s.b),
        slot, len,
        clipped: r.left < w.left - 0.5 || r.right > w.right + 0.5 || r.top < w.top - 0.5 || r.bottom > w.bottom + 0.5
      };
    });
    // Plate-space bboxes of the two shape classes the conductor saw leave their
    // box (§11: silhouette bbox, legend entry bbox). getBBox is in the node's
    // own user space; nodes and their frames share that space, so the plate
    // transform (the `world()` group, or none on the 720 plates) cancels out of
    // the comparison. The transform is applied anyway, in the top-down form
    // screen = a·user + e, so the numbers stay readable on the painted plate.
    const root = el.getScreenCTM();
    const toPlate = node => {
      const b = node.getBBox();
      const x0 = root.a * b.x + root.e, y0 = root.d * b.y + root.f;
      return { x: x0, y: y0, w: Math.abs(root.a) * b.width, h: Math.abs(root.d) * b.height };
    };
    const silhouettes = [...el.querySelectorAll('path.am-silhouette')].map(p => {
      const box = p.getAttribute('data-box').split(' ').map(Number);
      return { d: p.getAttribute('d'), box: { w: box[0], h: box[1] }, bbox: toPlate(p) };
    });
    const entries = [...el.querySelectorAll('g[data-legend-entry]')].map(g => {
      const frame = g.closest('g[data-legend-frame]');
      const fb = frame ? frame.getAttribute('data-box').split(' ').map(Number) : null;
      // The frame is the box SPEC gives, stroke excluded, carried into the same
      // plate units as the entry bbox by the SAME transform — the comparison is
      // therefore transform-free, and only its numbers are transformed.
      const fx = fb ? root.a * fb[0] + root.e : 0, fy = fb ? root.d * fb[1] + root.f : 0;
      return {
        label: g.querySelector('text') ? g.querySelector('text').textContent : '',
        bbox: toPlate(g),
        frame: fb ? { x: fx, y: fy, w: Math.abs(root.a) * fb[2], h: Math.abs(root.d) * fb[3] } : null,
        padding: frame ? parseFloat(frame.getAttribute('data-legend-padding')) * Math.abs(root.a) : 0
      };
    });
    return { width: w.width, height: w.height, runs, silhouettes, entries };
  });
}

// §11 — a silhouette is the element box, and one legend entry stays inside its
// frame minus the frame's padding. Both are measured on the rendered plate: a
// path that escapes its w×h box (a wrong arc endpoint or radius) and an entry
// that leaves the frame (a frame too short for its entries) fail the build.
// Both numbers are local user space run through the plate transform, so the
// check holds whatever scale the plate is painted at.
function checkSilhouettes(plate, metrics) {
  const fails = [];
  for (const sh of metrics.silhouettes) {
    // The wave bottom is the one silhouette that is not the element box: its
    // trough dips below the nominal bottom by design (RECIPE §7, F-21), so its
    // painted bbox is taller than the box it is drawn for.
    if (/Q/.test(sh.d)) continue;
    const wantW = sh.box.w, wantH = sh.box.h;
    const dw = Math.abs(sh.bbox.w - wantW), dh = Math.abs(sh.bbox.h - wantH);
    if (dw > 1 || dh > 1) {
      fails.push(plate.file + ' silhouette bbox ' + fmt(sh.bbox.w) + '×' + fmt(sh.bbox.h) +
        ' != element box ' + fmt(wantW) + '×' + fmt(wantH) + ' (Δ ' + fmt(dw) + ', ' + fmt(dh) + ') for ' + sh.d.slice(0, 72));
    }
  }
  return fails;
}

function checkLegendEntries(plate, metrics) {
  const fails = [];
  for (const e of metrics.entries) {
    if (!e.frame) { fails.push(plate.file + ' legend entry "' + e.label + '" has no frame'); continue; }
    // 1 unit of tolerance, as for the silhouette check: the frame is the box
    // SPEC gives minus its 16 padding, on the rendered plate.
    const inside = e.bbox.x >= e.frame.x + e.padding - 1 &&
      e.bbox.y >= e.frame.y + e.padding - 1 &&
      e.bbox.x + e.bbox.w <= e.frame.x + e.frame.w - e.padding + 1 &&
      e.bbox.y + e.bbox.h <= e.frame.y + e.frame.h - e.padding + 1;
    if (!inside) {
      const out = Math.max(e.frame.x + e.padding - e.bbox.x, e.frame.y + e.padding - e.bbox.y,
        e.bbox.x + e.bbox.w - (e.frame.x + e.frame.w - e.padding),
        e.bbox.y + e.bbox.h - (e.frame.y + e.frame.h - e.padding));
      fails.push(plate.file + ' legend entry "' + e.label + '" leaves its frame minus padding by ' + fmt(out) +
        ' (entry ' + fmt(e.bbox.x) + ',' + fmt(e.bbox.y) + ' ' + fmt(e.bbox.w) + '×' + fmt(e.bbox.h) +
        ', frame ' + fmt(e.frame.x) + ',' + fmt(e.frame.y) + ' ' + fmt(e.frame.w) + '×' + fmt(e.frame.h) +
        ', padding ' + e.padding + ')');
    }
  }
  return fails;
}

function fmt(v) { return Math.round(v * 100) / 100; }

async function renderAll(plateDefs, svgByFile, geoByFile, pageFor, rolesOfTheme) {
  const out = new Map();
  for (const p of plateDefs) {
    const svg = svgByFile.get(p.file);
    await pageFor.setContent('<style>body{margin:0;background:white}svg{display:block}</style>' + svg);
    // The recipe's own registry goes into the page so the probe can report the
    // frames it painted; only plain data crosses (the registry holds no
    // functions, but a shallow copy keeps the page from touching the original).
    const reg = geoByFile.get(p.file) || {};
    await pageFor.evaluate(r => { window.__GEO = r; }, JSON.parse(JSON.stringify(reg)));
    await pageFor.evaluate(() => document.querySelector('body>svg').getBoundingClientRect());
    const m = await measurePage(pageFor, p.file);
    // §11.11 to §11.23: the ink probe, on the same rendered page. Only the
    // string roles cross into the page; `_measure` is a local helper.
    const roleValues = {};
    const src = rolesOfTheme ? rolesOfTheme(p) : {};
    for (const k of Object.keys(src)) if (typeof src[k] === 'string') roleValues[k] = src[k];
    const ink = await pageFor.evaluate(INK, JSON.parse(JSON.stringify([roleValues, END_ENVELOPE_TYPED])));
    const shot = await pageFor.locator('body>svg').screenshot();
    out.set(p.file, { shot, metrics: m, ink });
  }
  return out;
}


// ---------------------------------------------------------------------------
// §11.11 to §11.23 — the checks of round 4. Every one measures the rendered
// page, the generated SVG string or the files on disk; none reads the
// recipe's own numbers back. A failure names the plate and the measured value.
// ---------------------------------------------------------------------------

// §11.12: XML well-formedness and no degenerate attribute value.
const DEGENERATE = /(^|\s)(NaN|undefined|Infinity|null)(\s|"|$)/;
// §11.12: an attribute value that holds a raw `<` or `>` stops the SVG being
// XML, whatever the parser does with it.
const UNESCAPED = /[<>]/;

function checkSvgParse(plate, svg) {
  const fails = [];
  const re = /\s([\w:-]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(svg)) !== null) {
    if (UNESCAPED.test(m[2])) {
      fails.push(plate.file + ' attribute ' + m[1] + '="' + m[2].slice(0, 60) + '" holds a raw < or >');
      break;
    }
    if (DEGENERATE.test(m[2])) {
      fails.push(plate.file + ' attribute ' + m[1] + '="' + m[2].slice(0, 60) + '" holds a degenerate value');
      break;
    }
  }
  return fails;
}

async function checkSvgParses(page, plate, svg) {
  const err = await page.evaluate(src => {
    const doc = new DOMParser().parseFromString(src, 'image/svg+xml');
    const e = doc.querySelector('parsererror');
    return e ? e.textContent.replace(/\s+/g, ' ').slice(0, 200) : null;
  }, svg);
  return err ? [plate.file + ' SVG does not parse as XML: ' + err] : [];
}

// §11.11 (extended): every text and every swatch of a legend is inside its
// frame minus 16 — legend title, section titles and entries alike.
function checkLegendContents(plate, ink) {
  const fails = [];
  for (const t of ink.legendTexts) {
    const f = t.frame, p = t.padding, b = t.bbox;
    const out = Math.max(f.x + p - b.x, f.y + p - b.y,
      b.x + b.w - (f.x + f.w - p), b.y + b.h - (f.y + f.h - p));
    if (out > 1) {
      fails.push(plate.file + ' legend text "' + t.label + '" leaves its frame minus padding by ' + fmt(out) +
        ' (text ' + fmt(b.x) + ',' + fmt(b.y) + ' ' + fmt(b.w) + '×' + fmt(b.h) + ')');
    }
  }
  for (const s of ink.swatches) {
    if (s.box.w < 0.5 && s.kind.indexOf('line') !== 0) {
      fails.push(plate.file + ' legend swatch ' + s.kind + ' has an empty box');
    }
  }
  return fails;
}

// §11.13: a swatch shows the fill role and the border role of its element.
function checkSwatchForms(plate, ink, roles) {
  const fails = [];
  const own = s => s.kind.split(':')[0];
  for (const s of ink.swatches) {
    const k = own(s);
    if (k === 'junction') {
      // SPEC §13: a junction swatch is a circle of Ø 20 — not a rectangle that
      // happens to be 20 across.
      if (s.circle !== 1) {
        fails.push(plate.file + ' junction swatch ' + s.kind + ' holds ' + s.circle + ' circles, not 1');
      }
      const r = s.box.w / 2;
      if (Math.abs(s.box.w - s.box.h) > 0.5 || Math.abs(r - 10) > 0.5) {
        fails.push(plate.file + ' junction swatch ' + s.kind + ' is ' + fmt(s.box.w) + '×' + fmt(s.box.h) + ', not Ø 20');
      }
      continue;
    }
    if (k === 'line') continue;
    if (s.fill && s.border && s.fill === s.border) {
      fails.push(plate.file + ' ' + k + ' swatch "' + s.label + '" takes its fill from its border role (' + s.fill + ')');
    }
    if (s.fill && (!s.fillRole || s.fillRole !== s.fill)) {
      fails.push(plate.file + ' ' + k + ' swatch "' + s.label + '" fill ' + s.fill + ' != role ' + s.fillRole);
    }
    if (s.border && (!s.borderRole || s.borderRole !== s.border)) {
      fails.push(plate.file + ' ' + k + ' swatch "' + s.label + '" border ' + s.border + ' != role ' + s.borderRole);
    }
    if (s.strokeWidth !== undefined && Math.abs(s.strokeWidth - 2) > 0.05) {
      fails.push(plate.file + ' ' + k + ' swatch "' + s.label + '" stroke ' + s.strokeWidth + ' != 2');
    }
    if (k === 'status' && s.label === 'Nouveau' && !s.dash) {
      fails.push(plate.file + ' status swatch "Nouveau" has no dash array');
    }
    if (k === 'composition' && s.rects !== 2) {
      fails.push(plate.file + ' composition swatch holds ' + s.rects + ' rectangles, not 2');
    }
  }
  // SPEC §13: a legend that carries a « Jonctions » section carries both
  // junction swatches, and « ou » and « et » must not share a fill: one is the
  // junction fill, the other the junction border colour.
  const hasJunctions = ink.legendTexts.some(t => /JONCTIONS/i.test(t.label));
  const or = ink.swatches.find(s => s.kind === 'junction:or');
  const and = ink.swatches.find(s => s.kind === 'junction:and');
  if (hasJunctions && (!or || !and)) {
    const shown = [or ? '« ou »' : null, and ? '« et »' : null].filter(Boolean);
    fails.push(plate.file + ' the « Jonctions » legend paints ' +
      (shown.length ? 'only ' + shown.join(' and ') : 'neither junction swatch'));
  }
  if (or && and && or.fill === and.fill) {
    fails.push(plate.file + ' the two junction swatches share the fill ' + or.fill);
  }
  return fails;
}

// §11.14: each link end touches the painted outline of its node (≤ 1 px).
function checkEndContact(plate, ink) {
  const fails = [];
  // Both sides are in screen space, and the plate is painted with a viewBox
  // equal to its pixel size, so 1 screen px is 1 painted px.
  const tol = 1;
  const nodes = new Map(ink.nodes.map(n => [n.id, n.pts]));
  for (const l of ink.links) {
    for (const [side, id, p] of [['p0', l.from, l.p0], ['p1', l.to, l.p1]]) {
      if (!id) continue;
      const outline = nodes.get(id);
      if (!outline) { fails.push(plate.file + ' link ' + l.id + ' ' + side + ' names no painted node ' + id); continue; }
      let best = Infinity;
      for (const q of outline) {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d < best) best = d;
      }
      if (best > tol) {
        fails.push(plate.file + ' link ' + l.id + ' ' + side + ' at ' + fmt(p[0]) + ',' + fmt(p[1]) +
          ' is ' + fmt(best) + ' px from the outline of ' + id);
      }
    }
  }
  return fails;
}

// The recipe's own registry, carried into plate units by the ink probe: a
// node is found by kind (and id), a link by the nodes it joins.
function regNode(ink, kind, filter) {
  return ink.geo.nodes.filter(n => n.kind === kind && (!filter || filter(n)));
}

// §11.15: a gateway is a 36 × 36 rhombus centred on its SPEC centre, with a
// two-sub-path X whose own box is 12 × 12 on the same centre.
const GATEWAYS = { G1: [290, 382], G2: [490, 242] };
function checkGateways(plate, ink) {
  const fails = [];
  for (const g of ink.gateways) {
    const want = GATEWAYS[g.id];
    if (!want) continue;
    const cx = g.box.x + g.box.w / 2, cy = g.box.y + g.box.h / 2;
    if (Math.abs(g.box.w - 36) > 0.5 || Math.abs(g.box.h - 36) > 0.5) {
      fails.push(plate.file + ' gateway ' + g.id + ' box ' + fmt(g.box.w) + '×' + fmt(g.box.h) + ', not 36×36');
    }
    if (Math.abs(cx - want[0]) > 0.5 || Math.abs(cy - want[1]) > 0.5) {
      fails.push(plate.file + ' gateway ' + g.id + ' centred ' + fmt(cx) + ',' + fmt(cy) + ', not ' + want.join(','));
    }
  }
  for (const m of ink.markers) {
    const want = GATEWAYS[m.id];
    if (!want) continue;
    const cx = m.box.x + m.box.w / 2, cy = m.box.y + m.box.h / 2;
    if (Math.abs(m.box.w - 12) > 0.5 || Math.abs(m.box.h - 12) > 0.5 || Math.abs(cx - want[0]) > 0.5 || Math.abs(cy - want[1]) > 0.5) {
      fails.push(plate.file + ' gateway ' + m.id + ' marker box ' + fmt(m.box.w) + '×' + fmt(m.box.h) +
        ' centred ' + fmt(cx) + ',' + fmt(cy) + ', not 12×12 on ' + want.join(','));
    }
    if (m.subPaths !== 2) fails.push(plate.file + ' gateway ' + m.id + ' marker has ' + m.subPaths + ' sub-paths, not 2');
  }
  return fails;
}

// §11.16: no hidden text, and the T-M10 header bands where SPEC §10 puts them.
const T_M10_HEADERS = [[16, 172, 28, 280, 'pool'], [44, 172, 28, 140, 'lane'], [44, 312, 28, 140, 'lane']];
function checkHiddenText(plate, ink) {
  const fails = [];
  for (const s of ink.hidden) fails.push(plate.file + ' text "' + s + '" is hidden under another shape');
  if (plate.target === 'T-M10') {
    for (const [x, y, w, h, kind] of T_M10_HEADERS) {
      const got = ink.headers.find(b => Math.abs(b.box.x - x) <= 0.5 && Math.abs(b.box.y - y) <= 0.5 &&
        Math.abs(b.box.w - w) <= 0.5 && Math.abs(b.box.h - h) <= 0.5 && b.kind === kind);
      if (!got) {
        fails.push(plate.file + ' no ' + kind + ' header band at ' + x + ',' + y + ' ' + w + '×' + h + ' (found ' +
          ink.headers.map(b => b.box.x + ',' + b.box.y + ' ' + b.box.w + '×' + b.box.h).join(' / ') + ')');
      }
    }
  }
  return fails;
}

// §11.17: the six Sankey bands are the SPEC §11.2 table, and every node's
// incoming and outgoing thicknesses sum to its height.
const SANKEY_BANDS = {
  'guichet>reservees': [72, 352, 76, 192, 76, 192],
  'guichet>refusees': [72, 352, 192, 216, 284, 308],
  'enligne>reservees': [72, 352, 232, 308, 192, 268],
  'enligne>refusees': [72, 352, 308, 332, 308, 332],
  'reservees>retirees': [368, 648, 76, 244, 76, 244],
  'reservees>annulees': [368, 648, 244, 268, 260, 284]
};
function checkSankey(plate, ink, data) {
  const fails = [];
  // The band table belongs to the Sankey plate alone (§11.17).
  if (!data) return fails;
  const seen = new Set();
  for (const b of ink.bands) {
    const want = SANKEY_BANDS[b.key];
    seen.add(b.key);
    if (!want) { fails.push(plate.file + ' unknown band ' + b.key); continue; }
    // SPEC §11.17: « an empty box fails » — a band path built from an undefined
    // value has a NaN or zero extent, and every comparison against a NaN is
    // false, so the corner loop below would pass it silently.
    const empty = [b.box.x, b.box.y, b.box.w, b.box.h].every(Number.isFinite) === false ||
      b.box.w <= 0 || b.box.h <= 0;
    if (empty) {
      fails.push(plate.file + ' band ' + b.key + ' box ' + fmt(b.box.w) + '×' + fmt(b.box.h) + ' is empty');
      continue;
    }
    // The four corners of the painted capsule are compared with the SPEC §11.2
    // table: the source face carries (sy0, sy1) and the target face (dy0, dy1).
    // A band drawn from a wrong y range moves one of them.
    const [x0, x1, sy0, sy1, dy0, dy1] = want;
    const got = { left: b.corners.left, right: b.corners.right };
    const corners = [['x0', b.box.x, x0], ['x1', b.box.x + b.box.w, x1],
      ['left top', got.left.top, sy0], ['left bottom', got.left.bottom, sy1],
      ['right top', got.right.top, dy0], ['right bottom', got.right.bottom, dy1]];
    for (const [what, value, expect] of corners) {
      if (Math.abs(value - expect) > 0.5) {
        fails.push(plate.file + ' band ' + b.key + ' ' + what + ' is ' + fmt(value) + ', not ' + expect);
      }
    }
  }
  for (const k of Object.keys(SANKEY_BANDS)) if (!seen.has(k)) fails.push(plate.file + ' band ' + k + ' is not painted');
  if (data) {
    const px = 2; // charts.cjs paints 2 px per unit of flow
    for (const n of data.nodes) {
      // SPEC §11.17: the outgoing thicknesses sum to the node height, and so do
      // the incoming ones. A source has no incoming band and a sink no
      // outgoing one, so each side is checked only when it carries a band.
      const outLinks = data.links.filter(l => l.from === n.id);
      const inLinks = data.links.filter(l => l.to === n.id);
      const out = outLinks.reduce((s, l) => s + (l.fromY[1] - l.fromY[0]), 0);
      const inc = inLinks.reduce((s, l) => s + (l.toY[1] - l.toY[0]), 0);
      const h = n.value * px;
      if (outLinks.length && out !== h) {
        fails.push(plate.file + ' node ' + n.id + ' is ' + h + ' px high but sends ' + out + ' px');
      }
      if (inLinks.length && inc !== h) {
        fails.push(plate.file + ' node ' + n.id + ' is ' + h + ' px high but receives ' + inc + ' px');
      }
    }
  }
  return fails;
}

// §11.18: one grouping tab per band and per grouping stub, at the frame's
// top-left corner, 128 high on a band and 24 on a stub, ± 0.5; its kind label
// lies inside the tab.
function checkTabs(plate, ink, geo) {
  const fails = [];
  // A band tab is 128 high and as wide as its label asks for; a stub tab is
  // 24 high and as wide as « REGROUPEMENT » asks for. Only the height and the
  // corner are fixed, so the width comes from the registry.
  const want = [];
  for (const n of regNode(ink, 'band')) want.push({ w: null, h: 128, x: n.box.x, y: n.box.y, kind: 'band' });
  for (const n of regNode(ink, 'stub')) {
    // Both sides are registry-local units. A row carries two stubs at the same
    // y, so the tab is matched on its own corner, not on its y alone.
    const t = (geo.tabs || []).find(t => t.kind === 'stub' &&
      Math.abs(t.y - n.box.y) < 0.5 && Math.abs(t.x - n.box.x) < 0.5);
    if (t) want.push({ w: t.w, h: t.h, x: n.box.x, y: n.box.y, kind: 'stub' });
  }
  const got = ink.tabs.filter(t => t.kind === 'band' || t.kind === 'stub');
  if (got.length !== want.length) {
    fails.push(plate.file + ' ' + got.length + ' painted tabs for ' + want.length + ' groupings');
  }
  for (const wnt of want) {
    const hit = got.find(t => Math.abs(t.box.x - wnt.x) <= 1 && Math.abs(t.box.y - wnt.y) <= 1 &&
      Math.abs(t.box.h - wnt.h) <= 1 && t.kind === wnt.kind &&
      (wnt.w === null || Math.abs(t.box.w - wnt.w) <= 1));
    if (!hit) {
      fails.push(plate.file + ' no painted ' + wnt.kind + ' tab at ' + fmt(wnt.x) + ',' + fmt(wnt.y) + ' ' + fmt(wnt.h) +
        ' high (found ' + got.map(t => t.kind + '@' + fmt(t.box.x) + ',' + fmt(t.box.y) + ' ' + fmt(t.box.w) + '×' + fmt(t.box.h)).join(' / ') + ')');
    }
  }
  return fails;
}

// §11.19: a hollow end is filled with the innermost surface that contains it.
function checkHollowFills(plate, ink, geo, roles) {
  const fails = [];
  const rv = ink.roles || {};
  const inside = (r, p) => p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h;
  const pick = (kinds, tip) => ink.geo.nodes.find(n => kinds.includes(n.kind) && inside(n.box, tip));
  for (const h of ink.fills) {
    let key = 'page';
    const legend = pick(['legend'], h.tip);
    const cont = pick(['container'], h.tip);
    const band = pick(['band', 'zone'], h.tip);
    if (legend) key = 'card.surface';
    else if (cont) key = 'am.application.fill';
    else if (band) key = band.kind === 'band' ? 'am.grouping.fill' : 'zone.surface2';
    const want = rv[key] || roles[key];
    if (h.fill !== want) {
      fails.push(plate.file + ' hollow ' + h.k + ' at ' + fmt(h.tip[0]) + ',' + fmt(h.tip[1]) + ' filled ' + h.fill + ' != ' + key + ' ' + want);
    }
  }
  return fails;
}

// §11.20: painted strokes, the 1.75 ratio, the 1.25 floor above s 0.357 and
// the 5 px ceiling everywhere.
function checkStrokes(plate, ink) {
  const fails = [];
  // B-16 scopes the painted-stroke rule to the r7 plates (T-M1, T-M2, T-M3,
  // T-M4, T-M9) and T-M8. BPMN and the charts carry their own painted stroke
  // spec, so they report nothing here rather than a made-up ratio.
  if (!['T-M1', 'T-M2', 'T-M3', 'T-M4', 'T-M8', 'T-M9'].includes(plate.target)) return fails;
  const link = ink.linksSw.length ? Math.max.apply(null, ink.linksSw) : null;
  // The recipe names the outline its elements are drawn with (`geo.borderKind`):
  // a card plate measures cards, T-M8 measures stubs.
  const kind = ink.geo.borderKind;
  const out = ink.outline.find(o => o.kind === kind) || ink.outline[0];
  const border = out ? out.sw : null;
  plate.painted = { paintedLink: link, paintedBorder: border };
  if (link === null || border === null) {
    plate.painted = null;
    return fails;
  }
  const ratio = link / border;
  if (Math.abs(ratio - 1.75) > 0.0875) {
    fails.push(plate.file + ' paintedLink/paintedBorder ' + fmt(ratio) + ' != 1.75 ± 5 % (' + fmt(link) + '/' + fmt(border) + ')');
  }
  if (plate.scale >= 0.357 && link < 1.25 - 1e-9) {
    fails.push(plate.file + ' paintedLink ' + fmt(link) + ' px < 1.25 px at scale ' + plate.scale);
  }
  if (link > 5) fails.push(plate.file + ' paintedLink ' + fmt(link) + ' px > 5 px');
  return fails;
}

// §11.21: on the 720-wide plates the figure starts below the heading rule.
function checkBody(plate, ink) {
  const fails = [];
  if (plate.frame !== '720') return fails;
  if (!ink.body) { fails.push(plate.file + ' has no data-body group'); return fails; }
  if (ink.body.y < 44.5 - 1e-9) {
    fails.push(plate.file + ' data-body starts at y ' + fmt(ink.body.y) + ' < 44.5 (heading rule at y 44)');
  }
  return fails;
}

// §11.22: each T-M8 caption is one text with two tspans, so the gap after
// « · » is the font's own spacing on every row.
function checkCaptions(plate, svg) {
  const fails = [];
  if (plate.target !== 'T-M8') return fails;
  const re = /<text x="16" y="([\d.]+)"[^>]*data-caption="(\d+)">(.*?)<\/text>/g;
  const rows = [];
  let m;
  while ((m = re.exec(svg)) !== null) rows.push({ y: Number(m[1]), i: Number(m[2]), body: m[3] });
  if (rows.length !== 15) fails.push(plate.file + ' ' + rows.length + ' caption runs with two tspans, not 15');
  for (const r of rows) {
    const spans = (r.body.match(/<tspan/g) || []).length;
    if (spans !== 2) fails.push(plate.file + ' caption ' + r.i + ' holds ' + spans + ' tspans, not 2');
    if (!/ · /.test(r.body)) fails.push(plate.file + ' caption ' + r.i + ' has no " · " separator');
  }
  return fails;
}

// §11 check 24: the envelope of every end is the `len × wid` of SPEC §8, its
// front on the contact point. The sizes are typed here, from SPEC, and not read
// from `ENDS`: a check that reads the recipe's own numbers back would pass
// whatever the recipe draws.
const END_ENVELOPE_TYPED = {
  'arrow': { len: 14.8, wid: 12.4 },
  'arrow-open': { len: 12.95, wid: 12.95 },
  'arrow-open-sm': { len: 10.15, wid: 10.15 },
  'arrow-half-open': { len: 12.95, wid: 6.475 },
  'triangle-hollow': { len: 15.05, wid: 15.05 },
  'diamond-filled': { len: 16.1, wid: 10.15 },
  'diamond-hollow': { len: 16.1, wid: 10.15 },
  'dot-filled': { len: 9.1, wid: 9.1 }
};

function checkEndEnvelope(plate, ink, report) {
  const fails = [];
  const byWord = new Map();
  for (const e of ink.ends || []) {
    const w = END_ENVELOPE_TYPED[e.word];
    if (!w) { fails.push(plate.file + ' data-end "' + e.word + '" is not one of the eight end words of SPEC §8'); continue; }
    if (!e.child) { fails.push(plate.file + ' data-end ' + e.word + ' holds no painted child ' + (e.err || '')); continue; }
    // The scan reads the end group's user space, the space the SPEC §8 paths
    // are written in, so the extremes are already the units of this check.
    // `outline` is the painted width of the stroke there: the authored 2.1
    // times the child matrix, which carries the plate scale.
    const half = e.word === 'arrow-half-open';
    const envX = e.x1 - e.x0, envY = e.y1 - e.y0;
    const wid = half ? -e.y0 : envY;
    if (Math.abs(envX - w.len) > 0.15) {
      fails.push(plate.file + ' end ' + e.word + ' painted ' + fmt(envX) + ' × ' + fmt(wid) +
        ', length ' + fmt(envX) + ' != ' + w.len + ' ± 0.15');
    }
    if (Math.abs(wid - w.wid) > 0.15) {
      fails.push(plate.file + ' end ' + e.word + ' painted ' + fmt(envX) + ' × ' + fmt(wid) +
        ', width ' + fmt(wid) + ' != ' + w.wid + ' ± 0.15');
    }
    if (half && e.y1 > 1.75) {
      fails.push(plate.file + ' end ' + e.word + ' paints to y ' + fmt(e.y1) + ' past the link axis, not ≤ 1.75');
    }
    // The front is the eastmost painted point the sweep read, outline and
    // joins included: nothing of the end may cross the contact point.
    const front = e.front;
    if (front === null || front < -0.15 || front > 0.05) {
      fails.push(plate.file + ' end ' + e.word + ' front at ' + (front === null ? 'no paint' : fmt(front)) +
        (front !== null && front > 0.05 ? ', ' + fmt(front) + ' past the contact point (SPEC §2: no end paints beyond it)' : '') +
        ', not −0.15 to 0.05');
    }
    if (!half && Math.abs(e.y0 + e.y1) > 0.1) {
      fails.push(plate.file + ' end ' + e.word + ' is not centred on the link axis: y ' + fmt(e.y0) + ' to ' + fmt(e.y1));
    }
    // SPEC §8 H-3: two ends of one word on one plate are the same shape and the
    // same paint but for the fill, so one scan per word is enough.
    const seen = byWord.get(e.word);
    if (!seen) byWord.set(e.word, e);
    else if (seen.d !== e.d || seen.filled !== e.filled || seen.stroked !== e.stroked) {
      fails.push(plate.file + ' the two ends ' + e.word + ' do not share their markup but for the fill');
    }
    if (report) {
      report.push({
        plate: plate.file, word: e.word, len: w.len, wid: w.wid, scale: fmt(e.scale),
        paintedLen: fmt(envX), paintedWid: fmt(wid), front: fmt(front),
        pxLen: fmt(envX * e.scale), pxWid: fmt(wid * e.scale)
      });
    }
  }
  return fails;
}

// §11 check 25: the T-M5 legend row is the SPEC §11.1 (F-28) layout — laid out
// from x 696, swatch then label, gaps 4 and 12, slots from true metrics.
function checkChartLegend(plate, ink, report) {
  const fails = [];
  if (plate.target !== 'T-M5') return fails;
  const L = ink.chartLegend;
  if (!L) return [plate.file + ' paints no data-chart-legend group'];
  if (L.groups !== 1) return [plate.file + ' paints ' + L.groups + ' data-chart-legend groups, not 1'];
  const right = L.box.x + L.box.w, left = L.box.x;
  if (Math.abs(right - 696) > 0.5) {
    fails.push(plate.file + ' legend row ends at x ' + fmt(right) + ', not 696 ± 0.5 (' + fmt(696 - right) + ' short)');
  }
  if (left < 56) fails.push(plate.file + ' legend row starts at x ' + fmt(left) + ' < 56');
  if (L.box.y < 45 || L.box.y + L.box.h > 72) {
    fails.push(plate.file + ' legend row spans y ' + fmt(L.box.y) + ' to ' + fmt(L.box.y + L.box.h) + ', not inside 45 to 72');
  }
  const want = ['Hausse', 'Baisse', 'Total'];
  const entries = L.entries.slice().sort((a, b) => (a.rect ? a.rect.x : 0) - (b.rect ? b.rect.x : 0));
  if (entries.length !== 3) fails.push(plate.file + ' legend row holds ' + entries.length + ' entries, not 3');
  entries.forEach((e, i) => {
    const name = e.text ? e.text.label : '#' + i;
    if (!e.rect || !e.text) { fails.push(plate.file + ' legend entry "' + name + '" holds no rect and text pair'); return; }
    if (e.tagOrder.join(',') !== 'rect,text') {
      fails.push(plate.file + ' legend entry "' + name + '" paints its ' + e.tagOrder.join(' then ') + ', not its swatch then its label');
    }
    if (Math.abs(e.rect.w - 10) > 0.5 || Math.abs(e.rect.h - 10) > 0.5) {
      fails.push(plate.file + ' legend entry "' + name + '" swatch ' + fmt(e.rect.w) + '×' + fmt(e.rect.h) + ', not 10×10');
    }
    if (Math.abs(e.rect.x - Math.round(e.rect.x)) > 0.01) {
      fails.push(plate.file + ' legend entry "' + name + '" swatch at x ' + fmt(e.rect.x) + ', not on a whole px');
    }
    if (Math.abs(e.rect.y - 52) > 0.5 || Math.abs(e.rect.y + e.rect.h - 62) > 0.5) {
      fails.push(plate.file + ' legend entry "' + name + '" swatch spans y ' + fmt(e.rect.y) + ' to ' + fmt(e.rect.y + e.rect.h) + ', not 52 to 62');
    }
    if (Math.abs(e.text.baseline - 61) > 0.01) {
      fails.push(plate.file + ' legend entry "' + name + '" label baseline ' + fmt(e.text.baseline) + ', not 61');
    }
    const gap = e.text.x - (e.rect.x + e.rect.w);
    if (gap < 4 - 0.5 || gap > 5 + 0.5) {
      fails.push(plate.file + ' legend entry "' + name + '" label starts ' + fmt(gap) + ' px after its swatch, not 4 to 5');
    }
    const next = entries[i + 1];
    if (next && next.rect) {
      const between = next.rect.x - (e.text.x + e.text.w);
      if (Math.abs(between - 12) > 0.5) {
        fails.push(plate.file + ' legend entry "' + name + '" to the next swatch is ' + fmt(between) + ' px, not 12 ± 0.5');
      }
    }
  });
  for (let i = 0; i < want.length && i < entries.length; i++) {
    const got = entries[i].text ? entries[i].text.label : '';
    if (got !== want[i]) fails.push(plate.file + ' legend entry #' + (i + 1) + ' is « ' + got + ' », not « ' + want[i] + ' »');
  }
  if (report) {
    report.push({
      plate: plate.file, box: [fmt(left), fmt(L.box.y), fmt(right), fmt(L.box.y + L.box.h)],
      entries: entries.map(e => ({
        label: e.text ? e.text.label : '', swatch: e.rect ? [fmt(e.rect.x), fmt(e.rect.x + e.rect.w)] : null,
        text: e.text ? [fmt(e.text.x), fmt(e.text.x + e.text.w)] : null,
        gap: e.text && e.rect ? fmt(e.text.x - (e.rect.x + e.rect.w)) : null
      }))
    });
  }
  return fails;
}

// §11.23: the directory equals the manifest, read back from disk.
function checkManifest(diskDir, manifestPath, blockedPath, activeCount, totalCount) {
  const fails = [];
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const pngs = fs.readdirSync(diskDir).filter(f => f.endsWith('.png')).sort();
  const entries = manifest.map(e => e.file.replace(/^plates\//, '')).sort();
  if (entries.length !== activeCount) fails.push('manifest holds ' + entries.length + ' entries for ' + activeCount + ' rendered plates');
  if (activeCount === totalCount && entries.length !== 19) fails.push('nothing is stopped: the manifest must hold 19 entries, it holds ' + entries.length);
  for (const e of manifest) {
    const name = e.file.replace(/^plates\//, '');
    const p = path.join(diskDir, name);
    if (!fs.existsSync(p)) { fails.push(name + ' has a manifest entry but no file'); continue; }
    const buf = fs.readFileSync(p);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (sha !== e.sha256) fails.push(name + ' sha256 on disk ' + sha.slice(0, 12) + '… != manifest ' + e.sha256.slice(0, 12) + '…');
    if (buf.length !== e.size) fails.push(name + ' size on disk ' + buf.length + ' != manifest ' + e.size);
  }
  for (const p of pngs) if (!entries.includes(p)) fails.push(p + ' is on disk but absent from the manifest');
  if (activeCount === totalCount && fs.existsSync(blockedPath)) fails.push('blocked.json is present although nothing is stopped');
  return fails;
}

async function main() {
  const fails = [];
  const typography = {};
  // the measured rows of §11 checks 24 and 25, for the report
  const round5 = { ends: [], legend: [] };
  const svgByFile = new Map();
  const geoByFile = new Map();

  // Plates stopped by a SPEC contradiction (RECIPE §13). They are not rendered:
  // a plate that cannot hold its mandated label is reported, not improvised.
  const ACTIVE = PLATES.filter(p => !BLOCKED[p.file]);
  for (const file of Object.keys(BLOCKED)) {
    console.error('BLOCKED ' + file + ': ' + BLOCKED[file]);
  }

  // --- §3 measure pass: the slot sizes come from true text metrics ----------
  // Pass 0 records every (string, size, weight, letter-spacing) the plates ask
  // for, with the widthOf estimate standing in. Chromium then measures them,
  // and the layout pass sizes pills, badges, legend columns, tabs and the
  // heading from the true widths. RECIPE §3 makes getComputedTextLength the
  // authority; the §11.2 check stays the final gate.
  const M = measure.table();
  const record = { light: loadRoles('light', M), dark: loadRoles('dark', M) };
  for (const p of ACTIVE) {
    const built = record[p.theme];
    const roles = Object.assign({}, built.roles, { _dashDashed: built.numbers.linkDashDashed, _dashDotted: built.numbers.linkDashDotted });
    p.fn(roles, built.numbers);
  }
  const rolesOf = theme => {
    const { roles, numbers } = layout[theme];
    return { roles: Object.assign({}, roles, { _dashDashed: numbers.linkDashDashed, _dashDotted: numbers.linkDashDotted }), numbers };
  };
  let layout = null;

  const results = new Map(); // file -> {bytes, palette}
  let run1 = null, run2 = null;

  const runPass = async (page) => {
    const rendered = await renderAll(ACTIVE, svgByFile, geoByFile, page, p => rolesOf(p.theme).roles);
    const buffers = new Map();
    for (const p of ACTIVE) {
      const { shot, metrics, ink } = rendered.get(p.file);
      const geo = geoByFile.get(p.file);
      const { roles } = rolesOf(p.theme);
      // §11.1 size
      const sz = pngSize(shot);
      if (sz.w !== p.w || sz.h !== p.h) fails.push(p.file + ' screenshot size ' + sz.w + 'x' + sz.h + ' != ' + p.w + 'x' + p.h);
      // §11.2 text fit + clipped
      for (const r of metrics.runs) {
        if (r.len > r.slot + 0.5) fails.push(p.file + ' text over slot: "' + r.label + '" len ' + r.len.toFixed(1) + ' > slot ' + r.slot);
        if (r.clipped) fails.push(p.file + ' clipped text: "' + r.label + '"');
      }
      // §11 silhouette bbox + legend entry inside its frame
      fails.push(...checkSilhouettes(p, metrics));
      fails.push(...checkLegendEntries(p, metrics));
      // §11.11 to §11.23, the round-4 checks, on the painted page
      fails.push(...checkLegendContents(p, ink));
      fails.push(...checkSwatchForms(p, ink, roles));
      fails.push(...checkEndContact(p, ink));
      fails.push(...checkGateways(p, ink));
      fails.push(...checkHiddenText(p, ink));
      fails.push(...checkSankey(p, ink, geo && geo.sankey));
      fails.push(...checkTabs(p, ink, geo));
      fails.push(...checkHollowFills(p, ink, geo, roles));
      fails.push(...checkStrokes(p, ink));
      fails.push(...checkBody(p, ink));
      // §11 checks 24 and 25 of round 5: the painted end envelopes and the T-M5
      // legend row. The measured rows are kept for checks-round5.json.
      fails.push(...checkEndEnvelope(p, ink, round5.ends));
      fails.push(...checkChartLegend(p, ink, round5.legend));
      // §11.3 painted font floor (specimen/BPMN/chart)
      const minFont = metrics.runs.length ? Math.min(...metrics.runs.map(r => r.min)) : 0;
      typography[p.file] = {
        minPaintedFont: Math.round(minFont * 100) / 100, paintedCount: metrics.runs.length,
        paintedLink: p.painted ? fmt(p.painted.paintedLink) : null,
        paintedBorder: p.painted ? fmt(p.painted.paintedBorder) : null
      };
      const floorApplies = ['M-11', 'B-07', 'C-04', 'C-05'].includes(p.family);
      if (floorApplies && minFont < 10.999) fails.push(p.file + ' painted font ' + minFont.toFixed(2) + ' < 10.999');
      // compact + palette fidelity (§10.5)
      const transparent = p.theme === 'light';
      let bytes = compact(shot, 60, transparent);
      let palette = 60;
      const dev = colourDeviation(shot, bytes, p.w, p.h);
      if (dev > 2) {
        console.error(p.file + ' palette deviation ' + dev + ' > 2, rerunning at 128');
        bytes = compact(shot, 128, transparent);
        palette = 128;
      }
      const s2 = pngSize(bytes);
      if (s2.w !== p.w || s2.h !== p.h) fails.push(p.file + ' final size ' + s2.w + 'x' + s2.h);
      buffers.set(p.file, { bytes, palette });
    }
    return buffers;
  };

  await withBrowser(async (browser) => {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1400 }, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'reduce' });
    await page.route(/^https?:/, r => r.abort());

    // §3 fill: true metrics for every string the plates asked for.
    const measured = await measure.fill(M, page);
    console.error('measured ' + measured + ' strings in Chromium (§3), ' + M.misses().length + ' unmeasured');
    if (M.misses().length) throw new Error('unmeasured strings: ' + M.misses().length);

    // layout pass: final SVGs, sized from the measured widths.
    layout = { light: loadRoles('light', M), dark: loadRoles('dark', M) };
    for (const p of ACTIVE) {
      const { roles, numbers } = rolesOf(p.theme);
      // A plate may hand its band table back beside the registry rather than in
      // it (`sankey`), so check 17 reads the data the bands were drawn from and
      // never a second copy of the SPEC §11.2 table.
      const built = p.fn(roles, numbers);
      const { body, geo } = built;
      if (built.sankey) geo.sankey = built.sankey;
      const svg = frameSvg(p, body, roles);
      svgByFile.set(p.file, svg);
      geoByFile.set(p.file, geo);
      fails.push(...checkGeometry(p, geo));
      fails.push(...checkSvgColors(svg, roles, p.file));
      fails.push(...checkSvgMarkers(svg, p.file));
      fails.push(...checkSvgParse(p, svg));
      fails.push(...checkCaptions(p, svg));
      fails.push(...await checkSvgParses(page, p, svg));
      // M-11 end-words presence (SPEC §8 acceptance 5)
      if (p.target === 'T-M8') {
        const words = ['arrow', 'none', 'arrow-open', 'arrow-open-sm', 'arrow-half-open', 'triangle-hollow', 'diamond-filled', 'diamond-hollow', 'dot-filled'];
        for (const wd of words) if (!svg.includes(wd)) fails.push(p.file + ' missing end word ' + wd);
      }
    }
    if (fails.length) {
      for (const f of fails) console.error('GEOMETRY/SVG FAIL: ' + f);
      throw new Error('geometry/svg checks failed: ' + fails.length);
    }

    run1 = await runPass(page);
    // determinism (§11.8): second consecutive pass in the same session
    run2 = await runPass(page);
  });

  if (fails.length) {
    for (const f of fails) console.error('RENDER FAIL: ' + f);
    throw new Error('render checks failed: ' + fails.length);
  }
  for (const p of ACTIVE) {
    const h1 = crypto.createHash('sha256').update(run1.get(p.file).bytes).digest('hex');
    const h2 = crypto.createHash('sha256').update(run2.get(p.file).bytes).digest('hex');
    if (h1 !== h2) throw new Error(p.file + ' nondeterministic: ' + h1 + ' vs ' + h2);
  }
  console.error('determinism: ' + ACTIVE.length + '/' + PLATES.length + ' byte-identical across two passes');

  fs.mkdirSync(OUT, { recursive: true });
  const tokensCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const manifest = [];
  for (const p of ACTIVE.slice().sort((a, b) => (a.file < b.file ? -1 : 1))) {
    const { bytes, palette } = run1.get(p.file);
    fs.writeFileSync(path.join(OUT, p.file + '.png'), bytes);
    manifest.push({
      file: 'plates/' + p.file + '.png',
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      size: bytes.length,
      family: p.family,
      anchor: 'source-' + p.file,
      target: p.target,
      theme: p.theme,
      width: p.w,
      height: p.h,
      scale: p.scale,
      status: 'proposed',
      tokensCommit,
      palette
    });
  }
  fs.writeFileSync(path.join(OUT, 'plates.manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(OUT, 'typography.json'), JSON.stringify(typography, null, 2) + '\n');
  for (const theme of ['light', 'dark']) {
    const { _measure, ...clean } = layout[theme].roles;
    fs.writeFileSync(path.join(OUT, 'roles.' + theme + '.json'), JSON.stringify(clean, null, 2) + '\n');
  }
  // The measured rows of §11 checks 24 and 25: what the report quotes, read
  // back from the rendered page, never recomputed from the recipe's numbers.
  fs.writeFileSync(path.join(OUT, 'checks-round5.json'), JSON.stringify({ ends: round5.ends, legend: round5.legend }, null, 2) + '\n');
  // Plates stopped by a SPEC contradiction (RECIPE §13): no file, a recorded
  // measurement, so nothing is silently missing from the inventory.
  const blockedList = PLATES.filter(p => BLOCKED[p.file]).map(p => ({
    file: 'plates/' + p.file + '.png', target: p.target, family: p.family, theme: p.theme,
    width: p.w, height: p.h, status: 'blocked', reason: BLOCKED[p.file]
  }));
  if (blockedList.length) {
    fs.writeFileSync(path.join(OUT, 'blocked.json'), JSON.stringify(blockedList, null, 2) + '\n');
  } else if (fs.existsSync(path.join(OUT, 'blocked.json'))) {
    // nothing is blocked any more: drop the stale record of a previous run
    fs.unlinkSync(path.join(OUT, 'blocked.json'));
  }
  console.error('wrote ' + manifest.length + ' plates + manifest + typography.json + roles.*.json' +
    (blockedList.length ? ' + blocked.json (' + blockedList.length + ')' : ''));

  // §11.23: the directory equals the manifest, read back from disk.
  const diskFails = checkManifest(OUT, path.join(OUT, 'plates.manifest.json'), path.join(OUT, 'blocked.json'), ACTIVE.length, PLATES.length);
  if (diskFails.length) {
    for (const f of diskFails) console.error('MANIFEST FAIL: ' + f);
    throw new Error('manifest checks failed: ' + diskFails.length);
  }
}


function checkGeometry(plate, geo) {
  const fails = [];
  const s = plate.scale;
  const isBpmn = plate.target === 'T-M10';
  const endsOf = w => !isBpmn ? (ENDS[w] ? ENDS[w].len : undefined) : BPMN_ENDS[w];
  // r7 segment minimums apply to world-unit plates; BPMN runs are painted px
  const minCheck = !isBpmn;
  // 4: H-5 + segment minimums
  for (const lk of geo.links) {
    const pts = lk.points;
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) segs.push(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]));
    const startLen = endsOf(lk.start), endLen = endsOf(lk.end);
    if (startLen === undefined || endLen === undefined) { fails.push(plate.file + ' ' + lk.id + ' unknown end ' + lk.start + '/' + lk.end); continue; }
    if (startLen > segs[0] / 3) fails.push(plate.file + ' ' + lk.id + ' H-5 start ' + startLen + ' > first/3=' + (segs[0] / 3));
    if (endLen > segs[segs.length - 1] / 3) fails.push(plate.file + ' ' + lk.id + ' H-5 end ' + endLen + ' > last/3=' + (segs[segs.length - 1] / 3));
    if (minCheck) {
      if (segs[0] < 16 + startLen) fails.push(plate.file + ' ' + lk.id + ' first seg ' + segs[0] + ' < ' + (16 + startLen));
      if (segs[segs.length - 1] < 16 + endLen) fails.push(plate.file + ' ' + lk.id + ' last seg ' + segs[segs.length - 1] + ' < ' + (16 + endLen));
      for (let i = 1; i < segs.length - 1; i++) if (segs[i] < 32) fails.push(plate.file + ' ' + lk.id + ' inner seg ' + i + ' = ' + segs[i] + ' < 32');
    }
  }
  // nodes that links must not cross (cards, stubs, legends, containers
  // without membership exemption handled below)
  const solid = geo.nodes.filter(n => ['card', 'stub', 'legend', 'container'].includes(n.kind));
  // A component that sits inside a container is painted inside it (§6): the
  // container's membership is recorded with the container, so a link leaving
  // such a component starts on the container's outer edge (x5, x6).
  const belongsTo = end => {
    const id = end && typeof end === 'object' ? end.id : end;
    return !id ? null : solid.find(n => n.kind === 'container' && (n.members || []).includes(id)) || null;
  };
  // 6: no segment crosses a non-source/target node
  const sameRect = (a, b) => a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  // An endpoint is recorded either as a rect or as the node id (the ink probe
  // needs ids to attach data-from/data-to); resolve both to the same node.
  const endNode = end => {
    if (!end) return null;
    if (typeof end !== 'object') return solid.find(n => n.id === end) || null;
    return end;
  };
  for (const lk of geo.links) {
    const fromNode = endNode(lk.from), toNode = endNode(lk.to);
    for (const n of solid) {
      if (sameRect(fromNode, n) || sameRect(toNode, n)) continue;
      // x5/x6 leave the container itself: the port sits on its edge, so the
      // container counts as an endpoint although the registry holds the card.
      const onEdge = end => !!end && end.w === 0 && end.h === 0 && containsPoint(n, [end.x, end.y]);
      if (onEdge(fromNode) || onEdge(toNode)) continue;
      // membership exemption: a link leaving a member of this container runs
      // along the container's surface until it leaves it.
      if (n.kind === 'container' && (belongsTo(lk.from) === n || belongsTo(lk.to) === n)) continue;
      if (n.kind === 'container') {
        // membership exemption: container allowed if an endpoint is inside it
        const inFrom = fromNode && containsPoint(n, [fromNode.x + fromNode.w / 2, fromNode.y + fromNode.h / 2]);
        const inTo = toNode && containsPoint(n, [toNode.x + toNode.w / 2, toNode.y + toNode.h / 2]);
        if (inFrom || inTo) continue;
      }
      const pts = lk.points;
      for (let i = 0; i < pts.length - 1; i++) {
        if (segIntersectsRectInterior(pts[i], pts[i + 1], n)) {
          fails.push(plate.file + ' ' + lk.id + ' crosses ' + (n.id || n.kind));
          break;
        }
      }
    }
  }
  // 5: L-3 / L-4 pill clearances (painted px >= 4 => world >= 4/s)
  const need = 4 / s;
  const pillRects = geo.pills.map(p => ({ ...p, rect: { x: p.cx - p.w / 2, y: p.cy - p.h / 2, w: p.w, h: p.h } }));
  // zones/bands/containers are containment frames, not obstacles (pills
  // sit on links inside them by construction); tabs stay checked.
  const obstacleNodes = geo.nodes.filter(n => !['zone', 'band', 'container'].includes(n.kind));
  for (const p of pillRects) {
    for (const n of obstacleNodes) {
      const d = rectDist(p.rect, n);
      if (d < need - 1e-9) fails.push(plate.file + ' pill ' + p.linkId + ' vs ' + (n.id || n.kind) + ' dist ' + (d * s).toFixed(2) + ' < 4');
    }
    for (const q of pillRects) {
      if (q.linkId === p.linkId) continue;
      const d = rectDist(p.rect, q.rect);
      if (d < need - 1e-9) fails.push(plate.file + ' pill ' + p.linkId + ' vs pill ' + q.linkId + ' dist ' + (d * s).toFixed(2) + ' < 4');
    }
    for (const tab of geo.tabs) {
      const d = rectDist(p.rect, tab);
      if (d < need - 1e-9) fails.push(plate.file + ' pill ' + p.linkId + ' vs tab dist ' + (d * s).toFixed(2) + ' < 4');
    }
    for (const lk of geo.links) {
      if (lk.id === p.linkId) continue;
      const pts = lk.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const d = segRectDist(pts[i], pts[i + 1], p.rect);
        if (d < need - 1e-9) { fails.push(plate.file + ' pill ' + p.linkId + ' vs foreign seg ' + lk.id + ' dist ' + (d * s).toFixed(2) + ' < 4'); break; }
      }
    }
    // own end base
    const own = geo.links.find(l => l.id === p.linkId);
    if (own) {
      const pts = own.points;
      const uEnd = [(pts[pts.length - 1][0] - pts[pts.length - 2][0]), (pts[pts.length - 1][1] - pts[pts.length - 2][1])];
      const lEnd = Math.hypot(uEnd[0], uEnd[1]) || 1;
      const base = endBase(own.end, pts[pts.length - 1], [uEnd[0] / lEnd, uEnd[1] / lEnd]);
      if (base) {
        const d = segSeg(base[0], base[1], [p.rect.x, p.rect.y], [p.rect.x, p.rect.y + p.rect.h]);
        const dd = Math.min(d,
          pointSeg([p.rect.x + p.rect.w, p.rect.y], base[0], base[1]),
          pointSeg([p.rect.x + p.rect.w, p.rect.y + p.rect.h], base[0], base[1]),
          pointSeg([p.rect.x, p.rect.y + p.rect.h], base[0], base[1]));
        if (dd < need - 1e-9) fails.push(plate.file + ' pill ' + p.linkId + ' vs head base dist ' + (dd * s).toFixed(2) + ' < 4');
      }
    }
  }
  return fails;
}

main().catch(e => { console.error(e); process.exitCode = 1; });