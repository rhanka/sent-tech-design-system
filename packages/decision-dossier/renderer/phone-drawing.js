import { iconGroupFor, toggleGlyph, toggleStyle } from "../../diagram-canvas/src/presentation/renderCardSvg.ts"
import { connectorDashPaint, LINK_STROKE } from "../../diagram-canvas/src/presentation/connectorStyle.ts"
import { renderArchimateEdgeSvg } from "../../diagram-canvas/src/presentation/archimate-sparx.ts"
import { getDiagramGlyph } from "../../diagram-canvas/src/presentation/registry.ts"
import { phoneDiagnostics } from "./drawing-geometry.js"
import { phoneModel } from "./phone-model.js"
import { routeLinks } from "./phone-route.js"

/** Drawing units equal CSS pixels at the narrowest supported stage, on a 360 px screen. */
export const phoneWidth = { block: 332, option: 302 }
export const phoneType = { title: 14.5, body: 13, kicker: 12.25, label: 12, legend: 12.5 }

const margin = 12
const gutter = 30
const lineHeight = { title: 18, body: 16.5, kicker: 15, legend: 17 }
const bar = 3
const inset = { left: 10, right: 7, top: 9, bottom: 10 }
const iconSize = 24
const toggleSize = 24
const headLength = 7
const ink = "var(--st-component-diagramCard-text, var(--st-semantic-text-primary))"
const secondary = "var(--st-component-diagramCard-secondaryText, var(--st-semantic-text-secondary))"

const escape = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")

