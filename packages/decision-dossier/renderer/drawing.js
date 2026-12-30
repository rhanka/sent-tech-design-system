import { DiagramViewHost } from "@sentropic/diagram-canvas/views/host"
import { serializeView } from "@sentropic/diagram-canvas/views"
import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene"
import { renderSceneSvg } from "../../diagram-canvas/src/presentation/renderSceneSvg.ts"
import { getProfilePainter } from '@sentropic/diagram-canvas/profile-painters'
import { connectorPath, parseConnectorPath, sceneLabelOptions, DEFAULT_EDGE_CORNER_RADIUS } from "@sentropic/diagram-canvas/diagramSceneModel"
import { ARCHIMATE_GAP } from "../../diagram-canvas/src/layout/archimateGeometry.ts"
import { NARROW_FIT_ASPECT } from "../../diagram-canvas/src/camera.ts"
import { PHONE_MAX_WIDTH } from "../../diagram-canvas/src/layout/types.ts"
import { drawingDiagnostics } from "./drawing-geometry.js"

export function drawingVariant(visual, variant) {
  const { phoneScene, ...wide } = visual.kind === "diagram" ? visual : visual.data
  if (variant === "wide") return wide
  return { ...wide, scene: phoneScene ?? wide.scene, portrait: true, autoPortrait: !phoneScene }
}

function portraitFrame(svg) {
  return svg.replace(/^<svg[^>]+>/, tag => {
    const viewBox = /viewBox="([^"]+)"/.exec(tag)
    const [x, y, width, height] = viewBox[1].split(/\s+/).map(Number)
    // Match the portrait camera: 9:16 at fit, with taller scenes continuing
    // down the page at the same width scale.
    const h = Math.max(height, width / NARROW_FIT_ASPECT)
    const scale = Number(/\bwidth="([^"]+)"/.exec(tag)[1]) / width
    return tag.replace(viewBox[0], `viewBox="${x} ${y} ${width} ${h}"`)
      .replace(/\bheight="[^"]+"/, `height="${h * scale}"`)
      .replace(' data-pans="true"', '')
  })
}

function boundsOf(svg, shiftX = 0) {
  const [x, y, width, height] = /^<svg[^>]+viewBox="([^"]+)"/.exec(svg)[1].split(/\s+/).map(Number)
  return { x: x - shiftX, y, width, height }
}

export function drawingFrame(drawing, prefix, locale, { collapsed, selected } = {}) {
  if (drawing.kind !== "diagram") {
    const { controls, plan, error } = new DiagramViewHost(() => {}).render({
      scene: drawing.scene, layout: drawing.layout, notation: drawing.notation,
      title: drawing.title, prefix, locale, collapsed, selected, portrait: drawing.portrait,
    })
    if (!plan) throw new Error(error)
    const svg = serializeView({ root: { ...plan.root, attrs: { ...plan.root.attrs, role: "group" } } })
    const legend = plan.legend && { ...plan.legend, svg: serializeView({ root: plan.legend.root }) }
    const markup = drawing.portrait ? portraitFrame(svg) : svg
    const { boxes, links } = plan.facts
    const problems = drawingDiagnostics(boundsOf(markup), boxes.map(box => ({
      id: box.id, box: box.rect, parent: box.parents[0], frame: box.container, card: !box.container && !box.hung,
    })), links, links.flatMap(link => link.label ? [{ id: link.id, box: link.label.box }] : []), { portrait: drawing.portrait && collapsed === undefined })
    return { svg: markup, legend, controls, problems, containers: plan.containers, collapsed: collapsed ?? [] }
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
  const folds = collapsed ?? initial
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
  const group = svg.replace(' role="img"', ' role="group"')
    .replace(/(data-toggle="true" data-collapsed="(true|false)"[^>]+) aria-hidden="true">/g,
      (_, attributes, collapsed) => attributes + ' role="button" tabindex="0" aria-expanded="' + (collapsed === "false") + '">')
    .replace(/<g data-scene-occurrence="([^"]+)"/g,
    (tag, id) => kinds.has(id) ? tag + ` data-scene-kind="${kinds.get(id)}"` : tag).replace(/\b(id="|url\(#)(scene-arrow[\w-]*|scene-connector-mask)(?=["\)])/g,
    (_, attribute, id) => attribute + prefix + "-" + id)
  const markup = drawing.portrait ? portraitFrame(group) : group
  const westShift = (autoPortrait ? 390 : input.targetWidth) <= PHONE_MAX_WIDTH ? Math.max(0, -(scene.bounds?.x ?? 0)) : 0
  const radius = input.metrics?.edgeCornerRadius ?? DEFAULT_EDGE_CORNER_RADIUS
  const problems = drawingDiagnostics(boundsOf(markup, westShift), scene.nodes.map(node => {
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
  { inline, portrait: drawing.portrait && collapsed === undefined })
  const fr = locale === "fr"
  const folded = containers.length > 0 && containers.every(id => folds.includes(id))
  const control = (action, en, french, text) => ({ action, label: fr ? french : en, text: text ?? (fr ? french : en) })
  return {
    svg: markup, containers, collapsed: folds, problems,
    controls: [
      control("out", "Zoom out", "Dézoomer", "−"),
      control("in", "Zoom in", "Zoomer", "+"),
      control("fit", "Fit", "Ajuster"),
      control("actual", "100%", "100 %"),
      ...(containers.length ? [folded
        ? control("fold", "Expand all", "Tout déplier")
        : control("fold", "Collapse all", "Tout replier")] : []),
    ],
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
