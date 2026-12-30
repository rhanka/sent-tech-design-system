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

function columnsOf(cards) {
  const edges = [...new Set(cards.flatMap(card => [card.y, card.y + card.height]))].sort((a, b) => a - b)
  const sorted = [...cards].sort((a, b) => a.x + a.width - b.x - b.width)
  let widest = 0
  for (let index = 1; index < edges.length; index++) {
    const y = (edges[index] + edges[index - 1]) / 2
    let occupied = -Infinity
    let across = 0
    for (const card of sorted) {
      if (y <= card.y + slack || y >= card.y + card.height - slack || card.x < occupied - slack) continue
      occupied = card.x + card.width
      across++
    }
    widest = Math.max(widest, across)
  }
  return widest
}

export function drawingDiagnostics(bounds, nodes, routes, labels, { inline = false, portrait = false } = {}) {
  const problems = []
  const frames = new Map(nodes.filter(node => node.frame).map(node => [node.id, node.box]))
  for (const node of nodes) {
    const parent = frames.get(node.parent)
    if (parent && !contains(parent, node.box)) {
      problems.push(`${node.frame ? "zone" : "card"}-outside-zone: ${node.id} leaves ${node.parent}`)
    }
  }
  if (portrait) {
    const cards = nodes.filter(node => node.card).map(node => node.box)
    const columns = columnsOf(cards)
    if (cards.length > 1 && columns !== 2) problems.push(`portrait-columns: expected two cards across, found ${columns}`)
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
