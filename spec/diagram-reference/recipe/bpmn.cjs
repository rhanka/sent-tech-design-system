// BPMN primitives, painted px (RECIPE §8, SPEC §10). All strokes bpmn.stroke.
const { rect, esc, widthOf } = require('./draw.cjs');
const { t } = require('./r7.cjs');

// Collapsed pool: labelled centred 13/700 (SPEC §10).
function pool(box, label, roles, id) {
  let svg = rect(box.x, box.y, box.w, box.h, roles.page, roles['bpmn.laneBorder'], 0, 'stroke-width="1.5" data-node="' + (id || 'pool') + '"');
  svg += t(box.x + box.w / 2, box.y + box.h / 2 + 4.5, label, 13, { weight: 700, anchor: 'middle', color: roles.text, slot: box.w - 16 });
  return { svg, rect: box };
}

// Pool with rotated header (SPEC §10, F-22): header band x [16,44] of the pool.
function poolHeader(box, label, roles, id) {
  let svg = rect(box.x, box.y, box.w, box.h, roles.page, roles['bpmn.laneBorder'], 0, 'stroke-width="1.5" data-node="' + (id || 'pool') + '"');
  svg += rect(box.x, box.y, 28, box.h, roles['bpmn.fill'], 'none', 0);
  svg += rect(box.x, box.y, 28, box.h, 'none', roles['bpmn.laneBorder'], 0, 'stroke-width="1.5" data-header="pool"');
  // rotated -90° (readable bottom-to-top), centred in the band
  const cy = box.y + box.h / 2;
  svg += '<g transform="translate(' + (box.x + 14) + ' ' + cy + ') rotate(-90)">' +
    t(0, 4, label, 12, { weight: 700, anchor: 'middle', color: roles.text, slot: box.h - 16 }) + '</g>';
  return { svg, rect: box, header: { x: box.x, y: box.y, w: 28, h: box.h } };
}

// Lane with rotated header (SPEC §10, F-22): lanes start at x 44, header band
// x [44,72]; a lane never covers the pool header.
function lane(box, label, roles, id) {
  let svg = rect(box.x, box.y, box.w, box.h, roles.page, roles['bpmn.laneBorder'], 0, 'stroke-width="1.5" data-node="' + (id || 'lane') + '"');
  svg += rect(box.x, box.y, 28, box.h, roles['bpmn.fill'], 'none', 0);
  svg += rect(box.x, box.y, 28, box.h, 'none', roles['bpmn.laneBorder'], 0, 'stroke-width="1.5" data-header="lane"');
  const cy = box.y + box.h / 2;
  svg += '<g transform="translate(' + (box.x + 14) + ' ' + cy + ') rotate(-90)">' +
    t(0, 4, label, 12, { weight: 400, anchor: 'middle', color: roles.text, slot: box.h - 16 }) + '</g>';
  return { svg, rect: box, header: { x: box.x, y: box.y, w: 28, h: box.h } };
}

// Task 104×56 radius 10 (RECIPE §8).
function task(cx, cy, lines, roles, id) {
  const w = 104, h = 56;
  let svg = rect(cx - w / 2, cy - h / 2, w, h, roles['bpmn.fill'], roles['bpmn.stroke'], 10, 'stroke-width="1.5" data-outline="task"' + (id ? ' data-node="' + id + '"' : ''));
  const pitch = 15;
  const top = cy - (lines.length - 1) * pitch / 2;
  lines.forEach((ln, i) => {
    svg += t(cx, top + i * pitch + 4, ln, 12, { anchor: 'middle', color: roles.text, slot: w - 12 });
  });
  return { svg, rect: { x: cx - w / 2, y: cy - h / 2, w, h } };
}

// Event: circle r 15 (start 1.5 / end 3). fill page. Caption 11 px.
function event(kind, cx, cy, caption, roles, id) {
  const sw = kind === 'end' ? 3 : 1.5;
  let svg = '<circle cx="' + cx + '" cy="' + cy + '" r="15"' + (id ? ' data-node="' + id + '"' : '') + ' fill="' + roles.page + '" stroke="' + roles['bpmn.stroke'] + '" stroke-width="' + sw + '"/>';
  if (caption) {
    svg += t(cx, cy + 15 + 14, caption, 11, { anchor: 'middle', color: roles.text, slot: 80 });
  }
  return { svg, rect: { x: cx - 15, y: cy - 15, w: 30, h: 30 } };
}

// Gateway (SPEC §10 F-22, RECIPE §8): a rhombus whose four vertices sit at
// centre ± 18 on the two axes — bounding box 36 × 36, not a 36 × 36 square
// turned by 45° (which is 50.9 across). Fill page, stroke 1.5. The marker `X`
// is ONE path of two 2.5 px strokes (the HEAD string closed the `d` attribute
// after the first stroke). G.N, G.S, G.E, G.W are the four vertices.
function gateway(cx, cy, marker, roles, id) {
  const d = 18;
  let svg = '<path data-node="' + (id || 'gateway') + '" data-gateway="' + id + '" d="M' + (cx - d) + ' ' + cy + ' L' + cx + ' ' + (cy - d) +
    ' L' + (cx + d) + ' ' + cy + ' L' + cx + ' ' + (cy + d) + ' Z"' +
    ' fill="' + roles.page + '" stroke="' + roles['bpmn.stroke'] + '" stroke-width="1.5" stroke-linejoin="miter"/>';
  if (marker) {
    const hl = 6;
    svg += '<path data-marker="' + (id || 'gateway') + '" d="M' + (cx - hl) + ' ' + (cy - hl) + ' L' + (cx + hl) + ' ' + (cy + hl) +
      ' M' + (cx - hl) + ' ' + (cy + hl) + ' L' + (cx + hl) + ' ' + (cy - hl) + '"' +
      ' fill="none" stroke="' + roles['bpmn.stroke'] + '" stroke-width="2.5"/>';
  }
  return { svg, rect: { x: cx - d, y: cy - d, w: 2 * d, h: 2 * d } };
}

