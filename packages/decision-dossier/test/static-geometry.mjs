export function inspectGeometry() {
  const failures = []
  const drawings = [...document.querySelectorAll('[data-dossier-drawing]')].filter(node => node.getClientRects().length)
  const diagrams = {}
  let labels = 0
  for (const drawing of drawings) {
    const svg = drawing.querySelector('.st-diagramView-stage > svg')
    const name = drawing.dataset.dossierDrawing
    const bounds = svg.viewBox.baseVal
    const phone = drawing.dataset.variant === 'phone'
    if (phone && bounds.width / bounds.height > 9 / 16 + 0.001) failures.push(name + ' is wider than the 9:16 portrait frame')
    if (phone && svg.parentElement.scrollWidth > svg.parentElement.clientWidth + 1) failures.push(name + ' overflows its stage at fit')
    const toWorld = svg.getScreenCTM().inverse()
    diagrams[name] = drawing.dataset.variant + ' ' + svg.getAttribute('viewBox')
    const position = (node, x, y) => new DOMPoint(x, y).matrixTransform(node.getScreenCTM()).matrixTransform(toWorld)
    const rect = node => {
      const box = node.getBoundingClientRect()
      const top = new DOMPoint(box.left, box.top).matrixTransform(toWorld)
      const bottom = new DOMPoint(box.right, box.bottom).matrixTransform(toWorld)
      return { l: top.x, r: bottom.x, t: top.y, b: bottom.y }
    }
    const native = svg.querySelector('[data-scene-occurrence]') !== null
    const paintedCards = [...svg.querySelectorAll(native
      ? '[data-scene-kind=card] > :is(svg, .st-diagramArchimateCard)'
      : ':scope > [data-card]:not([data-container=open])')].map(card => {
      if (native && card.matches("svg")) return rect(card)
      const shapes = [...card.querySelectorAll('rect, path, polygon')].filter(shape => {
        const style = getComputedStyle(shape)
        return style.pointerEvents !== 'all' && style.stroke !== 'none' && style.stroke !== 'rgba(0, 0, 0, 0)'
      }).map(rect)
      return shapes.sort((a, b) => (b.r - b.l) * (b.b - b.t) - (a.r - a.l) * (a.b - a.t))[0] ?? rect(card)
    })
    if (phone && paintedCards.length > 1) {
      const edges = [...new Set(paintedCards.flatMap(card => [card.t, card.b]))].sort((a, b) => a - b)
      const across = Math.max(...edges.slice(1).map((edge, index) => {
        const y = (edge + edges[index]) / 2
        const cards = paintedCards.filter(card => y > card.t + 1 && y < card.b - 1)
          .sort((left, right) => left.r - right.r)
        let right = -Infinity
        let count = 0
        for (const card of cards) {
          if (card.l < right - 1) continue
          right = card.r
          count++
        }
        return count
      }))
      if (across !== 2) failures.push(name + ' shows ' + across + ' cards across')
    }
    for (const label of svg.querySelectorAll('[data-label], [data-scene-label]')) {
      labels++
      const id = label.dataset.label ?? label.dataset.sceneLabel
      const key = CSS.escape(id)
      const box = rect(label)
      const desc = name + '/' + id
      if (box.l < bounds.x - 0.5 || box.t < bounds.y - 0.5 ||
          box.r > bounds.x + bounds.width + 0.5 || box.b > bounds.y + bounds.height + 0.5) failures.push(desc + ' outside drawing')
      if (paintedCards.some(card => Math.min(box.r, card.r) - Math.max(box.l, card.l) > 2 &&
          Math.min(box.b, card.b) - Math.max(box.t, card.t) > 2)) failures.push(desc + ' overlaps a card')
      if (svg.querySelector('[data-scene-leader="' + key + '"], [data-label-leader="' + key + '"]')) continue
      let distance = Infinity
      const routes = svg.querySelectorAll('[data-scene-edge="' + key + '"], [data-link="' + key +
        '"] > :is(path, polyline), [data-archimate-live-edge="' + key + '"] :is(path, polyline)')
      for (const route of routes) {
        if (!(route instanceof SVGGeometryElement)) continue
        const length = route.getTotalLength()
        const steps = Math.max(1, Math.ceil(length / 4))
        for (let i = 0; i <= steps; i++) {
          const point = route.getPointAtLength(length * i / steps)
          const { x, y } = position(route, point.x, point.y)
          distance = Math.min(distance, Math.hypot(Math.max(box.l - x, x - box.r, 0), Math.max(box.t - y, y - box.b, 0)))
        }
      }
      if (distance > 24) failures.push(desc + ' detached at ' + distance.toFixed(1) + ' units')
    }
  }
  return {
    failures, diagrams, labels, count: drawings.length,
    overflow: document.documentElement.scrollWidth - innerWidth,
  }
}
