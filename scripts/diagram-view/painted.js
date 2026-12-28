// Use the actual browser transform, including the outer viewport, nested SVGs
// and rotations. A font-size attribute alone is in world units.
export function paintedSizes(svg) {
  const font = text => {
    const m = text.getScreenCTM();
    return parseFloat(getComputedStyle(text).fontSize) * Math.hypot(m.a, m.b);
  };
  const cards = [], groups = [], titles = [], secondary = [];
  for (const el of svg.querySelectorAll("[data-card]")) {
    const table = el.querySelector("[data-erd-card-surface]");
    const container = el.hasAttribute("data-container") && !table;
    const shape = table ?? el.querySelector(":scope > svg > rect") ?? el.querySelector(":scope > svg, :scope > rect, :scope > path, :scope > circle") ?? el;
    const box = shape.getBoundingClientRect();
    // Inset outlines include the half stroke outside the geometry box.
    const stroke = shape.localName === "rect" && shape.x.baseVal.value > 0
      ? parseFloat(getComputedStyle(shape).strokeWidth) * shape.getScreenCTM().a : 0;
    (container ? groups : cards).push({ id: el.dataset.card, x: box.x - stroke / 2, y: box.y - stroke / 2, width: box.width + stroke, height: box.height + stroke });
    for (const t of el.querySelectorAll("text")) {
      if (!t.textContent.trim()) continue;
      if (t.matches('[data-slot="title"], [data-erd-title]')) titles.push(font(t));
      else if (!t.closest("[data-icon]")) secondary.push(font(t));
    }
  }
  for (const t of svg.querySelectorAll("[data-label] text, [data-outside] text")) secondary.push(font(t));
  const distances = boxes => {
    const x = [], y = [];
    for (const a of boxes) {
      const dx = [], dy = [];
      for (const b of boxes) {
        if (b.x >= a.x + a.width && b.y < a.y + a.height && b.y + b.height > a.y) dx.push(b.x - a.x - a.width);
        if (b.y >= a.y + a.height && b.x < a.x + a.width && b.x + b.width > a.x) dy.push(b.y - a.y - a.height);
      }
      if (dx.length) x.push(Math.round(Math.min(...dx)));
      if (dy.length) y.push(Math.round(Math.min(...dy)));
    }
    return { x, y };
  };
  return {
    title: Math.max(...titles), secondary: Math.min(...secondary),
    width: Math.max(...cards.map(c => c.width)), height: Math.max(...cards.map(c => c.height)),
    cards: distances(cards), groups: distances(groups),
  };
}
