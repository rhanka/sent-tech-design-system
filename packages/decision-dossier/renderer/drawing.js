import { DiagramViewHost } from "@sentropic/diagram-canvas/views/host"
import { serializeView } from "@sentropic/diagram-canvas/views"
import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene"
import { renderSceneSvg } from "../../diagram-canvas/src/presentation/renderSceneSvg.ts"
import { getProfilePainter } from '@sentropic/diagram-canvas/profile-painters'
import { connectorPath, parseConnectorPath, sceneLabelOptions, DEFAULT_EDGE_CORNER_RADIUS } from "@sentropic/diagram-canvas/diagramSceneModel"
import { ARCHIMATE_GAP } from "../../diagram-canvas/src/layout/archimateGeometry.ts"
import { PHONE_MAX_WIDTH } from "../../diagram-canvas/src/layout/types.ts"
import { drawingDiagnostics } from "./drawing-geometry.js"
import { phoneFrame } from "./phone-drawing.js"
import { composesForPhone, isContainment } from "./phone-model.js"

export function drawingVariant(visual, variant) {
  const { phoneScene, ...wide } = visual.kind === "diagram" ? visual : visual.data
  if (variant === "wide") return wide
  return { ...wide, scene: phoneScene ?? wide.scene, portrait: true, autoPortrait: !phoneScene }
}

export function foldsToExpand(drawing, containers, collapsed) {
  return drawing.kind === "diagram"
    ? containers.every(id => collapsed.includes(id))
    : collapsed.some(id => containers.includes(id))
}

function boundsOf(svg, shiftX = 0) {
  const [x, y, width, height] = /^<svg[^>]+viewBox="([^"]+)"/.exec(svg)[1].split(/\s+/).map(Number)
  return { x: x - shiftX, y, width, height }
}

/** The container around each foldable zone, so an opened zone can show its own zones folded. */
export function foldParents(drawing) {
  if (drawing.kind !== "diagram") return new Map(drawing.scene.cards.map(card => [card.id, card.parent]))
  const occurrence = id => "occurrence:e." + id.slice(id.indexOf(":") + 1)
  return new Map(Object.values(drawing.scene.relations).filter(isContainment).map(({ endpoints }) => {
    const end = role => occurrence(endpoints.find(item => item.role === role).target)
    return [end("child"), end("parent")]
  }))
}

/** Open one zone with its inner zones still folded, or fold it again. */
export function toggleFold(drawing, containers, collapsed, id) {
  const next = new Set(collapsed)
  if (!next.delete(id)) return [...next, id]
  const parents = foldParents(drawing)
  const inside = at => { for (let parent = parents.get(at); parent; parent = parents.get(parent)) if (parent === id) return true }
  for (const container of containers) if (inside(container)) next.add(container)
  return [...next]
}

/** Fold arrangements the phone check composes at most, for one drawing. */
export const foldStateLimit = 600

/**
 * Walk the fold arrangements a reader can reach, tap by tap, from the starting, folded and open drawings.
 * Zones inside a folded zone are hidden, so only the visible open zones tell two arrangements apart.
 */
export function foldStates(drawing, containers, start, limit = foldStateLimit) {
  const parents = foldParents(drawing)
  const open = collapsed => containers.filter(id => {
    for (let at = id; at; at = parents.get(at)) if (collapsed.includes(at)) return false
    return true
  })
  const seen = new Set()
  const states = []
  const add = collapsed => {
    const zones = open(collapsed)
    const key = zones.join("\n")
    if (seen.has(key)) return
    seen.add(key)
    states.push({ collapsed, open: zones })
  }
  for (const collapsed of [start, containers, []]) add(collapsed)
  for (let index = 0; index < states.length && states.length <= limit; index++) {
    const { collapsed } = states[index]
    for (const id of containers) {
      const parent = parents.get(id)
      if (!parent || states[index].open.includes(parent)) add(toggleFold(drawing, containers, collapsed, id))
    }
  }
  return { states: states.slice(0, limit), complete: states.length <= limit }
}

const control = (fr, action, en, french, text) => ({ action, label: fr ? french : en, text: text ?? (fr ? french : en) })
function frameControls(drawing, containers, folds, fr) {
  return [
    control(fr, "out", "Zoom out", "Dézoomer", "−"),
    control(fr, "in", "Zoom in", "Zoomer", "+"),
    control(fr, "fit", "Fit", "Ajuster"),
    control(fr, "actual", "100%", "100 %"),
    ...(containers.length ? [foldsToExpand(drawing, containers, folds)
      ? control(fr, "fold", "Expand all", "Tout déplier")
      : control(fr, "fold", "Collapse all", "Tout replier")] : []),
  ]
}

