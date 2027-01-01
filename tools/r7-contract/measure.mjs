import { assertDetour, assertDocks, assertEqualCards } from './geometry.mjs';
import assert from 'node:assert/strict';
import { segmentInterval } from '../diagram-first-paint/geometry.mjs';

const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const near = (a, b) => Math.abs(a - b) < 0.001;
const round = n => Math.round(n * 1000) / 1000;
const hits = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const centred = (p, r) =>
  (near(p.x, r.x + r.width / 2) && (near(p.y, r.y) || near(p.y, r.y + r.height))) ||
  (near(p.y, r.y + r.height / 2) && (near(p.x, r.x) || near(p.x, r.x + r.width)));
const range = values => values.length ? [round(Math.min(...values)), round(Math.max(...values))] : [];

// Runs inside Chromium. Use the actual triangle vertices and the shaft's
// final straight after rounding, including the part under the triangle.
export function inspectPaint() {
  const root = document.querySelector('body > svg');
  const point = pair => ({ x: pair[0], y: pair[1] });
  const coords = path => (path.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) ?? []).map(Number);
  const zoom = root.getBoundingClientRect().width / root.viewBox.baseVal.width;
  const heads = new Map([...root.querySelectorAll('[data-head-for]')].map(el => [el.dataset.headFor, el]));
  const edges = [...root.querySelectorAll('[data-scene-edge]')];
  const labels = [...root.querySelectorAll('[data-scene-label]')].map(el => {
    const text = el.querySelector('text');
    const border = el.querySelector('rect');
    const font = parseFloat(getComputedStyle(text).fontSize);
    const id = el.dataset.sceneLabel;
    const leader = root.querySelector('[data-scene-leader="' + CSS.escape(id) + '"]');
    const leaderLength = leader?.getTotalLength() ?? 0;
    const samples = Math.max(2, Math.ceil(leaderLength * zoom * 4));
    const crossesShaft = leader && edges.some(edge => {
      if (edge.dataset.sceneEdge === id) return false;
      const inverse = edge.getScreenCTM().inverse();
      for (let i = 0; i <= samples; i++) {
        const point = leader.getPointAtLength(leaderLength * i / samples).matrixTransform(leader.getScreenCTM());
        if (edge.isPointInStroke(point.matrixTransform(inverse))) return true;
      }
      return false;
    });
    return { id, font, size: font * zoom, crossesShaft,
      border: parseFloat(getComputedStyle(border).strokeWidth), ink: getComputedStyle(border).stroke,
      text: [...el.querySelectorAll('text')].map(t => t.textContent).join('') };
  });
  const paths = edges.map(el => {
    const id = el.dataset.sceneEdge;
    const style = getComputedStyle(el);
    const path = el.getAttribute('d') ?? el.getAttribute('points');
    const shaft = coords(path);
    const base = {
      id, path, stroke: parseFloat(style.strokeWidth), ink: style.stroke, r7: el.dataset.connectorMode === 'r7',
      dash: el.getAttribute('stroke-dasharray'), scales: style.vectorEffect === 'none',
    };
    if (!heads.has(id)) return base;
    const head = heads.get(id);
    const [x, y, x1, y1, x2, y2] = coords(head.getAttribute('d'));
    const last = point(shaft.slice(-4));
    const end = point(shaft.slice(-2));
    return { ...base, tip: { x, y }, width: Math.hypot(x2 - x1, y2 - y1),
      length: Math.hypot(x - (x1 + x2) / 2, y - (y1 + y2) / 2),
      pullback: Math.hypot(x - end.x, y - end.y), arrival: Math.hypot(x - last.x, y - last.y),
      fill: getComputedStyle(head).fill };
  });
  const cards = [...root.querySelectorAll('svg.st-diagramCard')].map(el => ({
    entity: el.dataset.entity, border: parseFloat(getComputedStyle(el.querySelector('rect')).strokeWidth),
    width: el.width.baseVal.value, height: el.height.baseVal.value, text: el.getAttribute('aria-description') ?? '',
  }));
  // A folded zone paints a card of its level in a zone element.
  const level = [...root.querySelectorAll('svg.st-diagramCard, svg:has(> [data-collapsed="true"])')].map(el => ({
    entity: el.dataset.entity ?? el.querySelector('[data-entity]').dataset.entity,
    width: el.width.baseVal.value, height: el.height.baseVal.value,
    ...Object.fromEntries(['kicker', 'title', 'body', 'footer'].flatMap(slot => {
      const line = el.querySelector('.st-diagramCard-' + slot);
      return line ? [[slot, parseFloat(getComputedStyle(line).fontSize)]] : [];
    })),
  }));
  return { zoom, paths, labels, cards, level, legends: root.querySelectorAll('[data-scene-legend],[data-authored-legend]').length };
}

