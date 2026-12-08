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

async function renderAll(plateDefs, svgByFile, withB, pageFor) {
  const out = new Map();
  for (const p of plateDefs) {
    const svg = svgByFile.get(p.file);
    await pageFor.setContent('<style>body{margin:0;background:white}svg{display:block}</style>' + svg);
    await pageFor.evaluate(() => document.querySelector('body>svg').getBoundingClientRect());
    const m = await measurePage(pageFor, p.file);
    const shot = await pageFor.locator('body>svg').screenshot();
    out.set(p.file, { shot, metrics: m });
  }
  return out;
}

async function main() {
  const fails = [];
  const typography = {};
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
    const rendered = await renderAll(ACTIVE, svgByFile, null, page);
    const buffers = new Map();
    for (const p of ACTIVE) {
      const { shot, metrics } = rendered.get(p.file);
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
      // §11.3 painted font floor (specimen/BPMN/chart)
      const minFont = metrics.runs.length ? Math.min(...metrics.runs.map(r => r.min)) : 0;
      typography[p.file] = { minPaintedFont: Math.round(minFont * 100) / 100, paintedCount: metrics.runs.length };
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
      const { body, geo } = p.fn(roles, numbers);
      const svg = frameSvg(p, body, roles);
      svgByFile.set(p.file, svg);
      geoByFile.set(p.file, geo);
      fails.push(...checkGeometry(p, geo));
      fails.push(...checkSvgColors(svg, roles, p.file));
      fails.push(...checkSvgMarkers(svg, p.file));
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
  // 6: no segment crosses a non-source/target node
  const sameRect = (a, b) => a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  for (const lk of geo.links) {
    for (const n of solid) {
      if (sameRect(lk.from, n) || sameRect(lk.to, n)) continue;
      if (n.kind === 'container') {
        // membership exemption: container allowed if an endpoint is inside it
        const inFrom = lk.from && containsPoint(n, [lk.from.x + lk.from.w / 2, lk.from.y + lk.from.h / 2]);
        const inTo = lk.to && containsPoint(n, [lk.to.x + lk.to.w / 2, lk.to.y + lk.to.h / 2]);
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