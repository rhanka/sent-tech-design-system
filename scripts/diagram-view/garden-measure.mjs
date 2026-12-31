export function measure(svg, bodyIds) {
  const host = svg.parentElement.getBoundingClientRect(), drawing = svg.getBoundingClientRect();
  const zoom = svg.getScreenCTM().a;
  const cards = [...svg.querySelectorAll(":scope > [data-card]")];
  const zone = box => box.querySelector("[data-toggle]");
  const face = card => card.querySelector(":scope > rect, :scope > svg, :scope > path, :scope > circle, :scope > polygon") ?? card;
  const zones = cards.filter(zone).map(box => {
    const { top, bottom } = face(box).getBoundingClientRect();
    return { top, bottom, rotated: !!box.querySelector('text[transform*="rotate(-90"]') };
  })
    .sort((a, b) => a.top - b.top);
  const shafts = new Map([...svg.querySelectorAll("[data-link]")].map(group => [group.dataset.link,
    [...group.querySelectorAll("path,line")].flatMap(path => {
      const total = path.getTotalLength(), matrix = path.getScreenCTM(), steps = Math.max(1, Math.ceil(total / 2));
      return Array.from({ length: steps + 1 }, (_, i) => path.getPointAtLength(total * i / steps).matrixTransform(matrix));
    })]));
  const labels = [...svg.querySelectorAll("[data-label]")].map(label => {
    const id = label.dataset.label, box = label.querySelector("rect").getBBox();
    const center = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(label.getScreenCTM());
    const distance = Math.min(...(shafts.get(id) ?? []).map(p => Math.hypot(center.x - p.x, center.y - p.y)));
    return { id, distance, cssFont: Number(label.getAttribute("font-size")) * zoom };
  });
  const coveredTitles = [...svg.querySelectorAll('[data-container="open"] text[data-slot="title"]')].filter(title => {
    const { left, right, top, bottom } = title.getBoundingClientRect();
    return [...shafts.values()].some(points => points.some(p =>
      p.x > left + 1 && p.x < right - 1 && p.y > top + 1 && p.y < bottom - 1));
  }).map(title => title.textContent);
  const leaves = cards.filter(box => !zone(box)).map(face);
  const halfStroke = element => {
    const style = getComputedStyle(element);
    return style.stroke === "none" ? 0 : parseFloat(style.strokeWidth) * element.getScreenCTM().a / 2;
  };
  const intersects = (a, b) => {
    const first = a.getBoundingClientRect(), second = b.getBoundingClientRect();
    const clearance = halfStroke(a) + halfStroke(b) + 0.01;
    return first.left <= second.right + clearance && second.left <= first.right + clearance &&
      first.top <= second.bottom + clearance && second.top <= first.bottom + clearance;
  };
  const iconTitles = cards.flatMap(card => {
    const icon = card.querySelector("[data-icon]");
    return icon ? [...card.querySelectorAll('text[data-slot="title"]')]
      .filter(title => intersects(icon, title)).map(title => title.textContent) : [];
  });
  const leafShapes = cards.filter(card => bodyIds ? bodyIds.includes(card.dataset.card) : card.dataset.container !== "open").map(card => ({
    id: card.dataset.card,
    shape: card.querySelector(":scope > svg > rect") ?? face(card),
  }));
  const intersections = selector => [...svg.querySelectorAll(selector)].flatMap(shape => leafShapes
    .filter(card => intersects(shape, card.shape)).map(card => [shape.parentElement.dataset.card ?? shape.parentElement.dataset.label, card.id]));
  const collisions = { iconTitles, tabCards: intersections("[data-grouping-tab]"), labelCards: intersections("[data-label] > rect") };
  const sizes = leaves.map(box => {
    const { width, height } = box.getBBox();
    return [width, height];
  });
  const text = [...svg.querySelectorAll("text")].map(el => ({ value: el.textContent,
    size: parseFloat(getComputedStyle(el).fontSize) * Math.hypot(el.getScreenCTM().a, el.getScreenCTM().b) }));
  const buttons = [...document.querySelectorAll("button")].filter(b => b.getBoundingClientRect().width > 2);
  const left = Math.min(host.left, ...buttons.map(b => b.getBoundingClientRect().left));
  const right = Math.max(host.right, ...buttons.map(b => b.getBoundingClientRect().right));
  return { zones, labels, sizes, text, left, right, coveredTitles, collisions, columns: leaves.map(box => box.getBoundingClientRect().left),
    overflow: document.documentElement.scrollWidth - innerWidth,
    center: (drawing.left + drawing.right - host.left - host.right) / 2, zoom,
    fit: drawing.width - Math.min(host.width, Number(svg.getAttribute("width"))),
    associationHead: !!svg.querySelector('[data-head="occurrence:tools-return"]'),
    triggerHead: !!svg.querySelector('[data-head="occurrence:seed-grow"]'),
    names: buttons.filter(b => !b.matches("[data-handle]")).map(b => b.textContent.trim() || b.getAttribute("aria-label")),
  };
}
