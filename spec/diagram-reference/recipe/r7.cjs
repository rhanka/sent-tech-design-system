// r7 primitives (RECIPE §5, §6). All coordinates in world units.
const { rect, path, esc, widthOf } = require('./draw.cjs');

// draw.cjs `text` has no data-slot; the fit check (§3) needs it on every text.
// Extra local helper added to r7.cjs (see report).
function t(x, y, s, size, opts) {
  opts = opts || {};
  return '<text x="' + x + '" y="' + y + '" fill="' + (opts.color || '#000') + '" ' +
    'font-weight="' + (opts.weight || 400) + '" font-size="' + size + '"' +
    ' text-anchor="' + (opts.anchor || 'start') + '" letter-spacing="' + (opts.space || 0) + '"' +
    ' data-slot="' + (opts.slot !== undefined ? Math.round(opts.slot * 100) / 100 : 9999) + '">' + esc(s) + '</text>';
}

const LINK_W = 3.5; // SPEC §2 S-1, r7
const ELBOW_R = 16; // SPEC §2

function world(tx, ty, s, body) {
  return '<g transform="translate(' + tx + ' ' + ty + ') scale(' + s + ')">' + body + '</g>';
}

// --- ports ---------------------------------------------------------------

function portOf(node, spec) {
  const m = /^([NESW])(@([+-]?\d+(?:\.\d+)?))?$/.exec(spec.trim());
  if (!m) throw new Error('bad port spec: ' + spec);
  const off = m[3] === undefined ? 0 : parseFloat(m[3]);
  const { x, y, w, h } = node;
  let p, dir;
  switch (m[1]) {
    case 'N': p = [x + w / 2 + off, y]; dir = [0, -1]; break;
    // SPEC §4 F-21: the outline of a wave-bottom element crosses mid-width at
    // h − 6, so `S` sits on the painted outline, not on the box bottom.
    case 'S': p = [x + w / 2 + off, y + h - (node.wave ? 6 : 0)]; dir = [0, 1]; break;
    case 'E': p = [x + w, y + h / 2 + off]; dir = [1, 0]; break;
    case 'W': p = [x, y + h / 2 + off]; dir = [-1, 0]; break;
  }
  return { p, dir };
}

// --- route ---------------------------------------------------------------

// Deterministic orthogonal polyline (RECIPE §5): start at the source port,
// apply each via-track in order, close with one last turn so the final
// segment is perpendicular to the target side.
function route(start, end, via) {
  const pts = [start.p];
  const last = () => pts[pts.length - 1];
  for (const v of (via || [])) {
    if (v.axis === 'x') { if (last()[0] !== v.v) pts.push([v.v, last()[1]]); }
    else if (last()[1] !== v.v) pts.push([last()[0], v.v]);
  }
  const P = end.p;
  const L = last();
  const horizontalFinal = end.dir[1] === 0; // target side E/W
  if (L[0] === P[0] && L[1] === P[1]) { /* done */ }
  else if (horizontalFinal) {
    if (L[1] === P[1]) pts.push(P);
    else { pts.push([L[0], P[1]]); pts.push(P); }
  } else {
    if (L[0] === P[0]) pts.push(P);
    else { pts.push([P[0], L[1]]); pts.push(P); }
  }
  // drop consecutive duplicates
  return pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
}

function segLen(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); }

