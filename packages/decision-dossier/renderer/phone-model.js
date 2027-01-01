import { DiagramViewHost } from "@sentropic/diagram-canvas/views/host"
import { serializeView } from "@sentropic/diagram-canvas/views"
import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene"
import { ARCHIMATE_RELATION_STYLES } from "../../diagram-canvas/src/presentation/archimate-sparx.ts"
import { renderSceneSvg } from "../../diagram-canvas/src/presentation/renderSceneSvg.ts"

// These notations draw time, tables or process shapes that two columns of cards cannot express.
const notationProfiles = /^(dataflow|erd|process|sequence|state)@/
const models = new WeakMap()

export const isContainment = relation => relation.type === "contains" || relation.type === "groupingContainment"

export const composesForPhone = drawing => drawing.kind !== "diagram" ||
  !drawing.scene.profileRefs.some(profile => notationProfiles.test(profile))

/** Entities in the order the author lists them: layout hints first, then the document. */
function authoredOrder(hints, declared) {
  const leaves = items => (items ?? []).flatMap(item => typeof item === "string" ? [item] : leaves(item.items))
  const grids = Object.values(hints?.composition?.grids ?? {}).flatMap(grid =>
    [...grid.transverse_bands, ...grid.peripheral_columns ?? []].flatMap(({ items }) => items))
  return [...new Set([...hints?.rootOrder ?? [], ...Object.values(hints?.ordering ?? {}).flat(), ...leaves(hints?.grouping), ...grids, ...declared])]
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
  const rank = new Map(authoredOrder(input.hints, Object.keys(input.document.entities)).map((id, index) => [id, index]))
  const problems = []
  return {
    problems,
    order: [...nodes].sort((a, b) => rank.get(a.entity) - rank.get(b.entity)).map(node => node.occurrence),
    foldable: new Set(containers),
    legend: scene.nodes.filter(node => node.kind === "legend-key").map(node => ({ text: node.text, swatch: node.swatch })),
    nodes: nodes.map(node => {
      const text = node.presentation?.text ?? {}
      return {
        id: node.occurrence, entity: node.entity, parent: shown.has(parentOf(node.occurrence)) ? parentOf(node.occurrence) : undefined,
        zone: node.kind === "zone", sceneKind: node.kind, title: text.title ?? node.text,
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
      const missing = [from, to].filter(id => !shown.has(id))
      if (missing.length) {
        problems.push(`link-endpoint: ${occurrence.id} ends on ${missing.join(" and ")}, which the phone drawing does not show`)
        return []
      }
      const style = styles.get(occurrence.id)
      const authored = relations[occurrence.id] ?? relations[occurrence.relation]
      const text = relation.attributes?.label
      return [{
        id: occurrence.id, from, to, label: authored?.label ?? occurrence.label ?? (text?.kind === "text" ? text.value : undefined),
        dash: style?.strokeStyle, plain: style?.arrowhead === "none", archimate: style?.archimate,
      }]
    }),
  }
}

function viewModel(drawing, prefix, locale) {
  const { plan, error } = new DiagramViewHost(() => {}).render({
    scene: drawing.scene, layout: drawing.layout, notation: drawing.notation, title: drawing.title, prefix, locale, collapsed: [],
  })
  if (!plan) throw new Error(error)
  const icons = new Map(serializeView({ root: plan.root }).split(/(?=data-card=")/).slice(1).map(part =>
    [/^data-card="([^"]*)"/.exec(part)[1], /data-icon="([^"]*)"/.exec(part)?.[1]]))
  const { cards, links } = drawing.scene
  const parents = new Set(cards.map(card => card.parent).filter(Boolean))
  return {
    view: true, problems: [], order: cards.map(card => card.id), foldable: parents, legend: [],
    nodes: cards.map(card => ({
      ...card, entity: card.id, view: true, zone: parents.has(card.id),
      body: [card.subtitle, card.body].filter(Boolean), icon: icons.get(card.id),
    })),
    links: links.map(({ id, from, to, label, type }) => {
      const style = drawing.notation === "archimate" ? ARCHIMATE_RELATION_STYLES[type] : undefined
      return { id, from, to, label, archimate: style && { type, style } }
    }),
  }
}

/** Every card, zone and link of the open drawing in authored order, without its wide geometry. */
export function phoneModel(drawing, prefix, locale) {
  let model = models.get(drawing)
  if (model) return model
  model = drawing.kind === "diagram" ? sceneModel(drawing, locale) : viewModel(drawing, prefix, locale)
  const order = new Map(model.order.map((id, index) => [id, index]))
  model.nodes.sort((a, b) => order.get(a.id) - order.get(b.id))
  models.set(drawing, model)
  return model
}