// Orthogonal path with rounded elbows (radius 6), painted px.
function bpmnPath(pts) {
  const P = pts.map(p => [p[0], p[1]]);
  let d = 'M' + P[0][0] + ' ' + P[0][1];
  for (let i = 1; i < P.length - 1; i++) {
    const prev = P[i - 1], c = P[i], next = P[i + 1];
    const l1 = Math.hypot(c[0] - prev[0], c[1] - prev[1]);
    const l2 = Math.hypot(next[0] - c[0], next[1] - c[1]);
    const u1 = [(c[0] - prev[0]) / l1, (c[1] - prev[1]) / l1];
    const u2 = [(next[0] - c[0]) / l2, (next[1] - c[1]) / l2];
    const tr = Math.min(6, l1 / 2, l2 / 2);
    if (tr > 0) {
      d += ' L' + (c[0] - u1[0] * tr) + ' ' + (c[1] - u1[1] * tr);
      d += ' Q' + c[0] + ' ' + c[1] + ' ' + (c[0] + u2[0] * tr) + ' ' + (c[1] + u2[1] * tr);
    } else d += ' L' + c[0] + ' ' + c[1];
  }
  d += ' L' + P[P.length - 1][0] + ' ' + P[P.length - 1][1];
  return d;
}

// §11.14 hooks: id, and the two route ends before pullback.
function flowHooks(id, pts) {
  if (!id) return '';
  return ' data-link="' + id + '" data-p0="' + pts[0][0] + ' ' + pts[0][1] + '" data-p1="' +
    pts[pts.length - 1][0] + ' ' + pts[pts.length - 1][1] + '"';
}

// Sequence flow: stroke 1.5, filled head 7×6.4, pullback 6 (RECIPE §8).
function seqFlow(pts, roles, id) {
  const n = pts.length;
  const last = pts[n - 1], prev = pts[n - 2];
  const l = Math.hypot(last[0] - prev[0], last[1] - prev[1]);
  const u = [(last[0] - prev[0]) / l, (last[1] - prev[1]) / l];
  const lineEnd = [last[0] - u[0] * 6, last[1] - u[1] * 6];
  const body = pts.slice(0, n - 1).concat([lineEnd]);
  let svg = '<path d="' + bpmnPath(body) + '"' + flowHooks(id, pts) + ' fill="none" stroke="' + roles['bpmn.stroke'] + '" stroke-width="1.5"/>';
  const ang = Math.atan2(u[1], u[0]) * 180 / Math.PI;
  svg += '<g transform="translate(' + last[0] + ' ' + last[1] + ') rotate(' + ang + ')">' +
    '<path d="M0 0 L-7 -3.2 L-7 3.2 Z" fill="' + roles['bpmn.stroke'] + '"/></g>';
  return { svg, d: bpmnPath(pts) };
}

// Message flow: dash 6 4, source circle r 3.5, hollow triangle 8×7 at target.
function msgFlow(pts, roles, id) {
  const n = pts.length;
  const first = pts[0], second = pts[1];
  const l1 = Math.hypot(second[0] - first[0], second[1] - first[1]);
  const u1 = [(second[0] - first[0]) / l1, (second[1] - first[1]) / l1];
  const last = pts[n - 1], prev = pts[n - 2];
  const l2 = Math.hypot(last[0] - prev[0], last[1] - prev[1]);
  const u2 = [(last[0] - prev[0]) / l2, (last[1] - prev[1]) / l2];
  const lineStart = [first[0] + u1[0] * 3.5, first[1] + u1[1] * 3.5];
  const lineEnd = [last[0] - u2[0] * 8, last[1] - u2[1] * 8];
  const body = [lineStart].concat(pts.slice(1, n - 1), [lineEnd]);
  let svg = '<path d="' + bpmnPath(body) + '"' + flowHooks(id, pts) + ' fill="none" stroke="' + roles['bpmn.stroke'] + '" stroke-width="1.5" stroke-dasharray="6 4"/>';
  svg += '<circle cx="' + first[0] + '" cy="' + first[1] + '" r="3.5" fill="' + roles.page + '" stroke="' + roles['bpmn.stroke'] + '" stroke-width="1.5"/>';
  const ang = Math.atan2(u2[1], u2[0]) * 180 / Math.PI;
  svg += '<g transform="translate(' + last[0] + ' ' + last[1] + ') rotate(' + ang + ')">' +
    '<path d="M0 0 L-8 -3.5 L-8 3.5 Z" fill="' + roles.page + '" stroke="' + roles['bpmn.stroke'] + '" stroke-width="1.5"/></g>';
  return { svg, d: bpmnPath(pts) };
}

module.exports = { pool, poolHeader, lane, task, event, gateway, seqFlow, msgFlow, bpmnPath };
