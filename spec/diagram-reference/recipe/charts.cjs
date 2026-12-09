// Chart primitives, painted px, light roles (RECIPE §9, SPEC §11).
const { rect, esc } = require('./draw.cjs');
const { t } = require('./r7.cjs');

// SPEC §11.1 F-26: the legend row sits between the heading rule (y 44) and the
// plot top (y 72).
const LEGEND_Y = 52;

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
  // legend row (SPEC §11.1, F-26, F-28): swatches 10×10 at y [52,62], labels at
  // baseline 61 — between the heading rule (y 44) and the plot top (y 72). An
  // entry is its swatch then its label; the row is laid out from x 696 in true
  // metrics, each label end-anchored on its slot of ceil(true width), its
  // swatch 4 before the slot, the entry to the west 12 before that swatch.
  const M = roles._measure;
  let lx = p.x + p.w;
  const items = data.legend.slice().reverse().map(it => {
    const slot = Math.ceil(M.width(it.label, 12, 400, 0));
    const x0 = lx - slot - 14;
    const item = { kind: it.kind, label: it.label, slot, swatch: x0, text: lx };
    lx = x0 - 12;
    return item;
  }).reverse();
  svg += '<g data-chart-legend="">';
  for (const it of items) {
    const fill = it.kind === 'increase' ? roles['chart.increase'] : it.kind === 'decrease' ? roles['chart.decrease'] : roles['chart.total'];
    svg += '<g data-chart-entry="' + it.kind + '">' +
      rect(it.swatch, LEGEND_Y, 10, 10, fill, 'none', 0) +
      t(it.text, LEGEND_Y + 9, it.label, 12, { anchor: 'end', color: roles.text, slot: it.slot }) +
      '</g>';
  }
  svg += '</g>';
  return { svg, legend: items };
}

// Sankey (SPEC §11.2, F-25).
// data: {nodes:[{id,col,value,y0,label,order}], links:[{from,to,value,fromY,toY}]}
// The six bands are those of the SPEC §11.2 table: a band runs from the right
// face of its source node to the left face of its target node, between the two
// y ranges the table gives. Bands are painted before the nodes and the labels.
function sankey(data, roles) {
  const nodeW = 16, pxPerUnit = 2;
  const byId = {};
  for (const n of data.nodes) byId[n.id] = n;
  const colX = [56, 352, 648];
  let svg = '';
  for (const l of data.links) {
    const src = byId[l.from], dst = byId[l.to];
    const x0 = colX[src.col - 1] + nodeW, x1 = colX[dst.col - 1];
    const mx = (x0 + x1) / 2;
    const [sy0, sy1] = l.fromY, [dy0, dy1] = l.toY;
    svg += '<path data-band="' + l.from + '&gt;' + l.to + '" d="M' + x0 + ' ' + sy0 +
      ' C ' + mx + ' ' + sy0 + ', ' + mx + ' ' + dy0 + ', ' + x1 + ' ' + dy0 +
      ' L ' + x1 + ' ' + dy1 + ' C ' + mx + ' ' + dy1 + ', ' + mx + ' ' + sy1 + ', ' + x0 + ' ' + sy1 + ' Z"' +
      ' fill="' + roles['chart.category' + src.order] + '" fill-opacity="0.38"/>';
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
