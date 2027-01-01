import { CARD_GEOMETRY, defaultCardMeasure } from "../../diagram-canvas/src/presentation/diagramCardModel.ts"
import { serializeView } from "../../diagram-canvas/src/presentation/renderSceneSvg.ts"
import { fitText } from "../../diagram-canvas/src/layout/archimateText.ts"
import { clampToRect, distanceToPolyline, padRect, polylineIntersectsRect, rectCenter, rectContainsRect, rectsIntersect } from "../../diagram-canvas/src/geometry.ts"

// The 390 px dossier column leaves 320 px of SVG after the page and stage insets.
const fittedWidth = 320
const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
const widthOf = (text, role, size) =>
  Math.max(...defaultCardMeasure(text, role, Infinity).lineWidths) * size / CARD_GEOMETRY[role].size

const textSlot = /<text ((?:class="st-diagram(?:Card|Zone)-|data-archimate-role=")(kicker|title|body|detail|footer|subtitle)"[^>]*)>([^<]*)<\/text>/g

/** Wrap within the existing slot width and card height, allowing room for both headings. */
function headingLayout(rect, headings, unit, top, toggleX) {
  const normal = fitHeadings(rect, headings, unit, Math.max(3 * unit, top), toggleX, 1.15, 3)
  if (!normal.hidden) return normal.painted
  const compact = fitHeadings(rect, headings, unit, 2 * unit, toggleX, 1.05, 1)
  return compact.hidden < normal.hidden ? compact.painted : normal.painted
}

function fitHeadings({ width, height }, headings, unit, top, toggleX, leading, bottomInset) {
  const inset = 3 * unit
  const painted = new Map()
  let y = top
  let hidden = 0
  for (const { role, text, x, anchor } of headings) {
    const size = (role === "kicker" ? 9.02 : 10) * unit
    let left = inset, right = width - inset
    if (role === "kicker" && toggleX !== undefined) {
      // The hit rectangle is 44 units across, centered on the 32-unit slot.
      const center = toggleX + CARD_GEOMETRY.toggleBoxSize / 2
      if (center < width / 2) left = Math.max(left, center + 22 + inset)
      else right = Math.min(right, center - 22 - inset)
    }
    const origin = Math.max(left, Math.min(right, x))
    const available = anchor === "middle" ? 2 * Math.min(origin - left, right - origin)
      : anchor === "end" ? origin - left : right - origin
    const lineHeight = leading * size
    const reserve = role === "kicker" && headings.some(heading => heading.role === "title") ? leading * 10 * unit : 0
    const maxLines = Math.max(1, Math.floor((height - bottomInset * unit - y - reserve) / lineHeight))
    const fitted = fitText(line => widthOf(line, role, size), text, available, maxLines)
    hidden += fitted.hiddenLength
    painted.set(role, fitted.lines.map(text => {
      const baseline = y + 0.84 * size
      y += lineHeight
      return { text, baseline, size, x: origin }
    }))
  }
  return { painted, hidden }
}

const translatedX = transform => {
  const match = /^translate\(([-\d.]+)/.exec(transform ?? "")
  return match ? Number(match[1]) : undefined
}

/** Rewrap the header in the existing card, preserving its icon, toggle and shell. */
function cardText(node, markup, unit) {
  const slots = [...markup.matchAll(textSlot)]
  if (!slots.length) return markup
  const frame = node.kind === "zone" && !node.collapsed
  const first = slots[0][1]
  const top = Number(/\by="([^"]+)"/.exec(first)[1]) - Number(/font-size="([^"]+)"/.exec(first)[1]) * 0.8
  const headings = ["kicker", "title"].flatMap(role => {
    const matches = slots.filter(slot => slot[2] === role)
    if (!matches.length) return []
    const attributes = matches[0][1]
    const x = Number(/\bx="([^"]+)"/.exec(attributes)[1])
    const archimate = attributes.startsWith("data-archimate-role")
    const anchor = archimate && !frame && x > node.rect.width / 4 ? "middle" : "start"
    const source = role === "title" ? node.presentation?.text.title ?? node.text : node.presentation?.text.kicker
    const text = source || matches.map(slot => slot[3]).join(" ")
      .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&amp;", "&")
    const style = attributes.replace(/ (?:x|y|font-size|text-anchor)="[^"]*"/g, "")
    return [{ role, x, anchor, text: archimate && role === "kicker" ? text.toUpperCase() : text, style }]
  })
  const toggle = /data-toggle="true"[^>]* transform="([^"]+)"/.exec(markup)
  const lines = headingLayout(node.rect, headings, unit, top, translatedX(toggle?.[1]))
  return markup.replace(textSlot, (_, attributes, role) => {
    const { style, anchor } = headings.find(heading => heading.role === role) ?? {}
    const text = lines.get(role) ?? []
    lines.delete(role)
    return text.map(({ text, baseline, size, x }) =>
      `<text ${style} x="${x}" y="${baseline}" font-size="${size}" text-anchor="${anchor}">${escape(text)}</text>`).join(" ")
  }).replace(/<line class="st-diagramCard-rule"[^>]*\/>/g, "")
}

