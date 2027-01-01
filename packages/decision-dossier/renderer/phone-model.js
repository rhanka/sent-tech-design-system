import { DiagramViewHost } from "@sentropic/diagram-canvas/views/host"
import { serializeView } from "@sentropic/diagram-canvas/views"
import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene"
import { renderSceneSvg } from "../../diagram-canvas/src/presentation/renderSceneSvg.ts"

// These notations draw time, tables or process shapes that two columns of cards cannot express.
const notationProfiles = /^(dataflow|erd|process|sequence|state)@/
const models = new WeakMap()

export const isContainment = relation => relation.type === "contains" || relation.type === "groupingContainment"

export const composesForPhone = drawing => drawing.kind !== "diagram" ||
  !drawing.scene.profileRefs.some(profile => notationProfiles.test(profile))

/** Order boxes row by row, then from left to right, as the wide drawing reads. */
function readingOrder(nodes) {
  const sorted = [...nodes].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)
  const rows = []
  for (const node of sorted) {
    const row = rows.at(-1)
    if (row && node.rect.y < row.limit) {
      row.items.push(node)
      row.limit = Math.min(row.limit, node.rect.y + node.rect.height / 2)
    } else rows.push({ items: [node], limit: node.rect.y + node.rect.height / 2 })
  }
  return rows.flatMap(row => row.items.sort((a, b) => a.rect.x - b.rect.x)).map(node => node.id)
}

function sceneModel(drawing, locale) {
  const { containers, collapsed, ...input } = dossierSceneInput(drawing)
  const { scene, result } = renderSceneSvg({ ...input, collapsed: [], locale }, { title: drawing.title })
  const { view } = result
  const parentOf = id => view.groups[view.entityOccurrences[id]?.group]?.occurrence
  const nodes = scene.nodes.filter(node => node.presentation?.form !== "legend" && node.kind !== "legend-key")
  const shown = new Set(nodes.map(node => node.occurrence))
  const styles = new Map(scene.edges.map(edge => [edge.occurrence, edge]))
  const relations = input.presentation.relations ?? {}
  return {
    foldable: new Set(containers),
    legend: scene.nodes.filter(node => node.kind === "legend-key").map(node => ({ text: node.text, swatch: node.swatch })),
    nodes: nodes.map(node => {
      const text = node.presentation?.text ?? {}
      return {
        id: node.occurrence, entity: node.entity, parent: shown.has(parentOf(node.occurrence)) ? parentOf(node.occurrence) : undefined,
        rect: node.rect, zone: node.kind === "zone", sceneKind: node.kind, title: text.title ?? node.text,
        kicker: text.kicker, body: [text.subtitle, text.body].filter(Boolean), detail: text.detail, footer: text.footer,
        icon: node.presentation?.icon ?? (node.kind === "zone" ? "cluster" : "base"),
        paint: node.tonePaint, tint: node.presentation?.surfaceTint === true, proposed: node.presentation?.proposed === true,
      }
    }),
    links: Object.values(view.relationOccurrences).flatMap(occurrence => {
      const relation = input.document.relations[occurrence.relation]
      if (!relation || isContainment(relation)) return []
      const owner = end => view.portOccurrences?.[end.occurrence]?.ownerOccurrence ?? end.occurrence
      const end = (role, index) => owner(occurrence.endpoints.find(item => item.role === role) ?? occurrence.endpoints[index])
      const from = end("source", 0), to = end("target", 1)
      if (!shown.has(from) || !shown.has(to)) return []
      const style = styles.get(occurrence.id)
      const authored = relations[occurrence.id] ?? relations[occurrence.relation]
      const text = relation.attributes?.label
      return [{
        id: occurrence.id, from, to, label: authored?.label ?? occurrence.label ?? (text?.kind === "text" ? text.value : undefined),
        dash: style?.strokeStyle ?? style?.archimate?.line, plain: style?.arrowhead === "none" && !style?.archimate,
      }]
    }),
  }
}

function viewModel(drawing, prefix, locale) {
  const { plan, error } = new DiagramViewHost(() => {}).render({
    scene: drawing.scene, layout: drawing.layout, notation: drawing.notation, title: drawing.title, prefix, locale, collapsed: [],
  })
  if (!plan) throw new Error(error)
  const rects = new Map(plan.facts.boxes.map(box => [box.id, box.rect]))
  const icons = new Map(serializeView({ root: plan.root }).split(/(?=data-card=")/).slice(1).map(part =>
    [/^data-card="([^"]*)"/.exec(part)[1], /data-icon="([^"]*)"/.exec(part)?.[1]]))
  const { cards, links } = drawing.scene
  const parents = new Set(cards.map(card => card.parent).filter(Boolean))
  return {
    foldable: parents, legend: [],
    nodes: cards.map(card => ({
      ...card, entity: card.id, view: true, rect: rects.get(card.id) ?? { x: 0, y: 0, width: 1, height: 1 }, zone: parents.has(card.id),
      body: [card.subtitle, card.body].filter(Boolean), icon: icons.get(card.id),
    })),
    links: links.map(link => ({ ...link })),
  }
}

/** Every card, zone and link of the open drawing, without its wide geometry. */
export function phoneModel(drawing, prefix, locale) {
  let model = models.get(drawing)
  if (model) return model
  model = drawing.kind === "diagram" ? sceneModel(drawing, locale) : viewModel(drawing, prefix, locale)
  const order = new Map(readingOrder(model.nodes).map((id, index) => [id, index]))
  model.nodes.sort((a, b) => order.get(a.id) - order.get(b.id))
  models.set(drawing, model)
  return model
}
