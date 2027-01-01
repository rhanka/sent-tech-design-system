import { distanceToPolyline, polylineIntersectsRect } from "../../diagram-canvas/src/geometry.ts"

const labelDistanceLimit = 24
const slack = 0.5
/** Room between the rows of a drawing, in card heights. */
export const CARD_GAP_LIMIT = 0.5
/** Width over height of a drawing on a wide screen, around 16:9. */
export const WIDE_RATIO = [1.3, 2.4]
/** Free room around a link label: one line of its own text. */
const labelRoom = 18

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

const grow = (box, by) => ({ x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by })
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** An ArchiMate element that holds others is drawn as a frame, whatever its own kind. */
export function frameKinds(nodes) {
  const parents = new Set(nodes.map(node => node.parent))
  return nodes.map(node => parents.has(node.id) ? { ...node, frame: true, card: false } : node)
}

/** Reserved label bands divide the otherwise empty space between card rows. */
function emptyGap(top, bottom, labels) {
  let largest = 0
  for (const label of labels) {
    if (label.y >= bottom) break
    if (label.y + label.height <= top) continue
    largest = Math.max(largest, label.y - top)
    top = Math.max(top, label.y + label.height)
  }
  return Math.max(largest, bottom - top)
}

/** Shape of a laid-out drawing: its ratio, the largest gap between rows, and the labels too close to something else. */
export function drawingShape(nodes, routes, labels) {
  const cards = nodes.filter(node => !node.frame).map(node => node.box)
  const left = Math.min(...nodes.map(({ box }) => box.x))
  const top = Math.min(...nodes.map(({ box }) => box.y))
  const width = Math.max(...nodes.map(({ box }) => box.x + box.width)) - left
  const height = Math.max(...nodes.map(({ box }) => box.y + box.height)) - top
  const rows = []
  for (const card of [...cards].sort((a, b) => a.y - b.y)) {
    const row = rows.find(row => card.y < row.y + row.height / 2 && card.y + card.height > row.y + row.height / 2)
    if (row) row.height = Math.max(row.height, card.height)
    else rows.push({ y: card.y, height: card.height })
  }
  const tall = cards.map(card => card.height).sort((a, b) => a - b)[cards.length >> 1] ?? 1
  const firstInZone = new Map()
  for (const { parent, box } of nodes) {
    firstInZone.set(parent, Math.min(box.y, firstInZone.get(parent) ?? Infinity))
  }
  const headers = nodes.flatMap(({ id, frame, box, header }) => {
    const first = firstInZone.get(id)
    return frame && header && first > box.y ? [{ y: box.y, height: first - box.y }] : []
  })
  const ink = [...headers, ...labels.map(({ box }) => box)].sort((a, b) => a.y - b.y)
  const gap = Math.max(0, ...rows.slice(1).map((row, index) =>
    emptyGap(rows[index].y + rows[index].height, row.y, ink))) / tall
  const crowded = labels.flatMap(({ id, box }) => {
    const room = grow(box, labelRoom - slack)
    const near = []
    if (cards.some(card => overlaps(room, card))) near.push(id + " is less than one line from a card")
    for (const route of routes) {
      if (route.id !== id && polylineIntersectsRect(route.points, room)) near.push(id + " is less than one line from " + route.id)
    }
    return near
  })
  return { cards: cards.length, ratio: width / height, gap, crowded }
}
