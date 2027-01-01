import { distanceToPolyline, polylineIntersectsRect } from "../../diagram-canvas/src/geometry.ts"

const labelDistanceLimit = 24
const slack = 0.5

function contains(outer, inner) {
  return inner.x >= outer.x - slack && inner.y >= outer.y - slack &&
    inner.x + inner.width <= outer.x + outer.width + slack &&
    inner.y + inner.height <= outer.y + outer.height + slack
}

function distanceFromBox(box, points) {
  if (points.length < 2) return Infinity
  if (polylineIntersectsRect(points, box)) return 0
  const right = box.x + box.width
  const bottom = box.y + box.height
  const corners = [
    { x: box.x, y: box.y }, { x: right, y: box.y },
    { x: right, y: bottom }, { x: box.x, y: bottom },
  ]
  return Math.min(
    ...corners.map(point => distanceToPolyline(point, points)),
    ...points.map(({ x, y }) => Math.hypot(Math.max(box.x - x, x - right, 0), Math.max(box.y - y, y - bottom, 0))),
  )
}

export function drawingDiagnostics(bounds, nodes, routes, labels, { inline = false } = {}) {
  const problems = []
  const frames = new Map(nodes.filter(node => node.frame).map(node => [node.id, node.box]))
  for (const node of nodes) {
    const parent = frames.get(node.parent)
    if (parent && !contains(parent, node.box)) {
      problems.push(`${node.frame ? "zone" : "card"}-outside-zone: ${node.id} leaves ${node.parent}`)
    }
  }
  const byId = new Map(routes.map(route => [route.id, route.points]))
  for (const { id, box, leader } of labels) {
    if (!contains(bounds, box)) problems.push(`label-outside-drawing: ${id}`)
    if (leader?.length >= 2 && !inline) continue
    const distance = distanceFromBox(box, byId.get(id) ?? [])
    if (distance > (inline ? slack : labelDistanceLimit)) {
      problems.push(`label-detached: ${id} is ${distance.toFixed(1)} units from its line`)
    }
  }
  return problems
}

const floors = { title: 14, label: 11 }
const readingFloor = 12

/** Smallest text of each kind in CSS pixels, when the drawing fills a stage of this width. */
export function textSizes(svg, stage) {
  const width = Number(/viewBox="[^ ]+ [^ ]+ ([^ ]+)/.exec(svg)[1])
  const sizes = new Map()
  for (const [, attributes] of svg.matchAll(/<text([^>]*)>/g)) {
    const size = Number(/font-size="([^"]+)"/.exec(attributes)?.[1]) * stage / width
    const kind = /class="[^"]*-(\w+)"/.exec(attributes)?.[1] ?? "text"
    if (size) sizes.set(kind, Math.min(size, sizes.get(kind) ?? Infinity))
  }
  return sizes
}

/** Refuse small text, and cards stacked one by one where two fit side by side. */
export function phoneDiagnostics(svg, boxes, width, stage) {
  const problems = []
  for (const [kind, size] of textSizes(svg, stage)) {
    const floor = floors[kind] ?? readingFloor
    if (size < floor) problems.push(`phone-text-size: ${kind} text is ${size.toFixed(1)} px on a phone, below ${floor} px`)
  }
  const levels = new Map()
  for (const box of boxes) levels.set(box.node.parent, [...levels.get(box.node.parent) ?? [], box])
  for (const level of levels.values()) {
    const left = Math.min(...level.map(box => box.x)), right = Math.max(...level.map(box => box.x + box.width))
    const alone = box => box.solid && !level.some(other => other !== box && other.y < box.y + box.height && box.y < other.y + other.height)
    // A single card next to an open zone keeps its authored place.
    const stacked = level.filter((box, index) => alone(box) && [level[index - 1], level[index + 1]].some(other => other && alone(other)))
    if (stacked.length) problems.push(`phone-columns: ${stacked.map(box => box.id).join(", ")} are stacked where two cards fit across`)
    if (left < 0 || right > width) problems.push("phone-width: the drawing leaves the screen")
  }
  return problems
}