export function drawingFrame(drawing, prefix, locale, { collapsed, selected, option } = {}) {
  if (drawing.portrait && composesForPhone(drawing)) {
    const frame = phoneFrame(drawing, prefix, locale, { collapsed, selected, option })
    return { ...frame, controls: frameControls(drawing, frame.containers, frame.collapsed, locale === "fr") }
  }
  if (drawing.kind !== "diagram") {
    const { controls, plan, error, collapsed: folds } = new DiagramViewHost(() => {}).render({
      scene: drawing.scene, layout: drawing.layout, notation: drawing.notation,
      title: drawing.title, prefix, locale, collapsed: collapsed ?? drawing.collapsed?.filter(id => drawing.scene.cards.some(card => card.parent === id)), selected,
    })
    if (!plan) throw new Error(error)
    // The surrounding stage supplies the accessible name for this SVG.
    const { "aria-label": _title, ...attrs } = plan.root.attrs
    const svg = serializeView({ root: { ...plan.root, attrs: { ...attrs, role: "group" },
      children: plan.root.children.filter(child => child.tag !== "title") } })
    const legend = plan.legend && { ...plan.legend, svg: serializeView({ root: plan.legend.root }) }
    const { boxes, links } = plan.facts
    const problems = drawingDiagnostics(boundsOf(svg), boxes.map(box => ({
      id: box.id, box: box.rect, parent: box.parents[0], frame: box.container, card: !box.container && !box.hung,
    })), links, links.flatMap(link => link.label ? [{ id: link.id, box: link.label.box }] : []))
    return { svg, legend, controls, problems, containers: plan.containers, collapsed: folds }
  }

  const first = nativeFrame(drawing, prefix, locale, collapsed)
  if (!drawing.scene.profileRefs.includes("archimate@2") || !first.problems.length) return first
  // Give the same layout and router room to seat captions on their shafts.
  // Card geometry and authored order stay fixed across the spacing attempts.
  for (const factor of [1.5, 2, 3, 4]) {
    try {
      const frame = nativeFrame(drawing, prefix, locale, collapsed, ARCHIMATE_GAP * factor)
      if (!frame.problems.length) return frame
    } catch {
      // A spacing variant can itself be refused by the layout engine.
    }
  }
  return first
}

function nativeFrame(drawing, prefix, locale, collapsed, gap) {
  const { containers, collapsed: initial, ...input } = dossierSceneInput(drawing)
  const folds = collapsed ?? initial.filter(id => containers.includes(id))
  const autoPortrait = drawing.portrait && (drawing.autoPortrait || input.hints?.composition === undefined)
  const archimate = input.document.profileRefs.includes("archimate@2")
  const inline = drawing.portrait && archimate
  const relations = input.presentation.relations
  const presentation = inline && relations ? {
    ...input.presentation,
    relations: Object.fromEntries(Object.entries(relations).map(([id, style]) => [id, { ...style, labelPlacement: "on-link" }])),
  } : input.presentation
  const components = new Map()
  const { svg, scene, result } = renderSceneSvg({
    ...input, ...sceneLabelOptions(input.document.profileRefs, undefined, locale),
    presentation, collapsed: folds, onRouteLabels: true,
    ...(gap && { metrics: { ...input.metrics, rowGapInline: gap, rowGapBlock: gap, zoneGutter: gap, gapMax: gap * 2 } }),
    ...(autoPortrait && { targetWidth: 390, compactPortrait: true, phoneKeepsWideCards: true }),
  }, { title: drawing.title, onComponentLayout: (node, layout) => components.set(node.occurrence, layout.box) })
  // The standalone printer has document-local IDs. Inline figures share a document.
  const kinds = new Map(scene.nodes.map(node => [node.occurrence, node.kind]))
  const group = svg.replace(/ role="img" aria-label="[^"]*"/, ' role="group"')
    .replace(/^(<svg[^>]*>)<title>[^<]*<\/title>/, "$1")
    .replace(/(data-toggle="true" data-collapsed="(true|false)"[^>]+) aria-hidden="true">/g,
      (_, attributes, collapsed) => attributes + ' role="button" tabindex="0" aria-expanded="' + (collapsed === "false") + '">')
    .replace(/<g data-scene-occurrence="([^"]+)"/g,
    (tag, id) => kinds.has(id) ? tag + ` data-scene-kind="${kinds.get(id)}"` : tag).replace(/\b(id="|url\(#)(scene-arrow[\w-]*|scene-connector-mask)(?=["\)])/g,
    (_, attribute, id) => attribute + prefix + "-" + id)
  const westShift = (autoPortrait ? 390 : input.targetWidth) <= PHONE_MAX_WIDTH ? Math.max(0, -(scene.bounds?.x ?? 0)) : 0
  const radius = input.metrics?.edgeCornerRadius ?? DEFAULT_EDGE_CORNER_RADIUS
  const problems = drawingDiagnostics(boundsOf(group, westShift), scene.nodes.map(node => {
    const id = node.occurrence
    const occurrence = result.view.entityOccurrences[id]
    const parent = result.view.groups[occurrence?.group]?.occurrence
    const component = components.get(id)
    const box = component ? { ...node.rect, width: Math.max(component.width, node.rect.width),
      height: Math.max(component.height, node.rect.height) } : node.rect
    return { id, parent, box, frame: node.kind === "zone" && !node.collapsed, card: node.kind === "card" }
  }), scene.edges.map(edge => ({
    id: edge.occurrence,
    points: edge.r7 && !edge.archimate ? parseConnectorPath(connectorPath(edge.points, radius, edge.head?.pullbackWorld)) : edge.points,
  })), scene.labels.map(label => ({ id: label.occurrence, box: label.box, leader: label.erdPill ? undefined : label.leader })),
  { inline })
  return {
    svg: group, containers, collapsed: folds, problems,
    controls: frameControls(drawing, containers, folds, locale === "fr"),
  }
}

export function profileTable(scene) {
  if (scene.profileRefs.includes("erd@1")) return getProfilePainter("erd").renderErdTable(scene)
  if (scene.profileRefs.includes("process@1")) return getProfilePainter("process").renderProcessTable(scene)
  if (scene.profileRefs.includes("dataflow@1")) return getProfilePainter("process").renderDataFlowTable(scene)
  if (scene.profileRefs.includes("state@1")) return getProfilePainter("state").renderStateTable(scene)
  if (scene.profileRefs.includes("sequence@1")) {
    const painter = getProfilePainter("sequence")
    return painter.renderSequenceTable(scene, painter.sequenceGeometry(scene))
  }
  return ""
}
