/** Room between the text of a link label and the inner edge of its frame. */
const inset = 4

/**
 * The frame that holds the painted text of a link label. It grows evenly, turns
 * to the free side next to a card or the edge of the drawing, and never shrinks
 * below its planned box. Without enough room, `scale` reduces the text instead.
 * Every box uses drawing units; `text` is the painted box of the lines.
 */
export function labelFrame(box, text, { bounds, obstacles = [], stroke = 0 }) {
  const margin = inset + stroke / 2
  let low = bounds.x + stroke / 2
  let high = bounds.x + bounds.width - stroke / 2
  const middle = box.x + box.width / 2
  for (const other of obstacles) {
    if (other.y >= box.y + box.height || other.y + other.height <= box.y) continue
    if (other.x + other.width / 2 < middle) low = Math.max(low, other.x + other.width + stroke / 2)
    else high = Math.min(high, other.x - stroke / 2)
  }
  // The planned box is always free, even when it already touches a neighbour.
  low = Math.min(low, box.x)
  high = Math.max(high, box.x + box.width)
  const needed = text.width + 2 * margin
  const width = Math.min(Math.max(box.width, needed), high - low)
  const x = Math.min(Math.max(middle - width / 2, low), high - width)
  return { x, width, scale: Math.min(1, (width - 2 * margin) / text.width) }
}

const boxOf = (node, toDrawing) => {
  const box = node.getBBox()
  const { a, d, e, f } = toDrawing.multiply(node.getScreenCTM())
  return { x: box.x * a + e, y: box.y * d + f, width: box.width * a, height: box.height * d }
}

/** Fit every link label of a mounted drawing to the font the reader's browser paints. */
export function fitLabelFrames(svg) {
  const matrix = svg.getScreenCTM()
  const labels = [...svg.querySelectorAll("[data-scene-label]")]
  if (!matrix || !labels.length || !svg.getBoundingClientRect().width) return
  const toDrawing = matrix.inverse()
  const items = labels.flatMap(label => {
    const frame = label.querySelector("rect")
    const lines = [...label.querySelectorAll("text")]
    // A relation list aligns its lines and rules on its own columns.
    if (!frame || !lines.length || label.querySelector("[data-bundle-relation]")) return []
    // Start from the planned label: this runs again when the painted size changes.
    frame.dataset.x ??= frame.getAttribute("x") ?? "0"
    frame.dataset.width ??= frame.getAttribute("width")
    frame.setAttribute("x", frame.dataset.x)
    frame.setAttribute("width", frame.dataset.width)
    for (const line of lines) {
      line.dataset.x ??= line.getAttribute("x")
      line.setAttribute("x", line.dataset.x)
      line.removeAttribute("font-size")
    }
    return [{ label, frame, lines }]
  })
  const cards = [...svg.querySelectorAll('[data-scene-kind="card"], [data-scene-kind="zone"]:has(> svg > [data-collapsed="true"])')]
    .map(card => boxOf(card.querySelector("rect") ?? card, toDrawing))
  const frames = new Map(labels.flatMap(label => {
    const frame = label.querySelector("rect")
    return frame ? [[frame, boxOf(frame, toDrawing)]] : []
  }))
  const bounds = svg.viewBox.baseVal
  for (const { label, frame, lines } of items) {
    const box = frames.get(frame)
    const widths = lines.map(line => line.getBBox().width)
    const fitted = labelFrame(box, { width: Math.max(...widths) }, {
      bounds, stroke: parseFloat(getComputedStyle(frame).strokeWidth) || 0,
      obstacles: [...cards, ...[...frames].filter(([other]) => other !== frame).map(([, other]) => other)],
    })
    if (fitted.width === box.width && fitted.scale === 1) continue
    const shift = fitted.x - box.x
    const x = Number(frame.dataset.x) + shift
    frame.setAttribute("x", x)
    frame.setAttribute("width", fitted.width)
    const size = parseFloat(getComputedStyle(label).fontSize)
    for (const line of lines) {
      line.setAttribute("x", x + fitted.width / 2)
      if (fitted.scale < 1) line.setAttribute("font-size", size * fitted.scale)
    }
    frames.set(frame, { ...box, x: fitted.x, width: fitted.width })
  }
}