function dirBetween(a, b) {
  const l = segLen(a, b) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

// shorten a polyline end by pullback (in world units)
function shorten(pts, headPull, tailPull) {
  const out = pts.map(p => [p[0], p[1]]);
  if (headPull > 0 && out.length > 1) {
    const d = dirBetween(out[0], out[1]);
    out[0] = [out[0][0] + d[0] * headPull, out[0][1] + d[1] * headPull];
  }
  if (tailPull > 0 && out.length > 1) {
    const n = out.length;
    const d = dirBetween(out[n - 2], out[n - 1]);
    out[n - 1] = [out[n - 1][0] - d[0] * tailPull, out[n - 1][1] - d[1] * tailPull];
  }
  return out;
}

// --- ends (§6, world units for the 3.5 stroke) ------------------------------
//
// A size is the painted envelope of the end, outline included, and its front
// is on the contact point (SPEC §2, §8, F-27): an outlined end is drawn from a
// path set one outline inside its envelope, so what it paints is `len × wid`
// and nothing crosses the contact point.

const ENDS = {
  'arrow': { len: 14.8, wid: 12.4, pull: 13.5, paint: 'filled-link' },
  // path 10.85 × 10.85, its tip 1.05 behind the contact point: 12.95 painted
  // with the 2.1 round-capped outline.
  'arrow-open': { len: 12.95, wid: 12.95, pull: 0, paint: 'open', d: 'M-11.9 -5.425 L-1.05 0 L-11.9 5.425' },
  'arrow-open-sm': { len: 10.15, wid: 10.15, pull: 0, paint: 'open', d: 'M-9.1 -4.025 L-1.05 0 L-9.1 4.025' },
  // the first stroke of `arrow-open`, width measured from the link axis.
  'arrow-half-open': { len: 12.95, wid: 6.475, pull: 0, paint: 'half-open', d: 'M-11.9 -5.425 L-1.05 0' },
  // path 11.652 × 11.652, its tip 2.348 behind the contact point: the miter
  // outline reaches the 15.05 × 15.05 envelope with less than 1.05 to spare.
  'triangle-hollow': { len: 15.05, wid: 15.05, pull: 14, paint: 'hollow-tri', d: 'M-2.348 0 L-14 -5.826 L-14 5.826 Z' },
  'diamond-filled': { len: 16.1, wid: 10.15, pull: 16.1, paint: 'filled-diamond' },
  // path 12.162 × 7.668 centred 8.05 behind the contact point.
  'diamond-hollow': { len: 16.1, wid: 10.15, pull: 14.131, paint: 'hollow-diamond', d: 'M-1.969 0 L-8.05 -3.834 L-14.131 0 L-8.05 3.834 Z' },
  'dot-filled': { len: 9.1, wid: 9.1, pull: 9.1, paint: 'dot' },
  'none': { len: 0, wid: 0, pull: 0, paint: 'none' }
};

// tip: node-edge contact point; u: unit vector in the direction of travel
// (from the line toward the node). Draws the end in world coords. The group
// carries `data-end=<word>` so check 24 can scan the paint in its own space.
function endSvg(word, tip, u, roles, under) {
  const e = ENDS[word];
  if (!e || e.paint === 'none') return '';
  const ang = Math.atan2(u[1], u[0]) * 180 / Math.PI;
  const L = e.len, W = e.wid;
  const g = '<g data-end="' + word + '" transform="translate(' + tip[0] + ' ' + tip[1] + ') rotate(' + ang + ')">';
  const mid = ' data-hollow="' + (tip[0] - u[0] * L / 2) + ' ' + (tip[1] - u[1] * L / 2) + '"';
  switch (e.paint) {
    case 'filled-link':
      return g + '<path d="M0 0 L' + (-L) + ' ' + (-W / 2) + ' L' + (-L) + ' ' + (W / 2) + ' Z" fill="' + roles.link + '"/></g>';
    case 'open':
      return g + '<path d="' + e.d + '" fill="none" stroke="' + roles.link +
        '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></g>';
    case 'half-open':
      return g + '<path d="' + e.d + '" fill="none" stroke="' + roles.link +
        '" stroke-width="2.1" stroke-linecap="round"/></g>';
    case 'hollow-tri':
      return g + '<path' + mid + ' data-k="triangle-hollow" d="' + e.d +
        '" fill="' + under + '" stroke="' + roles.link + '" stroke-width="2.1" stroke-linejoin="miter"/></g>';
    case 'filled-diamond':
      return g + '<path d="M0 0 L' + (-L / 2) + ' ' + (-W / 2) + ' L' + (-L) + ' 0 L' + (-L / 2) + ' ' + (W / 2) +
        ' Z" fill="' + roles.link + '"/></g>';
    case 'hollow-diamond':
      return g + '<path' + mid + ' data-k="diamond-hollow" d="' + e.d +
        '" fill="' + under + '" stroke="' + roles.link + '" stroke-width="2.1" stroke-linejoin="miter"/></g>';
    case 'dot':
      return g + '<circle cx="' + (-L / 2) + '" cy="0" r="' + (W / 2) + '" fill="' + roles.link + '"/></g>';
  }
  return '';
}

// base segment of an end (for clearance checks): [tip - u*len, tip - u*len + perp*w/2]
function endBase(word, tip, u) {
  const e = ENDS[word];
  if (!e || e.paint === 'none') return null;
  if (e.paint === 'dot') return [tip, tip]; // touching point
  const base = [tip[0] - u[0] * e.len, tip[1] - u[1] * e.len];
  const perp = [-u[1], u[0]];
  return [
    [base[0] - perp[0] * e.wid / 2, base[1] - perp[1] * e.wid / 2],
    [base[0] + perp[0] * e.wid / 2, base[1] + perp[1] * e.wid / 2]
  ];
}

// --- link ------------------------------------------------------------------

// Hooks for §11.14: the link id, the two node ids, and the two route ends
// (start, end) BEFORE pullback, in the path's own user space.
function linkHooks(opts) {
  if (!opts.id) return '';
  return ' data-link="' + opts.id + '" data-from="' + (opts.fromId || '') + '" data-to="' + (opts.toId || '') +
    '" data-p0="' + opts.ends[0][0] + ' ' + opts.ends[0][1] + '" data-p1="' + opts.ends[1][0] + ' ' + opts.ends[1][1] + '"';
}

function linkSvg(pts, opts, roles) {
  const dash = opts.dash === 'dashed' ? ' stroke-dasharray="' + roles._dashDashed + '"'
    : opts.dash === 'dotted' ? ' stroke-dasharray="' + roles._dashDotted + '"' : '';
  const P = shorten(pts, ENDS[opts.start].pull, ENDS[opts.end].pull);
  let d = 'M' + P[0][0] + ' ' + P[0][1];
  for (let i = 1; i < P.length - 1; i++) {
    const prev = P[i - 1], c = P[i], next = P[i + 1];
    const dIn = dirBetween(prev, c), dOut = dirBetween(c, next);
    const t = Math.min(ELBOW_R, segLen(prev, c) / 2, segLen(c, next) / 2);
    if (t > 0) {
      d += ' L' + (c[0] - dIn[0] * t) + ' ' + (c[1] - dIn[1] * t);
      d += ' Q' + c[0] + ' ' + c[1] + ' ' + (c[0] + dOut[0] * t) + ' ' + (c[1] + dOut[1] * t);
    } else d += ' L' + c[0] + ' ' + c[1];
  }
  d += ' L' + P[P.length - 1][0] + ' ' + P[P.length - 1][1];
  const hooks = linkHooks(Object.assign({ ends: [pts[0], pts[pts.length - 1]] }, opts));
  let out = '<path d="' + d + '"' + hooks + ' fill="none" stroke="' + roles.link + '" stroke-width="' + LINK_W +
    '" stroke-linecap="butt" stroke-linejoin="round"' + dash + '/>';
  const uStart = dirBetween(P[1] || P[0], P[0]); // toward the start node
  const uEnd = dirBetween(P[P.length - 2] || P[P.length - 1], P[P.length - 1]);
  out += endSvg(opts.start, pts[0], uStart, roles, opts.under);
  out += endSvg(opts.end, pts[pts.length - 1], uEnd, roles, opts.under);
  return out;
}

// Pill (L-1…L-6, r7): width ceil(widthOf(s,18)) + 30, height 30, radius 15.
// The nominal width is kept when the true text fits it; otherwise the box
// grows to ceil(true width) + 30 so the painted text stays inside (§3, §11.2).
function pillGeom(s, measure) {
  const nominal = Math.ceil(widthOf(s, 18)) + 30;
  if (!measure) return { w: nominal, h: 30 };
  const tw = measure.width(s, 18, 400, 0);
  const w = Math.max(nominal, Math.ceil(tw) + 30);
  return { w, h: 30 };
}

function pillR7(cx, cy, s, roles) {
  const { w, h } = pillGeom(s, roles && roles._measure);
  const slot = w - 30;
  return {
    svg: rect(cx - w / 2, cy - h / 2, w, h, roles['label.surface'], roles['label.border'], 15,
      'stroke-width="1"') +
      t(cx, cy + 6.5, s, 18, { anchor: 'middle', color: roles['label.text'], slot }),
    geom: { cx, cy, w, h }
  };
}

// --- card with origin (SPEC §3.1) --------------------------------------------

const STATUS = {
  'existing': null,
  'new': 'NOUVEAU',
  'third-party': 'TIERS'
};

function badgeGeom(word, measured, measure) {
  const tw = widthOf(word, 18) * 1.06 + 0.04 * 18 * word.length;
  const candidates = [Math.ceil(tw)];
  if (measured !== undefined) candidates.push(Math.ceil(measured));
  if (measure) candidates.push(Math.ceil(measure.width(word, 18, 700, 0.04)));
  return { w: Math.max.apply(null, candidates) + 16, h: 24 };
}

function cardOrigin(x, y, spec, roles, numbers, id) {
  // spec: {kicker, title, desc:[lines], status, origin, glyph}
  const W = 352, H = 198;
  const status = spec.status;
  const fill = status === 'new' ? roles['status.new.fill']
    : status === 'third-party' ? roles['status.third.fill'] : roles['card.surface'];
  const border = status === 'new' ? roles['status.new.accent']
    : status === 'third-party' ? roles['status.third.border'] : roles['card.border'];
  const accent = status === 'new' ? roles['status.new.accent']
    : status === 'third-party' ? roles['status.third.border'] : roles['card.border'];
  const dash = status === 'new' ? ' stroke-dasharray="' + numbers.zone.proposedDashArray + '"' : '';
  let svg = rect(x, y, W, H, fill, border, 0, 'stroke-width="2" data-outline="card"' +
    (id ? ' data-node="' + id + '"' : '') + dash);
  // accent bar x [0,6]
  svg += rect(x, y, 6, H, accent, 'none', 0);
  // glyph 52×52 at (12,8), scaled to fit (draw.cjs glyph box is 22 wide)
  const { glyph } = require('./draw.cjs');
  svg += glyph(spec.glyph, x + 12, y + 8, accent, 52 / 22);
  // kicker x 68, baseline 30, slot 276
  svg += t(x + 68, y + 30, spec.kicker, 22, { weight: 400, color: roles['card.text'], slot: 276, space: 0.88 });
  // badge
  if (STATUS[status]) {
    const word = STATUS[status];
    const b = badgeGeom(word, numbers.badgeWidths ? numbers.badgeWidths[word] : undefined, roles._measure);
    const bx = x + 342 - b.w;
    svg += rect(bx, y + 10, b.w, b.h, fill, border, 12, 'stroke-width="2"');
    svg += t(x + 342 - 8, y + 10 + 17.5, word, 18, { weight: 700, anchor: 'end', color: roles['card.text'], slot: b.w - 16, space: 0.72 });
  }
  // title x 68, baseline 68.59
  svg += t(x + 68, y + 68.59, spec.title, 32, { weight: 700, color: roles['card.text'], slot: 274 });
  // description x 10, baselines 106.19 / 137.38, slot 334
  spec.desc.forEach((line, i) => {
    svg += t(x + 10, y + 106.19 + i * 31.19, line, 24, { color: roles['card.text'], slot: 334 });
  });
  // rule y 150.56, x [16,342]
  svg += rect(x + 16, y + 150.56, 326, 1, roles['card.rule'], 'none', 0);
  // origin x 12, baseline 177.56, slot 332
  svg += t(x + 12, y + 177.56, spec.origin, 24, { weight: 700, color: roles['card.text'], slot: 332 });
  return { svg, rect: { x, y, w: W, h: H } };
}

// --- zone (SPEC §3.2) --------------------------------------------------------

function zone(box, level, header, roles) {
  const fill = level === 0 ? roles['zone.surface1'] : roles['zone.surface2'];
  let svg = rect(box.x, box.y, box.w, box.h, fill, roles['zone.border'], 0, 'stroke-width="1.5"');
  const x = box.x + 16, slot = box.w - 32;
  svg += t(x, box.y + 38, 'ZONE', 22, { weight: 400, color: roles['textSecondary'], slot, space: 0.88 });
  svg += t(x, box.y + 76.59, header.title, 32, { weight: 700, color: roles['text'], slot });
  svg += t(x, box.y + 114.19, header.subtitle, 24, { color: roles['textSecondary'], slot });
  svg += rect(x, box.y + 127.5, box.w - 26, 1, roles['rule'], 'none', 0);
  return { svg, rect: { x: box.x, y: box.y, w: box.w, h: box.h } };
}

// --- legend (RECIPE §5) -------------------------------------------------------

// Width a narrow-legend column needs (SPEC §4 F-24): the larger of its section
// title width and 84 + its widest entry label, in true metrics. A title wider
// than its column would otherwise run into the right padding (F-17).
function columnNeeds(sec, roles) {
  const m = roles._measure;
  const w = (s, px, weight, space) => (m ? m.width(s, px, weight, space) : widthOf(s, px) * (weight === 700 ? 1.06 : 1) + (space || 0) * px * Array.from(s).length);
  let title = w(sec.title.toUpperCase(), 22, 400, 0.04);
  let entry = 0;
  for (const e of sec.entries) entry = Math.max(entry, w(e.label, 24, 400, 0));
  return { title: Math.ceil(title), entry: Math.ceil(entry) };
}

// Height the legend content needs below the frame's top edge (RECIPE §5):
// title block to the first section baseline, then 40 pitch per entry, 12
// between sections, and the bottom padding. Same arithmetic as the painting
// loop below, so the frame can always hold what is painted in it (padding 16
// included).
function legendHeight(sections) {
  let y = 38;
  for (let si = 0; si < sections.length; si++) {
    const sec = sections[si];
    if (si > 0) y += sec.title ? 12 : 0;
    if (sec.title) y += 12 + 36;
    y += 40 * sec.entries.length;
    if (si > 0) y += 12;
  }
  return y + 16;
}

// sections: [{title, entries:[{label, paint}]}], paint is an object:
//   {kind: 'status'|'layer'|'composition', fill, border, dash?}
//   {kind: 'junction', hollow: true|false}      (painted as junction() does)
//   {kind: 'line', dash, start, end}            (mini line specimen 56 units)
function legend(box, title, sections, roles, narrow) {
  const PAD = 16; // RECIPE §5 padding, on all four sides
  // Frame = the box itself. `x`/`y` are in local units: wide and 720 plates
  // draw unwrapped, narrow plates sit inside a scaled `world()` group, and only
  // there do the frame bboxes land on the painted plate.
  let svg = rect(box.x, box.y, box.w, box.h, roles['card.surface'], roles['zone.border'], 0, 'stroke-width="1"');
  svg += '<g data-legend-frame="" data-box="' + [box.x, box.y, box.w, box.h].join(' ') +
    '" data-legend-padding="' + PAD + '">';
  svg += t(box.x + 16, box.y + 38, title, 24, { weight: 700, color: roles['text'], slot: box.w - 32 });
  // Narrow columns (SPEC §4 F-24): each column is at least as wide as its
  // section title and as its swatch + label; the spare width is shared
  // equally between the columns.
  let colX = [0], colW = [0];
  if (narrow) {
    const inner = box.w - 32;
    const needs = sections.map(sec => columnNeeds(sec, roles));
    // A column holds its section title with the 16-unit right margin the title
    // is drawn with, and its widest entry behind an 84-unit swatch box.
    const demand = needs.map(n => Math.max(n.title + 16, 84 + n.entry));
    const total = demand.reduce((a, b) => a + b, 0);
    const spare = Math.max(0, inner - total);
    colX = []; colW = [];
    let acc = 0;
    for (let i = 0; i < sections.length; i++) {
      const w = demand[i] + spare / sections.length;
      colX.push(acc); colW.push(w); acc += w;
    }
  }
  let cy = box.y + 38;
  // Frame shorter than the recipe's own entries need: stop this plate instead
  // of clipping its last entry (§11 entry-inside-frame check, RECIPE §13).
  if (!narrow && box.h < legendHeight(sections)) {
    throw new Error('legend ' + title + ': frame height ' + box.h + ' < ' + legendHeight(sections) +
      ' needed for ' + sections.reduce((n, s) => n + s.entries.length, 0) + ' entries (§13: report, do not clip)');
  }
  const pitch = 40;
  // SPEC §4: a hollow end inside the legend is filled with the legend surface,
  // whichever surface the legend stands on.
  for (let si = 0; si < sections.length; si++) {
    const sec = sections[si];
    if (narrow) {
      // Sections side by side (SPEC §4 narrow grid). The columns are sized to
      // their content so that no section title or entry label leaves its cell;
      // the leftover width of the fixed box is shared evenly between them.
      const need = columnNeeds(sec, roles);
      const px = colX[si];
      const sx = box.x + 16 + px;
      cy = box.y + 38;
      svg += t(sx, cy + 36, sec.title.toUpperCase(), 22, { weight: 400, color: roles['textSecondary'], slot: colW[si] - 16, space: 0.88 });
      let ey = cy + 36;
      for (const e of sec.entries) {
        ey += pitch;
        svg += entryPaint(sx, ey - 22, e, roles, Math.max(need.entry, colW[si] - 84));
      }
    } else {
      let ey = cy;
      if (sec.title) {
        cy += 12;
        svg += t(box.x + 16, cy + 36, sec.title.toUpperCase(), 22, { weight: 400, color: roles['textSecondary'], slot: box.w - 32, space: 0.88 });
        ey = cy + 36;
      }
      for (const e of sec.entries) {
        ey += pitch;
        svg += entryPaint(box.x + 16, ey - 22, e, roles, box.w - 16 - 84);
      }
      cy = ey + 12;
    }
  }
  svg += '</g>';
  return { svg, rect: { x: box.x, y: box.y, w: box.w, h: box.h } };
}

// SPEC §4 « Legend swatch forms » (F-18): every form is painted inside the
// 56 × 28 swatch box, whose origin `x, y` is its top-left corner. A swatch
// never takes its fill from its border role.
function swatchSvg(x, y, p, roles) {
  const PAD = 'stroke-width="2"';
  if (p.kind === 'status' || p.kind === 'layer' || p.kind === 'composition') {
    const dash = p.dash ? ' stroke-dasharray="' + p.dash + '"' : '';
    let s = rect(x + 1, y + 1, 54, 26, p.fill, p.border, 0, PAD + dash);
    if (p.kind === 'composition') s += rect(x + 10, y + 10, 36, 12, p.fill, p.border, 0, PAD);
    return '<g data-swatch="' + p.kind + '" data-fill-role="' + p.fillRole + '" data-border-role="' + p.borderRole + '">' + s + '</g>';
  }
  if (p.kind === 'junction') {
    // Same paint as junction(): « ou » hollow 2.5, « et » filled with the
    // junction border colour.
    const cx = x + 28, cy = y + 14;
    const s = p.hollow
      ? '<circle cx="' + cx + '" cy="' + cy + '" r="10" fill="' + roles['am.junction.fill'] + '" stroke="' + roles['am.junction.border'] + '" stroke-width="2.5"/>'
      : '<circle cx="' + cx + '" cy="' + cy + '" r="10" fill="' + roles['am.junction.border'] + '" stroke="' + roles['am.junction.border'] + '" stroke-width="2.5"/>';
    return '<g data-swatch="junction:' + (p.hollow ? 'or' : 'and') + '">' + s + '</g>';
  }
  if (p.kind === 'line') {
    const pts = [[x, y + 14], [x + 56, y + 14]];
    return '<g data-swatch="line:' + p.start + ':' + p.end + '">' +
      linkSvg(pts, { dash: p.dash, start: p.start, end: p.end, under: p.under }, roles) + '</g>';
  }
  throw new Error('legend swatch: unknown kind ' + p.kind);
}

function entryPaint(x, y, e, roles, slot) {
  // Swatch and label are one entry: the group carries the frame's padding so
  // the build can check that the entry stays inside the frame (§11).
  const svg = swatchSvg(x, y, e.paint, roles) + t(x + 84, y + 14 + 8, e.label, 24, { color: roles['text'], slot });
  return '<g data-legend-entry="">' + svg + '</g>';
}

module.exports = { world, portOf, route, linkSvg, pillR7, pillGeom, cardOrigin, zone, legend, legendHeight, badgeGeom, ENDS, endBase, segLen, t };
