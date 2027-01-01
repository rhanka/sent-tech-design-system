/** Fold states of a drawing: which ones are one click away, and how a page stores their drawings. */

const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")

export function foldsToExpand(drawing, containers, collapsed) {
  return drawing.kind === "diagram"
    ? containers.every(id => collapsed.includes(id))
    : collapsed.some(id => containers.includes(id))
}

/** One character per container, so that the order of the folded ids does not matter. */
export const stateKey = (containers, collapsed) => containers.map(id => collapsed.includes(id) ? "1" : "0").join("")

export function toggled(collapsed, id) {
  const next = new Set(collapsed)
  if (!next.delete(id)) next.add(id)
  return [...next]
}

/** Every state one click away: the "fold all" command first, then each container the drawing shows. */
export function nextStates(drawing, { svg, containers, collapsed }) {
  if (!containers.length) return []
  const shown = containers.filter(id => svg.includes(`="${escape(id)}"`))
  return [foldsToExpand(drawing, containers, collapsed) ? [] : containers, ...shown.map(id => toggled(collapsed, id))]
}

/**
 * Two fold states share nearly all of their markup. Each distinct piece is
 * written once, and a state is a list of pieces; `null` is a refused state.
 */
export function packStates(states) {
  const pieces = new Map()
  const packed = Object.fromEntries([...states].map(([key, svg]) => [key, svg && svg.split(/(?=<)/).map(piece => {
    if (!pieces.has(piece)) pieces.set(piece, pieces.size)
    return pieces.get(piece)
  })]))
  return { pieces: [...pieces.keys()], states: packed }
}

export function unpackStates({ pieces, states }) {
  return new Map(Object.entries(states).map(([key, list]) => [key, list && list.map(index => pieces[index]).join("")]))
}