function labelShapes(label, size, unit) {
  const text = label.title ?? label.lines.join(" ")
  const choices = [[text]]
  // Try a line break where a full line cannot be seated near the route.
  const words = text.split(/\s+/)
  for (let i = 1; i < words.length; i++) choices.push([words.slice(0, i).join(" "), words.slice(i).join(" ")])
  return choices.map(lines => ({
    lines,
    width: Math.max(...lines.map(line => widthOf(line, "body", size))) + 6 * unit,
    height: (lines.length * 11 + 2.25) * unit,
  }))
}

function samples(points, step) {
  return points.slice(1).flatMap((end, i) => {
    const start = points[i]
    const count = Math.max(1, Math.ceil(Math.hypot(end.x - start.x, end.y - start.y) / step))
    return Array.from({ length: count + 1 }, (_, n) => ({
      x: start.x + (end.x - start.x) * n / count,
      y: start.y + (end.y - start.y) * n / count,
    }))
  })
}

function seats(label, edge, bounds, obstacles, otherEdges, unit, size) {
  const step = 4 * unit
  const route = samples(edge.points, step)
  const anchor = rectCenter(label.box)
  const candidates = []
  for (const shape of labelShapes(label, size, unit)) {
    const { width, height } = shape
    const x0 = bounds.x + width / 2 + unit
    const y0 = bounds.y + height / 2 + unit
    const x1 = bounds.x + bounds.width - width / 2 - unit
    const y1 = bounds.y + bounds.height - height / 2 - unit
    const centers = [anchor, ...route]
    for (let x = x0; x <= x1; x += step) {
      for (let y = y0; y <= y1; y += step) centers.push({ x, y })
    }
    for (const center of centers) {
      const box = { x: center.x - width / 2, y: center.y - height / 2, width, height }
      const clearance = padRect(box, unit)
      if (!rectContainsRect(bounds, clearance) || obstacles.some(card => rectsIntersect(clearance, card))) continue
      const onRoute = polylineIntersectsRect(edge.points, box)
      const distance = onRoute ? 0 : distanceToPolyline(center, edge.points)
      const foreign = otherEdges.some(other => polylineIntersectsRect(other.points, clearance))
      const score = distance * 3 + Math.hypot(center.x - anchor.x, center.y - anchor.y) * 0.25
        + (foreign ? 20 * unit : 0) + (shape.lines.length - 1) * 9 * unit
      candidates.push({ box, shape, score, onRoute })
    }
  }
  return { candidates: candidates.sort((a, b) => a.score - b.score), route }
}

