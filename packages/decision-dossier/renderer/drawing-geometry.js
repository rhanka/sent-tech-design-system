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

export function drawingDiagnostics(bounds, nodes, routes, labels) {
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
    if (leader?.length >= 2) continue
    const distance = distanceFromBox(box, byId.get(id) ?? [])
    if (distance > labelDistanceLimit) {
      problems.push(`label-detached: ${id} is ${distance.toFixed(1)} units from its line`)
    }
  }
  return problems
}