/** Generous sans-serif advance widths, so wrapped text also fits fallback fonts. */
export function textWidth(text, size, weight = 400) {
  let em = 0
  for (const char of text.normalize("NFD").replace(/\p{M}/gu, "")) {
    em += /[iljI.,:;'’|!]/.test(char) ? 0.29 : /[frt()\-/ ]/.test(char) ? 0.38 : /[mMW@%—]/.test(char) ? 0.92 :
      /[w]/.test(char) ? 0.8 : /[A-Z&]/.test(char) ? 0.71 : /[\x20-\x7e]/.test(char) ? 0.585 : 1
  }
  return em * size * (weight >= 600 ? 1.05 : 1)
}

function wrap(text, width, size, weight, spacing = 0) {
  const measure = value => textWidth(value, size, weight) + value.length * spacing
  const lines = []
  let line = ""
  // A path or a compound name may also break after its own separators.
  for (const word of text.trim().split(/\s+/).flatMap(word => measure(word) <= width ? [[word, " "]] :
    word.split(/(?<=[-/_.@])/).map((part, index) => [part, index ? "" : " "]))) {
    let [part, glue] = word
    if (line && measure(line + glue + part) <= width) { line += glue + part; continue }
    if (line) lines.push(line)
    while (measure(part) > width && part.length > 1) {
      let length = part.length - 1
      while (length > 1 && measure(part.slice(0, length) + "-") > width) length--
      if (part.length - length < 3 && length > 4) length = part.length - 3
      lines.push(part.slice(0, length) + "-")
      part = part.slice(length)
    }
    line = part
  }
  if (line) lines.push(line)
  return lines
}

const printed = (lines, { x, y, size, weight = 400, fill = ink, kind, role = "card", anchor, upper }) => lines.map((line, index) =>
  `<text class="st-diagram${role === "zone" ? "Zone" : "Card"}-${kind}" x="${x}" y="${y + index * lineHeight[kind === "title" || kind === "kicker" ? kind : "body"]}"${anchor ? ` text-anchor="${anchor}"` : ""} font-size="${size}" font-weight="${weight}" fill="${fill}"${upper ? ' letter-spacing="0.04em" style="text-transform:uppercase"' : ""}>${escape(line)}</text>`).join("")

/** Lay out the text of a card, a folded zone or an open zone's header. */
function face(node, width, foldable, left = inset.left, below = inset.bottom) {
  const room = width - left - inset.right
  const parts = []
  const role = node.zone ? "zone" : "card"
  const glyph = node.icon && getDiagramGlyph(node.icon)
  const icon = node.icon ? iconGroupFor(node.icon, glyph, left - 2, inset.top - 2, iconSize) : ""
  const kickerLeft = left + (icon ? iconSize + 4 : 0)
  const kickerText = node.kicker?.toLocaleUpperCase()
  const spacing = phoneType.kicker * 0.04
  const aside = width - kickerLeft - inset.right - (foldable ? toggleSize + 8 : 0)
  const kicker = kickerText ? wrap(kickerText, aside, phoneType.kicker, 400, spacing) : []
  // One or two whole lines sit beside the icon. A longer kicker goes under it.
  const beside = (kicker.length === 1 || kicker.length === 2 && icon) && !kicker.some(line => line.endsWith("-") && !kickerText.includes(line))
  let y = inset.top
  const wideTitle = !kicker.length || !beside
  if (icon || foldable || beside) {
    parts.push(icon)
    if (beside) parts.push(printed(kicker, { x: kickerLeft, y: y + (kicker.length > 1 ? 9 : 14.5), size: phoneType.kicker, fill: secondary, kind: "kicker", role, upper: true }))
    const title = wrap(node.title, aside, phoneType.title, 700)
    if (wideTitle && !kicker.length && title.length === 1 && !title[0].endsWith("-")) {
      parts.push(printed(title, { x: kickerLeft, y: y + 15.5, size: phoneType.title, weight: 700, kind: "title", role }))
      y += iconSize + 2
    } else {
      y += beside && kicker.length > 1 ? iconSize + 4 : iconSize
      if (kicker.length && !beside) {
        const lines = wrap(kickerText, room, phoneType.kicker, 400, spacing)
        parts.push(printed(lines, { x: left, y: y + 12, size: phoneType.kicker, fill: secondary, kind: "kicker", role, upper: true }))
        y += lines.length * lineHeight.kicker
      }
      const lines = wrap(node.title, room, phoneType.title, 700)
      parts.push(printed(lines, { x: left, y: y + 14, size: phoneType.title, weight: 700, kind: "title", role }))
      y += lines.length * lineHeight.title
    }
  } else {
    if (kicker.length) {
      const lines = wrap(kickerText, room, phoneType.kicker, 400, spacing)
      parts.push(printed(lines, { x: left, y: y + 11, size: phoneType.kicker, fill: secondary, kind: "kicker", role, upper: true }))
      y += lines.length * lineHeight.kicker
    }
    const lines = wrap(node.title, room, phoneType.title, 700)
    parts.push(printed(lines, { x: left, y: y + 13, size: phoneType.title, weight: 700, kind: "title", role }))
    y += lines.length * lineHeight.title
  }
  for (const [text, fill] of [...node.body.map(text => [text, ink]), ...node.detail ? [[node.detail, secondary]] : []]) {
    const lines = wrap(text, room, phoneType.body)
    parts.push(printed(lines, { x: left, y: y + 14, size: phoneType.body, fill, kind: "body", role }))
    y += lines.length * lineHeight.body + 2
  }
  if (node.footer) {
    const lines = wrap(node.footer, room, phoneType.body)
    parts.push(`<line x1="${left}" x2="${width - inset.right}" y1="${y + 5}" y2="${y + 5}" stroke="var(--st-component-diagramCard-rule, var(--st-semantic-border-subtle))"/>` +
      printed(lines, { x: left, y: y + 20, size: phoneType.body, kind: "footer", role }))
    y += lines.length * lineHeight.body + 8
  }
  return { content: parts.join(""), height: Math.ceil(y + below) }
}

const overlaps = (a, b, pad = 0) => a.x < b.x + b.width + pad && a.x + a.width > b.x - pad && a.y < b.y + b.height + pad && a.y + a.height > b.y - pad
const segmentsOf = points => points.slice(1).map((point, index) => ({ a: points[index], b: point }))
const segmentBox = ({ a, b }) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) })

function shaft(points, radius = 5) {
  let path = `M${points[0].x} ${points[0].y}`
  for (let index = 1; index < points.length - 1; index++) {
    const [before, at, after] = points.slice(index - 1, index + 2)
    const first = Math.hypot(at.x - before.x, at.y - before.y), second = Math.hypot(after.x - at.x, after.y - at.y)
    const r = Math.min(radius, first / 2, second / 2)
    path += `L${at.x + (before.x - at.x) * r / first} ${at.y + (before.y - at.y) * r / first}Q${at.x} ${at.y} ${at.x + (after.x - at.x) * r / second} ${at.y + (after.y - at.y) * r / second}`
  }
  return path + `L${points.at(-1).x} ${points.at(-1).y}`
}