function placeLabels(scene, bounds, unit, key) {
  const size = 9.02 * unit
  const obstacles = scene.nodes.flatMap(({ kind, rect, collapsed }) => {
    if (kind !== "zone" || collapsed) return [rect]
    const { x, y, width, height } = rect
    // An open zone can hold labels inside its border and below its header.
    return [{ x, y, width, height: Math.min(height, 25 * unit) },
      { x, y, width: unit, height }, { x: x + width - unit, y, width: unit, height },
      { x, y: y + height - unit, width, height: unit }]
  })
  const byId = new Map(scene.edges.map(edge => [edge.occurrence, edge]))
  const choices = scene.labels.flatMap(label => {
    const edge = byId.get(label.occurrence)
    if (!edge || edge.points.length < 2 || label.bundle) return []
    return [{ label, ...seats(label, edge, bounds, obstacles, scene.edges.filter(other => other !== edge), unit, size) }]
  }).sort((a, b) => a.candidates.length - b.candidates.length)
  const placed = []
  const markup = new Map()
  for (const { label, candidates, route } of choices) {
    for (const { box, shape, onRoute } of candidates) {
      if (placed.some(other => rectsIntersect(padRect(box, unit), other))) continue
      let leader
      if (!onRoute) {
        const center = rectCenter(box)
        const points = [...route].sort((a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y))
        const start = points.find(point => ![...obstacles, ...placed].some(other => polylineIntersectsRect([point, clampToRect(point, box)], other)))
        if (!start) continue
        const end = clampToRect(start, box)
        const leaderAttribute = key === "data-scene-label" ? "data-scene-leader" : "data-label-leader"
        leader = { tag: "path", attrs: { [leaderAttribute]: label.occurrence,
          d: `M${start.x} ${start.y}L${end.x} ${end.y}`, fill: "none",
          stroke: "var(--st-semantic-text-secondary, #475569)", "stroke-width": unit } }
      }
      placed.push(box)
      const { x, y, width, height } = box
      const lines = shape.lines.map((line, i) => ({
        tag: "text", content: line, attrs: { "text-anchor": "middle", x: width / 2, y: (10.1 + 11 * i) * unit,
          textLength: widthOf(line, "body", size), lengthAdjust: "spacingAndGlyphs" },
      }))
      const frame = { tag: "rect", attrs: { width, height, ...(label.pill && { rx: shape.lines.length > 1 ? 10 : height / 2 }),
        fill: label.pill?.surface ?? "var(--st-component-diagramScene-labelSurface, #ffffff)",
        stroke: label.pill?.stroke ?? "var(--st-component-diagramScene-labelBorder, #cbd5e1)",
        "stroke-width": label.pill?.width, "vector-effect": label.pill?.nonScaling ? "non-scaling-stroke" : undefined } }
      const group = { tag: "g", attrs: { [key]: label.occurrence, "data-phone-label": "",
        transform: `translate(${x} ${y})`, "aria-label": label.title ?? label.lines.join(" "),
        "font-size": size, fill: label.pill?.text ?? "var(--st-component-diagramScene-labelText, #172033)" },
        children: [frame, ...lines] }
      markup.set(label.occurrence, leader ? { tag: "g", attrs: {}, children: [leader, group] } : group)
      break
    }
  }
  return markup
}

export function phoneDrawingText(scene, bounds) {
  const unit = bounds.width / fittedWidth
  const labels = placeLabels(scene, bounds, unit, "data-scene-label")
  return {
    smallLabels: scene.labels.filter(label => !label.bundle && !label.erdPill && !labels.has(label.occurrence)).length,
    node: (node, markup) => cardText(node, markup, unit),
    label: id => labels.has(id) ? serializeView({ root: labels.get(id) }) : undefined,
  }
}

/** A dossier can also embed the retained DiagramView shape tree. */
export function phoneViewText(plan, drawing) {
  const [x, y, width, height] = plan.root.attrs.viewBox.split(" ").map(Number)
  const unit = width / fittedWidth
  const { boxes, links } = plan.facts
  const nodes = boxes.map(box => ({ kind: box.container ? "zone" : "card", rect: box.rect }))
  const edges = links.map(link => ({ ...link, occurrence: link.id }))
  const labels = links.flatMap(({ id, label }) => label ? [{ ...label, occurrence: id, title: label.text }] : [])
  const seats = placeLabels({ nodes, edges, labels }, { x, y, width, height }, unit, "data-label")
  const cards = new Map(drawing.scene.cards?.map(card => [card.id, card]))
  const layouts = new Map(boxes.map(box => [box.id, box.rect]))
  const rewriteCard = (shape, rect, card) => {
    const children = shape.children
    if (!children) return shape
    const headings = ["kicker", "title"].flatMap(role => {
      const lines = children.filter(child => child.tag === "text" && child.attrs["data-slot"] === role)
      const first = lines[0]
      if (!first) return []
      const text = card?.[role] || lines.map(line => line.content).join(" ")
      return [{ role, text, x: first.attrs.x, anchor: first.attrs["text-anchor"], first }]
    })
    const first = headings[0]?.first
    const toggle = children.find(child => child.attrs["data-toggle"] === "true")
    const lines = first ? headingLayout(rect, headings, unit, first.attrs.y - first.attrs["font-size"] * 0.8,
      translatedX(toggle?.attrs.transform)) : new Map()
    return { ...shape, children: children.flatMap(child => {
      if (child.tag === "svg") return [rewriteCard(child, rect, card)]
      const role = child.attrs["data-slot"]
      if (child.tag !== "text" || !role) return [child]
      const slot = lines.get(role) ?? []
      lines.delete(role)
      return slot.map(({ text, baseline, size, x }) =>
        ({ ...child, attrs: { ...child.attrs, x, y: baseline, "font-size": size }, content: text }))
    }) }
  }
  const root = { ...plan.root, children: plan.root.children.map(shape => {
    const id = shape.attrs["data-card"]
    if (drawing.notation === "atlas" && layouts.has(id)) return rewriteCard(shape, layouts.get(id), cards.get(id))
    return seats.get(shape.attrs["data-label"]) ?? shape
  }) }
  return { ...plan, root }
}
