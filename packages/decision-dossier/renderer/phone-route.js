// Orthogonal connector routing on the free tracks between phone cards.
const clearance = 3.5
const stubLength = 8
const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]]

class Heap {
  items = []
  push(cost, value) {
    const { items } = this
    let index = items.length
    items.push([cost, value])
    while (index && items[(index - 1) >> 1][0] > cost) {
      items[index] = items[(index - 1) >> 1]
      index = (index - 1) >> 1
    }
    items[index] = [cost, value]
  }
  pop() {
    const { items } = this
    const top = items[0], last = items.pop()
    if (items.length) {
      let index = 0
      for (;;) {
        let child = index * 2 + 1
        if (child >= items.length) break
        if (child + 1 < items.length && items[child + 1][0] < items[child][0]) child++
        if (items[child][0] >= last[0]) break
        items[index] = items[child]
        index = child
      }
      items[index] = last
    }
    return top
  }
}

const unique = values => [...new Set(values.map(value => Math.round(value * 4) / 4))].sort((a, b) => a - b)

/**
 * boxes: every card and zone { id, x, y, width, height, solid, ancestors }.
 * walls: text bands a connector must not cross. tracks: preferred coordinates { x, y }.
 */
export function routeLinks(links, boxes, walls, tracks) {
  const byId = new Map(boxes.map(box => [box.id, box]))
  const portsOf = box => [
    ...[0.5, 0.3, 0.7, 0.14, 0.86].flatMap((at, rank) => [2, 3].map(side =>
      ({ x: box.x + box.width * at, y: side === 2 ? box.y + box.height : box.y, side, rank }))),
    ...[0.5, 0.25, 0.75].flatMap((at, rank) => [0, 1].map(side =>
      ({ x: side === 0 ? box.x + box.width : box.x, y: box.y + (box.solid ? box.height : Math.min(box.height, 44)) * at, side, rank }))),
  ].map(port => ({ ...port, x: Math.round(port.x * 4) / 4, y: Math.round(port.y * 4) / 4, key: `${box.id}/${port.side}/${port.rank}` }))
  const ends = new Set(links.flatMap(link => [link.from, link.to]))
  const ports = new Map([...ends].map(id => [id, portsOf(byId.get(id))]))
  const all = [...ports.values()].flat()
  const xs = unique([...tracks.x, ...all.filter(port => port.side > 1).map(port => port.x)])
  const ys = unique([...tracks.y, ...all.filter(port => port.side < 2).map(port => port.y)])
  const nx = xs.length, ny = ys.length
  const solids = [...boxes.filter(box => box.solid), ...walls].map(box => ({
    left: box.x - clearance, right: box.x + box.width + clearance, top: box.y - clearance, bottom: box.y + box.height + clearance,
  }))
  const frames = boxes.filter(box => !box.solid)
  // A segment is named by its first point. Infinity marks a blocked segment.
  const across = new Float64Array(nx * ny).fill(Infinity)
  const down = new Float64Array(nx * ny).fill(Infinity)
  for (let j = 0; j < ny; j++) {
    const row = solids.filter(box => ys[j] > box.top && ys[j] < box.bottom)
    const edge = frames.filter(box => Math.min(Math.abs(ys[j] - box.y), Math.abs(ys[j] - box.y - box.height)) < 2.5)
    for (let i = 0; i + 1 < nx; i++) {
      if (row.some(box => xs[i + 1] > box.left && xs[i] < box.right)) continue
      across[j * nx + i] = (xs[i + 1] - xs[i]) * (edge.some(box => xs[i + 1] > box.x && xs[i] < box.x + box.width) ? 5 : 1)
    }
  }
  for (let i = 0; i < nx; i++) {
    const column = solids.filter(box => xs[i] > box.left && xs[i] < box.right)
    const edge = frames.filter(box => Math.min(Math.abs(xs[i] - box.x), Math.abs(xs[i] - box.x - box.width)) < 2.5)
    for (let j = 0; j + 1 < ny; j++) {
      if (column.some(box => ys[j + 1] > box.top && ys[j] < box.bottom)) continue
      down[j * nx + i] = (ys[j + 1] - ys[j]) * (edge.some(box => ys[j + 1] > box.y && ys[j] < box.y + box.height) ? 5 : 1)
    }
  }
  const usedAcross = new Uint8Array(nx * ny), usedDown = new Uint8Array(nx * ny), usedPorts = new Map()

  /** The first grid point a straight end reaches, outside the clearance of its card. */
  function stub(port, inward) {
    const [dx, dy] = directions[port.side].map(value => inward ? -value : value)
    const values = dx ? xs : ys
    const fixed = dx ? ys.indexOf(port.y) : xs.indexOf(port.x)
    const at = dx ? port.x : port.y, sign = dx || dy
    let index = sign > 0 ? values.findIndex(value => value >= at + stubLength) : values.findLastIndex(value => value <= at - stubLength)
    if (index < 0 || fixed < 0) return
    const far = values[index]
    const low = Math.min(at, far), high = Math.max(at, far)
    if (solids.some(box => dx
      ? port.y > box.top && port.y < box.bottom && high > box.left && low < box.right && !(port.x >= box.left && port.x <= box.right && (sign > 0 ? port.x >= box.right - clearance - 0.5 : port.x <= box.left + clearance + 0.5))
      : port.x > box.left && port.x < box.right && high > box.top && low < box.bottom && !(port.y >= box.top && port.y <= box.bottom && (sign > 0 ? port.y >= box.bottom - clearance - 0.5 : port.y <= box.top + clearance + 0.5)))) return
    return { node: dx ? fixed * nx + index : index * nx + fixed, heading: directions.findIndex(([x, y]) => x === dx && y === dy), length: high - low }
  }

  const routes = new Map()
  const middle = id => { const box = byId.get(id); return { x: box.x + box.width / 2, y: box.y + box.height / 2 } }
  const reach = link => { const a = middle(link.from), b = middle(link.to); return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) }
  for (const link of [...links].sort((a, b) => reach(a) - reach(b))) {
    const from = byId.get(link.from), to = byId.get(link.to)
    const starts = ports.get(link.from).flatMap(port => {
      const end = stub(port, to.ancestors.includes(link.from))
      return end ? [{ port, ...end }] : []
    })
    const goals = new Map()
    for (const port of ports.get(link.to)) {
      const end = stub(port, from.ancestors.includes(link.to))
      if (!end) continue
      goals.set(end.node, [...goals.get(end.node) ?? [], { port, ...end }])
    }
    const penalty = port => (usedPorts.get(port.key) ?? 0) * 90 + port.rank * 3
    const cost = new Float64Array(nx * ny * 4).fill(Infinity)
    const previous = new Int32Array(nx * ny * 4).fill(-1)
    const origin = new Map()
    const heap = new Heap()
    for (const start of starts) {
      const state = start.node * 4 + start.heading
      const value = start.length + penalty(start.port)
      if (value < cost[state]) { cost[state] = value; origin.set(state, start.port); heap.push(value, state) }
    }
    let best = { cost: Infinity }
    while (heap.items.length) {
      const [value, state] = heap.pop()
      if (value >= best.cost) break
      if (value > cost[state]) continue
      const node = state >> 2, heading = state & 3
      for (const goal of goals.get(node) ?? []) {
        const inward = goal.heading ^ 1
        if (inward === (heading ^ 1)) continue
        const total = value + goal.length + penalty(goal.port) + (inward === heading ? 0 : 14)
        if (total < best.cost) best = { cost: total, state, port: goal.port }
      }
      const i = node % nx, j = (node - i) / nx
      for (let next = 0; next < 4; next++) {
        if (next === (heading ^ 1)) continue
        const [dx, dy] = directions[next]
        const segment = dx ? node - (dx < 0 ? 1 : 0) : node - (dy < 0 ? nx : 0)
        if (dx < 0 && i === 0 || dx > 0 && i + 1 >= nx || dy < 0 && j === 0 || dy > 0 && j + 1 >= ny) continue
        const length = (dx ? across : down)[segment]
        if (length === Infinity) continue
        const target = node + dx + dy * nx
        const shared = (dx ? usedAcross : usedDown)[segment]
        const crossed = dx ? usedDown[target] : usedAcross[target]
        const total = value + length + (next === heading ? 0 : 14) + (shared ? 40 + length * 5 : 0) + (crossed ? 7 : 0)
        const nextState = target * 4 + next
        if (total >= cost[nextState]) continue
        cost[nextState] = total
        previous[nextState] = state
        heap.push(total, nextState)
      }
    }
    if (best.cost === Infinity) { routes.set(link.id, undefined); continue }
    const points = [{ x: best.port.x, y: best.port.y }]
    let state = best.state
    for (;;) {
      const node = state >> 2, i = node % nx, j = (node - i) / nx
      points.push({ x: xs[i], y: ys[j] })
      const before = previous[state]
      if (before < 0) break
      const old = before >> 2
      if (Math.abs(old - node) === 1) usedAcross[Math.min(old, node)] = 1
      else usedDown[Math.min(old, node)] = 1
      state = before
    }
    const start = origin.get(state)
    points.push({ x: start.x, y: start.y })
    usedPorts.set(start.key, (usedPorts.get(start.key) ?? 0) + 1)
    usedPorts.set(best.port.key, (usedPorts.get(best.port.key) ?? 0) + 1)
    points.reverse()
    routes.set(link.id, points.filter((point, index) => {
      const a = points[index - 1], b = points[index + 1]
      return !a || !b || !(a.x === point.x && b.x === point.x || a.y === point.y && b.y === point.y)
    }))
  }
  return routes
}