// A link or a number without room gets another attempt with wider gaps between the rows.
const spreads = [1, 1.6, 2.4, 3.5]

/** Compose the drawing at phone width: two cards across, text at reading size, links on free tracks. */
export function phoneFrame(drawing, prefix, locale, options = {}) {
  let best
  for (const spread of spreads) {
    const { lost, ...frame } = compose(drawing, prefix, locale, options, spread)
    if (!best || lost < best.lost) best = { lost, frame }
    if (!lost) break
  }
  return best.frame
}

function compose(drawing, prefix, locale, { collapsed, selected, option = false }, spread) {
  const fr = locale === "fr"
  const width = option ? phoneWidth.option : phoneWidth.block
  const model = phoneModel(drawing, prefix, locale)
  const byId = new Map(model.nodes.map(node => [node.id, node]))
  const children = new Map()
  for (const node of model.nodes) children.set(node.parent, [...children.get(node.parent) ?? [], node])
  const containers = model.nodes.filter(node => node.zone && model.foldable.has(node.id) && children.has(node.id)).map(node => node.id)
  const foldable = new Set(containers)
  const folds = (collapsed ?? drawing.collapsed ?? []).filter(id => containers.includes(id))
  const folded = new Set(folds)
  const ancestors = id => { const chain = []; for (let at = byId.get(id)?.parent; at; at = byId.get(at)?.parent) chain.push(at); return chain }
  const visible = id => ancestors(id).findLast(parent => folded.has(parent)) ?? id

  // Links to hidden cards end on the folded zone. Links that then join the same two boxes share one arrow.
  const merged = new Map()
  for (const link of model.links) {
    const from = visible(link.from), to = visible(link.to)
    // A link inside a folded zone is hidden with its cards. A link from a card to itself stays.
    if (from === to && (link.from !== link.to || from !== link.from)) continue
    const key = [from, to, link.dash, link.plain, link.archimate?.type].join("\n")
    const group = merged.get(key)
    if (group) { if (link.label && !group.labels.includes(link.label)) group.labels.push(link.label) }
    else merged.set(key, { ...link, from, to, labels: link.label ? [link.label] : [] })
  }
  const links = [...merged.values()]
  const isOpen = node => node.zone && !folded.has(node.id) && children.has(node.id)

  // An open zone with one plain card can share its row, like a card.
  const spansRow = node => isOpen(node) && (children.get(node.id).length > 1 || isOpen(children.get(node.id)[0]))

  const boxes = [], walls = [], tracks = { x: [], y: [] }
  const gapFor = (above, below) => {
    const near = new Set([...above, ...below].map(node => node.id))
    const within = id => near.has(id) || ancestors(id).some(parent => near.has(parent))
    const busy = links.filter(link => within(link.from) !== within(link.to) || above.some(node => node.id === link.from || ancestors(link.from).includes(node.id)) !==
      above.some(node => node.id === link.to || ancestors(link.to).includes(node.id))).length
    return Math.round((31 + Math.min(6, Math.max(0, busy - 1)) * 6) * spread)
  }
  const addRowTracks = (top, bottom) => {
    if (bottom - top < 16) { tracks.y.push((top + bottom) / 2); return }
    const count = Math.max(1, Math.floor((bottom - top - 17) / 6) + 1)
    const first = (top + bottom) / 2 - (count - 1) * 3
    for (let index = 0; index < count; index++) tracks.y.push(first + index * 6)
  }
  function place(nodes, x, y, room, depth) {
    tracks.x.push(x - 8.5, x - 3.5, x + room + 3.5, x + room + 8.5)
    const rows = []
    let pending
    for (const node of nodes) {
      if (spansRow(node)) {
        // Keep the authored order: a card before an open zone stays above it.
        if (pending) rows.push([pending])
        pending = undefined
        rows.push([node])
      } else if (pending) { rows.push([pending, node]); pending = undefined }
      else pending = node
    }
    if (pending) rows.push([pending])
    rows.forEach((row, index) => {
      if (index) {
        const gap = gapFor(rows[index - 1], row)
        addRowTracks(y, y + gap)
        y += gap
      }
      const size = row.length === 2 ? (room - gutter) / 2 : room
      if (row.length === 2) tracks.x.push(x + size + 8.5, x + size + gutter / 2, x + size + gutter - 8.5)
      const placed = row.map((node, column) => {
        const left = x + column * (size + gutter)
        if (isOpen(node)) return placeZone(node, left, y, size, depth)
        const { content, height } = face(node, size, foldable.has(node.id))
        const box = { id: node.id, node, x: left, y, width: size, height, solid: true, depth, content, ancestors: ancestors(node.id) }
        boxes.push(box)
        return box
      })
      // Several links between two neighbours need height for one number each.
      const between = row.length === 2 ? links.filter(link => row.every(node => node.id === link.from || node.id === link.to) && link.from !== link.to).length : 0
      const height = Math.max(between > 1 && spread > 1 ? Math.round(48 * spread) : 0, ...placed.map(box => box.height))
      for (const box of placed) box.height = height
      y += height
    })
    return y
  }
  function placeZone(node, x, y, room, depth) {
    // Connectors run beside the header, so its text starts inside the margin.
    const header = face(node, room, foldable.has(node.id), margin + 3, 1)
    const box = { id: node.id, node, x, y, width: room, solid: false, depth, content: header.content, header: header.height, ancestors: ancestors(node.id) }
    boxes.push(box)
    walls.push({ x: x + margin, y: y + 4, width: room - 2 * margin, height: header.height - 8 })
    const inner = children.get(node.id)
    const first = new Set(inner.slice(0, 2).map(child => child.id))
    const entering = links.filter(link => first.has(link.from) !== first.has(link.to)).length
    const top = y + header.height + Math.round((entering > 1 ? 20 : 14) * spread)
    addRowTracks(y + header.height - 2, top)
    const bottom = place(inner, x + margin, top, room - 2 * margin, depth + 1)
    tracks.y.push(bottom + 8.5)
    box.height = bottom + 14 - y
    return box
  }
  tracks.y.push(3.5)
  const bottom = place(children.get(undefined) ?? [], margin, margin, width - 2 * margin, 0)
  tracks.y.push(bottom + 8.5)
  let height = bottom + margin + 2

  const routes = routeLinks(links, boxes, walls, tracks)
  const problems = [...model.problems]
  let lost = 0
  const solids = [...boxes.filter(box => box.solid), ...boxes.filter(box => !box.solid).map(box => ({ ...box, height: box.header }))]
  const placed = []
  const drawn = links.filter(link => routes.get(link.id))
  const undrawn = links.filter(link => !routes.get(link.id))
  const lines = new Map(drawn.map(link => [link.id, segmentsOf(routes.get(link.id)).map(segmentBox)]))
  const heads = new Map(drawn.filter(link => !link.plain).map(link => {
    const { x, y } = routes.get(link.id).at(-1)
    return [link.id, { x: x - 9, y: y - 9, width: 18, height: 18 }]
  }))
  function seat(link, w, h, strict, tight = false) {
    const points = routes.get(link.id)
    const spots = segmentsOf(points).flatMap(({ a, b }) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      // The line must stay visible on both sides of its label.
      const along = a.y === b.y ? w : h
      if (strict && length < along + 10) return []
      const steps = Math.ceil(length / 3)
      const places = strict ? [0.5, 0.35, 0.65, 0.2, 0.8] : Array.from({ length: steps + 1 }, (_, index) => index / steps)
        .sort((one, two) => Math.abs(one - 0.5) - Math.abs(two - 0.5))
      return places.map((at, rank) => ({ at, x: strict ? a.x + (b.x - a.x) * at - w / 2 : Math.min(width - 1 - w, Math.max(1, a.x + (b.x - a.x) * at - w / 2)), y: a.y + (b.y - a.y) * at - h / 2, width: w, height: h, score: rank * (strict ? 10 : 3) - length }))
    }).sort((a, b) => a.score - b.score)
    const inside = box => box.x >= 1 && box.x + w <= width - 1 && box.y >= 1 &&
      !solids.some(other => overlaps(box, other, tight ? 0 : 1)) && !placed.some(other => overlaps(box, other, tight ? 0 : 2)) &&
      (tight || ![...heads].some(([, head]) => overlaps(box, head, -3))) &&
      (!strict || ![...lines].some(([id, segments]) => id !== link.id && segments.some(segment => overlaps(box, segment, 1))))
    return spots.find(inside)
  }
  const labels = []
  const numbered = []
  for (const link of [...drawn].sort((a, b) => routes.get(a.id)[0].y - routes.get(b.id)[0].y || routes.get(a.id)[0].x - routes.get(b.id)[0].x)) {
    if (!link.labels.length) continue
    const text = link.labels.join(", ")
    const forms = link.labels.length > 1 ? [] : [[text], wrap(text, textWidth(text, phoneType.label, 500) * 0.66, phoneType.label, 500)]
    let box, form
    for (form of forms) {
      if (form.length > 2 || form.some(line => line.endsWith("-") && !text.includes(line))) continue
      box = seat(link, Math.max(...form.map(line => textWidth(line, phoneType.label, 500))) + 8, form.length * 14 + 3, true)
      if (box) break
    }
    if (box) labels.push({ link, box, lines: form })
    else numbered.push({ link, text })
    if (box) placed.push(box)
  }
  let number = 0
  numbered.forEach(item => {
    const size = number > 8 ? 21 : 17
    const box = seat(item.link, size, 17, true) ?? seat(item.link, size, 17, false) ?? seat(item.link, size - 2, 16, false, true)
    if (!box) {
      // The legend still lists the link, plainly: no number was drawn for it.
      lost++
      problems.push(`label-unseated: ${item.link.id} has no free spot for its number`)
      return
    }
    number++
    item.number = number
    placed.push(box)
    labels.push({ link: item.link, box, lines: [String(number)], number: true })
  })

  for (const link of undrawn) {
    lost++
    problems.push(`link-unrouted: ${link.id} has no free path`)
    numbered.push({ link, text: link.labels.join(", "), undrawn: true })
  }

  const paintNode = box => {
    const { node } = box
    const surface = box.depth % 2 ? "surface2" : "surface1"
    const zoneFill = `var(--st-component-diagramZone-${surface}, var(--st-semantic-surface-${box.depth % 2 ? "subtle" : "raised"}))`
    const fill = node.zone ? node.paint?.zoneSurface ?? zoneFill :
      node.tint && node.paint?.zoneSurface || "var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised))"
    const stroke = (box.solid ? node.paint?.border : node.paint?.zoneBorder) ?? `var(--st-component-diagram${box.solid ? "Card" : "Zone"}-border, var(--st-semantic-border-strong))`
    const accent = node.paint?.accent ?? stroke
    const label = (folded.has(node.id) ? fr ? "Déplier " : "Expand " : fr ? "Replier " : "Collapse ") + node.title
    const toggle = foldable.has(node.id) ? toggleGlyph({ collapsed: box.solid, label }, { x: box.width - toggleSize - (box.solid ? 3 : margin + 1), y: 5, size: toggleSize })
      .replace('aria-hidden="true">', `role="button" tabindex="0" aria-expanded="${!box.solid}" aria-label="${escape(label)}">`)
      .replace('fill="transparent"/>', 'fill="var(--st-semantic-surface-raised)" stroke="var(--st-semantic-border-strong)"/>') : ""
    const identity = node.view
      ? ` data-card="${escape(node.id)}"${node.zone ? ` data-container="${box.solid ? "folded" : "open"}"` : ""} role="group" tabindex="0" aria-label="${escape(node.title)}" aria-current="${selected === node.id}"`
      : ` data-scene-occurrence="${escape(node.id)}" data-scene-kind="${node.sceneKind}" role="group" aria-label="${escape(node.title)}"`
    return `<g class="${box.solid ? "st-diagramCard" : "st-diagramZone"}" data-entity="${escape(node.entity)}"${identity} transform="translate(${box.x} ${box.y})">` +
      `<rect x="0.5" y="0.5" width="${box.width - 1}" height="${box.height - 1}" fill="${escape(fill)}" stroke="${escape(stroke)}"${node.proposed ? ' stroke-dasharray="4 5"' : ""}/>` +
      (box.solid ? `<rect width="${bar}" height="${box.height}" fill="${escape(accent)}"/>` : "") + box.content + toggle + "</g>"
  }
  const paintLink = link => {
    const points = routes.get(link.id)
    const end = points.at(-1), before = points.at(-2)
    const length = Math.hypot(end.x - before.x, end.y - before.y)
    const ux = (end.x - before.x) / length, uy = (end.y - before.y) / length
    const base = { x: end.x - ux * headLength, y: end.y - uy * headLength }
    const dash = link.dash === "dashed" || link.dash === "dotted" ? ` style="${connectorDashPaint(link.dash)}"` : ""
    const name = model.view ? "data-link" : "data-scene-edge"
    if (link.archimate) return `<g ${name}="${escape(link.id)}">${renderArchimateEdgeSvg({ occurrence: link.id, points, spec: link.archimate, radius: 5, ink: LINK_STROKE })}</g>`
    return `<g ${name}="${escape(link.id)}"><path d="${shaft(link.plain ? points : [...points.slice(0, -1), base])}" fill="none" stroke="${LINK_STROKE}" stroke-width="1.6"${dash}/>` +
      (link.plain ? "" : `<path d="M${end.x} ${end.y}L${base.x - uy * 4} ${base.y + ux * 4}L${base.x + uy * 4} ${base.y - ux * 4}Z" fill="${LINK_STROKE}"/>`) + "</g>"
  }
  const labelInk = "var(--st-component-diagramScene-labelText, var(--st-semantic-text-primary))"
  const labelPaint = "var(--st-component-diagramScene-labelSurface, var(--st-semantic-surface-raised))"
  const pill = (box, lines) => `<rect width="${box.width}" height="${box.height}" rx="${Math.min(8.5, box.height / 2)}" fill="${labelPaint}" stroke="${LINK_STROKE}"/>` +
    lines.map((line, index) => `<text class="st-diagramScene-label" x="${box.width / 2}" y="${12.6 + index * 14}" text-anchor="middle" font-size="${phoneType.label}" font-weight="500" fill="${labelInk}">${escape(line)}</text>`).join("")
  const paintedLabels = labels.map(({ link, box, lines, number }) =>
    `<g ${model.view ? "data-label" : "data-scene-label"}="${escape(link.id)}"${number ? " data-label-number" : ""} transform="translate(${box.x} ${box.y})"><title>${escape(link.labels.join(", "))}</title>${pill(box, lines)}</g>`).join("")

  let legend = ""
  const row = (mark, text, id) => {
    const lines = wrap(text, width - 2 * margin - 27, phoneType.legend)
    legend += `<g${id ? ` data-legend-for="${escape(id)}"` : ""} transform="translate(${margin} ${height})">${mark}${lines.map((line, index) =>
      `<text class="st-diagramScene-legendText" x="27" y="${13 + index * lineHeight.legend}" font-size="${phoneType.legend}" fill="${labelInk}">${escape(line)}</text>`).join("")}</g>`
    height += lines.length * lineHeight.legend + 5
  }
  if (numbered.length || model.legend.length) height += 4
  numbered.forEach(({ link, text, number }) => {
    const from = byId.get(link.from).title, to = byId.get(link.to).title
    if (number) row(pill({ width: 21, height: 17 }, [String(number)]),
      `${text && text + (fr ? " : " : ": ")}${from} → ${to}`, link.id)
    else row("", `${from} → ${to}${text ? (fr ? " : " : ": ") + text : ""}${fr ? " (non tracé)" : " (not drawn)"}`, link.id)
  })
  for (const { text, swatch } of model.legend) row(`<rect width="21" height="16" fill="${escape(swatch?.fill ?? "none")}" stroke="${escape(swatch?.stroke ?? LINK_STROKE)}"/>`, text)
  height = Math.ceil(height + 2)

  const open = boxes.filter(box => !box.solid)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" data-phone-composed role="group" font-family="var(--st-font-sans, system-ui, sans-serif)" text-rendering="geometricPrecision"><style>${toggleStyle}</style>` +
    open.map(paintNode).join("") + `<g data-scene-connectors="">${drawn.map(paintLink).join("")}</g>` +
    boxes.filter(box => box.solid).map(paintNode).join("") + paintedLabels + (legend && `<g data-phone-legend="">${legend}</g>`) + "</svg>"
  problems.push(...phoneDiagnostics(svg, boxes, width, width))
  return { svg, containers, collapsed: folds, problems, composed: true, lost }
}
