export function inspectGeometry() {
  const failures = []
  const drawings = [...document.querySelectorAll('[data-dossier-drawing]')].filter(node => node.getClientRects().length)
  const diagrams = {}
  let labels = 0
  for (const drawing of drawings) {
    if (drawing.dataset.variant === 'phone') {
      inspectPhone(drawing)
      continue
    }
    const svg = drawing.querySelector('.st-diagramView-stage > svg')
    const name = drawing.dataset.dossierDrawing
    const bounds = svg.viewBox.baseVal
    const stageBox = svg.parentElement.getBoundingClientRect()
    const svgBox = svg.getBoundingClientRect()
    const inset = Math.min(svgBox.left - stageBox.left, stageBox.right - svgBox.right,
      svgBox.top - stageBox.top, stageBox.bottom - svgBox.bottom)
    if (inset < 7.5) failures.push(name + ' has less than 8 px of drawing inset')
    const painted = svg.getBBox()
    const blankBelow = (bounds.y + bounds.height - painted.y - painted.height) * svgBox.height / bounds.height
    if (blankBelow > 32) failures.push(name + ' reserves ' + Math.round(blankBelow) + ' px below the drawing')
    const controls = drawing.querySelector('.dossier-drawing-controls')
    const buttons = [...controls.querySelectorAll('button')]
    const expected = ['out', 'in', 'fit', ...(JSON.parse(drawing.dataset.containers).length ? ['fold'] : []), 'fullscreen']
    if (buttons.map(button => button.dataset.drawingAction).join() !== expected.join()) failures.push(name + ' has unexpected toolbar actions')
    const tops = new Set(buttons.map(button => button.getBoundingClientRect().top))
    if (tops.size !== 1 || controls.scrollWidth > controls.clientWidth + 1) failures.push(name + ' toolbar does not fit in one row')
    for (const button of buttons) {
      const box = button.getBoundingClientRect()
      const hitArea = getComputedStyle(button, '::before')
      const label = button.getAttribute('aria-label')
      if (box.width !== 36 || box.height !== 36 || hitArea.minWidth !== '44px' || hitArea.minHeight !== '44px' ||
          !label || button.closest('.st-tooltip').querySelector('[role="tooltip"]').textContent !== label) {
        failures.push(name + ' has an invalid toolbar button: ' + label)
      }
    }
    if (!/^100\s*%$/.test(controls.querySelector('span[data-drawing-zoom]').textContent)) failures.push(name + ' has no fit readout')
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
  function inspectPhone(drawing) {
    const name = drawing.dataset.dossierDrawing
    const root = drawing.querySelector('.dossier-phone-cards')
    const cards = [...root.querySelectorAll('.dossier-phone-card')].map(card => card.getBoundingClientRect())
    diagrams[name] = 'phone ' + cards.length
    labels += root.querySelectorAll('[data-phone-link]').length
    const across = Math.max(...cards.map(a => cards.filter(b => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2).length))
    if (across !== Math.min(cards.length, 2)) failures.push(name + ' shows ' + across + ' cards across')
    for (const [selector, floor] of [['strong', 14], ['span', 12], ['small', 12], ['li, li b', 11]]) {
      for (const node of root.querySelectorAll(selector)) {
        if (parseFloat(getComputedStyle(node).fontSize) < floor) failures.push(name + ' has ' + selector + ' text under ' + floor + ' px')
      }
    }
    const frame = drawing.closest('.st-decisionDossier__card')?.getBoundingClientRect()
    const box = root.getBoundingClientRect()
    if (frame && (box.left < frame.left || box.right > frame.right)) failures.push(name + ' leaves the page card')
    for (const node of [root, ...root.querySelectorAll('*')]) {
      const style = getComputedStyle(node)
      if (style.borderTopLeftRadius !== '0px' || style.borderBottomRightRadius !== '0px') failures.push(name + ' has rounded corners')
      if (Math.max(...['Top', 'Right', 'Bottom', 'Left'].map(side => parseFloat(style['border' + side + 'Width']))) > 2) failures.push(name + ' has a thick border')
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 1) failures.push(name + ' cuts ' + node.textContent.slice(0, 30))
    }
  }
  return {
    failures, diagrams, labels, count: drawings.length,
    overflow: document.documentElement.scrollWidth - innerWidth,
  }
}
