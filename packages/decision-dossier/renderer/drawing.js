import { contentDiagramDigest, digestProfile } from "@sentropic/diagram-core"
import { DiagramViewHost } from "@sentropic/diagram-canvas/views/host"
import { serializeView } from "@sentropic/diagram-canvas/views"
import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene"
import { renderSceneSvg } from "../../diagram-canvas/src/presentation/renderSceneSvg.ts"
import { getProfilePainter } from '@sentropic/diagram-canvas/profile-painters'
import { connectorPath, parseConnectorPath, sceneLabelOptions, shippedSceneRegistry, DEFAULT_EDGE_CORNER_RADIUS } from "@sentropic/diagram-canvas/diagramSceneModel"
import { ARCHIMATE_CARD } from "../../diagram-canvas/src/layout/archimateGeometry.ts"
import { FIXED_CARD_HEIGHT } from "../../diagram-canvas/src/layout/measure.ts"
import { PHONE_MAX_WIDTH } from "../../diagram-canvas/src/layout/types.ts"
import { portraitArchitecture } from "../../diagram-canvas/src/views/layouts/dossierPortrait.ts"
import { drawingDiagnostics, drawingShape, frameKinds } from "./drawing-geometry.js"
import { frameCost, onRuler, spacingMetrics, spacings, wideHints } from "./drawing-spacing.js"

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

export function drawingFrame(drawing, prefix, locale, { collapsed, selected, spacing } = {}) {
  if (drawing.kind !== "diagram") {
    const { controls, plan, error, collapsed: folds } = new DiagramViewHost(() => {}).render({
      scene: drawing.scene, layout: drawing.layout, notation: drawing.notation,
      title: drawing.title, prefix, locale, collapsed: collapsed ?? drawing.collapsed, selected,
      portraitLayout: drawing.portrait ? portraitArchitecture : undefined,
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
    })), links, links.flatMap(link => link.label ? [{ id: link.id, box: link.label.box }] : []), { portrait: drawing.portrait && collapsed === undefined })
    return { svg, legend, controls, problems, containers: plan.containers, collapsed: folds }
  }

  // A fold keeps the spacing chosen for the drawing, unless it breaks a link label.
  if (spacing) {
    const frame = nativeFrame(drawing, prefix, locale, collapsed, spacing)
    if (!frame.problems.length) return frame
  }
  const archimate = drawing.scene.profileRefs.includes("archimate@2")
  if (!archimate && !drawing.scene.profileRefs.includes("generic@2")) return nativeFrame(drawing, prefix, locale, collapsed)
  const ruler = !drawing.portrait && onRuler(dossierSceneInput(drawing).hints)
  let best
  let refusal
  for (const candidate of spacings({ archimate, ruler, cardHeight: archimate ? ARCHIMATE_CARD.height : FIXED_CARD_HEIGHT })) {
    try {
      const frame = nativeFrame(drawing, prefix, locale, collapsed, candidate)
      const cost = frameCost(frame, !drawing.portrait)
      if (!best || cost < best.cost) best = { frame, cost }
      if (cost === 0) break
    } catch (error) {
      // A spacing can itself be refused by the layout engine.
      refusal ??= error
    }
  }
  if (!best) throw refusal
  return best.frame
}

// The page owns these profiles. Once nothing can change them, the engine digests them only once.
const freeze = value => {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return
  Object.freeze(value)
  Object.values(value).forEach(freeze)
}
const profiles = shippedSceneRegistry.list().map(id => shippedSceneRegistry.get(id))
profiles.forEach(freeze)

/**
 * While the page rests, digest the profiles one at a time and lay out one drawing
 * as it stands. The first fold then finds its checks done and its code compiled.
 */
export function prepareFolds(layOut) {
  const rest = window.requestIdleCallback ?? (run => setTimeout(run, 50))
  const waiting = [...profiles]
  const next = () => {
    const profile = waiting.pop()
    if (!profile) return layOut()
    contentDiagramDigest(profile)
    digestProfile(profile)
    rest(next)
  }
  rest(next)
}