const counts = {
  request: [[3, 3], [6, 6]], compact: [[3, 3], [6, 6]], styles: [[2, 2], [4, 4]],
  emphasis: [[2, 2], [4, 4]],
  governance: [[10, 10], [10, 10]], lab: [[6, 3], [39, 29]],
};

export function measure({ name, width, folded }, { scene, result }, paint, check) {
  const { zoom, paths, labels, cards, level, legends } = paint;
  const key = [name, width, folded ? 'folded' : 'open'].join('-');
  const styles = name === 'styles' || name === 'emphasis';
  const spacing = result.routeSpacing;
  const obstructions = result.warnings.filter(w => w.code === 'route-obstructed');
  const gutters = (result.channels ?? []).filter(c => c.zone).map(c => c.gap);
  const entities = new Map(scene.nodes.map(node => [node.occurrence, node]));
  const dimensions = Object.fromEntries(scene.nodes.filter(n => n.kind === 'card' || n.collapsed)
    .map(n => [n.occurrence, [n.rect.width, n.rect.height]]));
  const detailed = [], heads = paths.filter(p => p.tip);
  let centredEnds = 0;
  if (check) {
    assert.equal(level.length, scene.nodes.filter(n => n.kind === 'card' || n.collapsed).length, key + ' measured cards');
    assertEqualCards(key, level);
    assert.deepEqual([paths.length, labels.length], counts[name][folded ? 0 : 1], 'lost paths or labels');
    assert.equal(paths.length, scene.edges.length);
    assert.equal(scene.nodes.some(n => n.collapsed), folded, 'fold state');
    assert.equal(legends, Number(styles || name === 'lab'), 'legend count');
    if (name === 'emphasis') {
      assert.equal(heads.filter(head => head.stroke === 5).length, 2, key + ' two headed emphasis peers');
    }
    assert.equal(spacing?.routeSpacing, 24, 'lane pitch');
    assert.equal(spacing.borderClearance, 15, 'border clearance');
    assert.deepEqual(spacing.conflicts, [], 'spacing conflicts');
    assert.deepEqual(obstructions, [], 'route outside shared container or obstructed');
    assert.ok(gutters.every(g => g === 96), 'zone gutter changed');
    assert.ok(zoom >= (width === 390 ? 0.45 : 0.30) - 0.0001 && zoom <= 0.6201, 'reading scale');
    for (const card of cards) {
      assert.equal(card.border, 2);
      assert.ok(card.text.trim().length);
    }
    for (const node of scene.nodes) {
      if (node.kind === 'card' || node.collapsed) {
        const full = name !== 'compact' && !styles;
        assert.deepEqual(dimensions[node.occurrence], full ? [460, 200] : [352, 154], node.occurrence);
      }
      if (name === 'lab' || name === 'governance') {
        const fields = node.presentation.text;
        for (const field of ['title', 'kicker', node.kind === 'zone' ? 'subtitle' : 'body']) {
          assert.ok(fields[field]?.trim(), node.occurrence + ' missing ' + field);
        }
        const rendered = cards.find(card => card.entity === node.entity);
        if (node.kind === 'card') {
          for (const field of ['kicker', 'body', 'footer']) assert.ok(rendered?.text.includes(fields[field]), node.occurrence + ' lost ' + field);
        }
      }
    }
  }
  for (const edge of scene.edges) {
    const id = edge.occurrence, p = edge.points, path = paths.find(path => path.id === id);
    const route = result.view.relationOccurrences[id];
    const direct = distance(p[0], p.at(-1));
    const detour = p.slice(1).reduce((total, point, i) => total + distance(point, p[i]), 0) / direct;
    const label = labels.find(label => label.id === id);
    const tip = p.at(-1);
    const target = entities.get(route.endpoints.find(endpoint => endpoint.role === 'target').occurrence);
    const centre = target && centred(tip, target.rect);
    if (centre) centredEnds++;
    detailed.push({ id, detour: round(detour), stroke: path.stroke, centre,
      ...(path.tip && { head: [round(path.length), round(path.width)], arrival: round(path.arrival) }),
      ...(label && { pill: label.border, font: label.font, css: round(label.size) }) });
    if (!check) continue;
    assert.ok(path.r7 && path.scales, id + ' mode');
    assert.equal(path.stroke, edge.emphasis === 'emphasis' ? 5 : 3.5, id + ' stroke');
    if (width === 390) assert.ok(zoom * path.stroke >= 1.25, id + ' phone stroke');
    assert.deepEqual(p, route.waypoints, id + ' changed after route audit');
    assertDetour(key, detour);
    if (p.length > 2) assert.match(path.path, /Q/, id + ' square elbow');
    assert.equal(path.dash, edge.strokeStyle === 'dashed' ? '8 6' : edge.strokeStyle === 'dotted' ? '2 5' : null);
    assert.equal(Boolean(path.tip), edge.arrowhead !== 'none', id + ' marker');
    if (path.tip) {
      assert.ok(near(path.length / path.stroke, 14.8 / 3.5) && near(path.width / path.stroke, 12.4 / 3.5), id + ' H-1');
      assert.ok(near(path.pullback / path.stroke, 13.5 / 3.5), id + ' H-4');
      assert.ok(path.arrival >= 3 * path.length - 0.001, id + ' H-5');
      assert.ok(distance(tip, path.tip) < 0.001, id + ' H-6');
      assert.equal(path.fill, path.ink);
      const peer = heads.find(other => other.stroke === path.stroke);
      assert.ok(near(peer.length, path.length) && near(peer.width, path.width), id + ' H-3');
    }
    if (label) {
      assert.equal(label.border, path.stroke, id + ' pill border');
      assert.equal(label.ink, path.ink, id + ' pill colour');
      assert.ok(label.size >= 7.999, id + ' label size');
      // Row 07 remains partial. Pin the two known exceptions so neither
      // the inflation nor its scope can grow while preserving the CSS floor.
      const overview = key === 'lab-1440-open' || key === 'governance-1440-open';
      assert.ok(near(label.font, overview ? 27.203125 : 18), key + ' ' + id + ' world label size');
      const model = scene.labels.find(item => item.occurrence === id);
      const box = model.box;
      const obstacles = [
        ...scene.nodes.filter(n => n.kind === 'card' || n.collapsed).map(n => n.rect),
        ...scene.edges.flatMap(e => e.head ? [e.head.box] : []),
        ...scene.labels.filter(other => model !== other).map(other => other.box),
      ];
      const clip = (rect, a, b) => segmentInterval({
        left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height,
      }, a, b);
      if (model.leader) {
        assert.equal(model.leader.length, 2, id + ' leader segments');
        const [start, end] = model.leader;
        assert.ok(Math.hypot(start.x - end.x, start.y - end.y) * zoom <= 5.01 && !label.crossesShaft, id + ' short clear leader');
        assert.ok(p.slice(1).some((b, i) => near(distance(p[i], start) + distance(start, b), distance(p[i], b))),
          id + ' leader anchor');
        const touchesPill = end.x >= box.x - 1e-6 && end.x <= box.x + box.width + 1e-6
          && end.y >= box.y - 1e-6 && end.y <= box.y + box.height + 1e-6;
        assert.ok(touchesPill && !obstacles.some(rect => clip(rect, start, end)), id + ' leader clearance');
      } else {
        const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        assert.ok(model.onRoute && p.slice(1).some((b, i) => {
          const a = p[i];
          return model.repaired ? clip(box, a, b) : near(distance(a, mid) + distance(mid, b), distance(a, b));
        }), id + ' L-1');
      }
      assert.ok(!obstacles.some(rect => hits(rect, box)), id + ' occluded');
    }
  }
  if (check) assertDocks(key, centredEnds);
  return {
    zoom: round(zoom), links: paths.length, heads: heads.length, labels: labels.length, legends, centredEnds,
    stroke: range(paths.map(p => p.stroke)), headLength: range(heads.map(p => p.length)),
    pitch: spacing?.routeSpacing ?? null, clearance: spacing?.borderClearance ?? null,
    conflicts: spacing?.conflictCount ?? null, obstructed: obstructions.length, zoneGutters: [...new Set(gutters)],
    maxDetour: Math.max(...detailed.map(item => item.detour)), minLabelCss: round(Math.min(...labels.map(l => l.size))),
    dimensions, edges: detailed,
  };
}
