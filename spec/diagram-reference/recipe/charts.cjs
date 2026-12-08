// Chart primitives, painted px, light roles (RECIPE §9, SPEC §11).
const { rect, esc, widthOf } = require('./draw.cjs');
const { t } = require('./r7.cjs');

// Value waterfall (SPEC §11.1).
// data: {plot:{x,y,w,h}, unit, ticks:[0,10,...,60], pxPerUnit, bands:[{label,kind,from,to,valueLabel}], legend:[{label,kind}]}
function waterfall(data, roles) {
  const p = data.plot;
  const px = v => p.y + p.h - v * data.pxPerUnit;
  let svg = '';
  // grid + tick labels + unit caption
  for (const v of data.ticks) {
    const y = px(v);
    svg += t(p.x - 8, y + 4, String(v), 11, { anchor: 'end', color: roles.textSecondary, slot: 40 });
    svg += rect(p.x, y, p.w, 1, roles['chart.grid'], 'none', 0);
  }
  svg += t(p.x - 8, p.y - 10, data.unit, 11, { anchor: 'end', color: roles.textSecondary, slot: 60 });
  // bars
  const bandW = p.w / data.bands.length;
  const barW = 64;
  const centres = [];
  data.bands.forEach((b, i) => {
    const cx = p.x + bandW * (i + 0.5);
    centres.push(cx);
    const yTop = px(Math.max(b.from, b.to));
    const yBot = px(Math.min(b.from, b.to));
    const fill = b.kind === 'total' ? roles['chart.total'] : b.kind === 'increase' ? roles['chart.increase'] : roles['chart.decrease'];
    svg += rect(cx - barW / 2, yTop, barW, yBot - yTop, fill, 'none', 0);
    svg += t(cx, yTop - 6, b.valueLabel, 12, { weight: 700, anchor: 'middle', color: roles.text, slot: bandW });
  });
  // connectors at running levels
  for (let i = 0; i < data.bands.length - 1; i++) {
    const b = data.bands[i], nb = data.bands[i + 1];
    const lvl = (b.kind === 'total' && i === 0) ? b.to : Math.max(b.to, nb.from);
    const y = px(lvl);
    svg += rect(centres[i] + barW / 2, y, centres[i + 1] - barW / 2 - (centres[i] + barW / 2), 1, roles['chart.connector'], 'none', 0);
  }
  // category labels
  data.bands.forEach((b, i) => {
    const cx = centres[i];
    const parts = b.label.split(' / ');
    parts.forEach((part, j) => {
      svg += t(cx, 318 + j * 14, part, 11, { anchor: 'middle', color: roles.textSecondary, slot: bandW });
    });
  });
  // legend top-right of the plot
  let lx = p.x + p.w;
  const items = data.legend.slice().reverse();
  for (const it of items) {
    const tw = Math.ceil(widthOf(it.label, 12)) + 10 + 16;
    const ix = lx - tw;
    const fill = it.kind === 'increase' ? roles['chart.increase'] : it.kind === 'decrease' ? roles['chart.decrease'] : roles['chart.total'];
    svg += rect(ix + tw - 10 - 10, p.y - 30, 10, 10, fill, 'none', 0);
    svg += t(ix + tw - 10 - 14, p.y - 21, it.label, 12, { anchor: 'end', color: roles.text, slot: tw - 24 });
    lx = ix - 8;
  }
  return { svg };
}

// Sankey (SPEC §11.2).
// data: {cols:[{x}], nodes:[{id,col,value,y0,label}], links:[{from,to,value}]}
function sankey(data, roles) {
  const nodeW = 16, pxPerUnit = 2, topY = 76;
  const byId = {};
  for (const n of data.nodes) byId[n.id] = n;
  const colX = [56, 352, 648];
  let svg = '';
  // Band stacking: at each node, bands stack in the order of their far node
  // (top to bottom) — group by source/target, each sorted by far-node top.
  const links = data.links.map(l => ({ from: byId[l.from], to: byId[l.to], v: l.value }));
  const outGroups = {}, inGroups = {};
  for (const l of links) {
    (outGroups[l.from.id] = outGroups[l.from.id] || []).push(l);
    (inGroups[l.to.id] = inGroups[l.to.id] || []).push(l);
  }
  for (const id of Object.keys(outGroups)) outGroups[id].sort((a, b) => byId[a.to.id].y0 - byId[b.to.id].y0);
  for (const id of Object.keys(inGroups)) inGroups[id].sort((a, b) => byId[a.from.id].y0 - byId[b.from.id].y0);
  const outOff = {}, inOff = {};
  for (const n of data.nodes) { outOff[n.id] = n.y0; inOff[n.id] = n.y0; }
  const finalBands = [];
  for (const l of links) {
    const src = byId[l.from.id], dst = byId[l.to.id];
    const th = l.value * pxPerUnit;
    // offset within source group order
    const so = outGroups[l.from.id].filter(o => byId[o.to.id].y0 < dst.y0).reduce((s, o) => s + o.value * pxPerUnit, 0);
    const si = inGroups[l.to.id].filter(o => byId[o.from.id].y0 < src.y0).reduce((s, o) => s + o.value * pxPerUnit, 0);
    finalBands.push({ src, dst, sy0: src.y0 + so, dy0: dst.y0 + si, th, v: l.value });
  }
  const colOf = n => colX[n.col - 1];
  for (const b of finalBands) {
    const x0 = colOf(b.src) + nodeW, x1 = colOf(b.dst);
    const mx = (x0 + x1) / 2;
    const sy1 = b.sy0 + b.th, dy1 = b.dy0 + b.th;
    svg += '<path d="M' + x0 + ' ' + b.sy0 + ' C ' + mx + ' ' + b.sy0 + ', ' + mx + ' ' + b.dy0 + ', ' + x1 + ' ' + b.dy0 +
      ' L ' + x1 + ' ' + dy1 + ' C ' + mx + ' ' + dy1 + ', ' + mx + ' ' + sy1 + ', ' + x0 + ' ' + sy1 + ' Z"' +
      ' fill="' + roles['chart.category' + b.src.order] + '" fill-opacity="0.38"/>';
  }
  // nodes
  for (const n of data.nodes) {
    const x = colX[n.col - 1];
    svg += rect(x, n.y0, nodeW, n.value * pxPerUnit, roles['chart.category' + n.order], 'none', 0);
    const label = n.label;
    if (n.col < 3) {
      svg += t(x + nodeW + 8, n.y0 + n.value + 4, label, 12, { color: roles.textSecondary, slot: 220 });
    } else {
      svg += t(x - 8, n.y0 + n.value + 4, label, 12, { anchor: 'end', color: roles.textSecondary, slot: 220 });
    }
  }
  return { svg };
}

module.exports = { waterfall, sankey };