// The dashes of page.css need right-angle bends.
const THIN_LINKS = { edgeCornerRadius: 0 }

/** Generic drawings use thin dashed links. ArchiMate and the flow profiles give a meaning to their lines. */
export const thinLinks = drawing => drawing.kind === "diagram" && drawing.scene.profileRefs.includes("generic@2")

/** A grouping with nothing inside is drawn closed: one card like the others, with its text, and nothing to unfold. */
function emptyGroupings({ entities, relations }) {
  const parents = new Set(Object.values(relations).flatMap(({ endpoints }) => endpoints.filter(end => end.role === "parent").map(end => end.target)))
  return Object.values(entities).filter(({ id, type }) => type === "grouping" && !parents.has(id)).map(({ id }) => id.replace("entity:", "occurrence:e."))
}

function nativeFrame(drawing, prefix, locale, collapsed, spacing) {
  const { containers: zones, collapsed: initial, ...authored } = dossierSceneInput(drawing)
  const hints = drawing.portrait ? authored.hints : wideHints(authored.hints)
  const input = { ...authored, ...(hints && { hints }) }
  const folds = collapsed ?? initial
  const autoPortrait = drawing.portrait && (drawing.autoPortrait || input.hints?.composition === undefined)
  const archimate = input.document.profileRefs.includes("archimate@2")
  const inline = drawing.portrait && archimate
  const relations = input.presentation.relations
  const presentation = inline && relations ? {
    ...input.presentation,
    relations: Object.fromEntries(Object.entries(relations).map(([id, style]) => [id, { ...style, labelPlacement: "on-link" }])),
  } : input.presentation
  const empty = archimate ? emptyGroupings(input.document) : []
  const containers = zones.filter(id => !empty.includes(id))
  const closed = empty.length ? { ...presentation, entities: { ...presentation.entities,
    ...Object.fromEntries(empty.map(id => [id, { ...presentation.entities[id], form: "container" }])) } } : presentation
  const components = new Map()
  const { svg, scene, result } = renderSceneSvg({
    ...input, ...sceneLabelOptions(input.document.profileRefs, undefined, locale),
    presentation: closed, collapsed: [...folds, ...empty], straightLinks: true, levelCards: archimate, framedLabels: true, packOrientation: "rows",
    metrics: { ...input.metrics, ...(spacing && spacingMetrics(spacing, archimate)), ...(thinLinks(drawing) && THIN_LINKS) },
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
  const radius = thinLinks(drawing) ? THIN_LINKS.edgeCornerRadius : input.metrics?.edgeCornerRadius ?? DEFAULT_EDGE_CORNER_RADIUS
  const nodes = frameKinds(scene.nodes.map(node => {
    const id = node.occurrence
    const occurrence = result.view.entityOccurrences[id]
    const parent = result.view.groups[occurrence?.group]?.occurrence
    const component = components.get(id)
    const box = component ? { ...node.rect, width: Math.max(component.width, node.rect.width),
      height: Math.max(component.height, node.rect.height) } : node.rect
    return { id, parent, box, frame: node.kind === "zone" && !node.collapsed, card: node.kind === "card" }
  }))
  const routes = scene.edges.map(edge => ({
    id: edge.occurrence,
    points: edge.r7 && !edge.archimate ? parseConnectorPath(connectorPath(edge.points, radius, edge.head?.pullbackWorld)) : edge.points,
  }))
  const labels = scene.labels.map(label => ({ id: label.occurrence, box: label.box, leader: label.erdPill ? undefined : label.leader }))
  const problems = drawingDiagnostics(boundsOf(group, westShift), nodes, routes, labels,
    { inline, portrait: drawing.portrait && collapsed === undefined })
  const fr = locale === "fr"
  const folded = foldsToExpand(drawing, containers, folds)
  const control = (action, en, french, text) => ({ action, label: fr ? french : en, text: text ?? (fr ? french : en) })
  return {
    svg: group, containers, collapsed: folds, problems, spacing,
    shape: drawingShape(nodes, routes, labels),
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
