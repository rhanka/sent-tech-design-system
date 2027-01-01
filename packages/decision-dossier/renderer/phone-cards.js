import { dossierSceneInput } from "@sentropic/diagram-canvas/decision-dossier/scene"

// Sizes in CSS pixels. PhoneCards.svelte hands them to the stylesheet, so the check reads what the page paints.
export const phoneSizes = { title: 15, text: 13, kicker: 12, link: 12.5 }
export const phoneFloors = { title: 14, text: 12, kicker: 12, link: 11 }

const clean = value => typeof value === "string" ? value.trim() : ""
const lines = values => values.map(clean).filter(Boolean)
const localId = id => id.slice(id.indexOf(":") + 1)
const attribute = (record, name) => {
  const value = record?.attributes?.[name]?.value
  return value === undefined || value === null ? "" : clean(String(value))
}

function viewItems({ cards, links }) {
  return {
    items: cards.map(card => ({
      id: card.id, parent: card.parent, kicker: clean(card.kicker), title: card.title,
      text: lines([card.subtitle, card.body, card.detail, card.footer]),
    })),
    links: links.map(({ id, from, to, label }) => ({ id, from, to, label: clean(label) })),
  }
}

// Each notation names the two ends of its containment and of its arrows.
const containment = [["parent", "child"], ["lane", "step"], ["stage", "node"], ["lane", "node"], ["stage", "step"]]
const arrows = [["source", "target"], ["from", "to"], ["parent", "child"]]

const nests = new Set(["contains", "groupingContainment", "inLane", "inStage"])

function ends(relation, pairs) {
  const byRole = new Map(relation.endpoints.map(({ role, target }) => [role, target]))
  const pair = pairs.find(([start, end]) => byRole.has(start) && byRole.has(end))
  return pair?.map(role => byRole.get(role))
}

function relationLabel(relation, authored) {
  const label = clean(authored) || ["label", "event", "name", "payload", "toRole"].map(name => attribute(relation, name)).find(Boolean)
  const guard = attribute(relation, "guard")
  const cardinality = ["fromCardinality", "toCardinality"].map(name => attribute(relation, name)).filter(Boolean).join(" → ")
  return [label, guard && `[${guard}]`, cardinality && `(${cardinality})`].filter(Boolean).join(" ")
}

function authoredOrder(hints) {
  const order = new Map()
  const add = item => {
    if (typeof item === "object") item.items.forEach(add)
    else if (!order.has(item)) order.set(item, order.size)
  }
  for (const grid of Object.values(hints.grids ?? {})) for (const band of grid.transverse_bands ?? []) band.items.forEach(add)
  for (const list of [hints.rootOrder ?? [], ...Object.values(hints.ordering ?? {}), hints.grouping ?? []]) list.forEach(add)
  return order
}

function sceneItems(visual) {
  const { scene } = visual
  const { entities, relations: styles = {} } = dossierSceneInput(visual).presentation
  const hints = scene.extensions.find(({ namespace }) => namespace === "sentropic:ds-layout-hints")
  const order = authoredOrder(hints ? JSON.parse(hints.source) : {})
  const rank = id => order.get(id) ?? (Number(attribute(scene.entities[id], "order") || Infinity))
  const parents = new Map()
  const links = []
  for (const relation of Object.values(scene.relations)) {
    const type = scene.typeDefinitions[relation.type]?.baseType ?? relation.type
    const contained = nests.has(type) && ends(relation, containment)
    if (contained) {
      parents.set(contained[1], contained[0])
      continue
    }
    const route = ends(relation, arrows)
    if (!route) continue
    const [from, to] = route.map(target => scene.ports[target]?.owner ?? target)
    links.push({ id: relation.id, from, to, step: Number(attribute(relation, "step") || NaN),
      label: [relationLabel(relation, (styles["occurrence:r." + localId(relation.id)] ?? styles[relation.id])?.label), attribute(scene.entities[relation.attributes.fragment?.value], "label")].filter(Boolean).join(" · ") })
  }
  if (links.length && links.every(link => Number.isFinite(link.step))) {
    links.sort((left, right) => left.step - right.step)
    links.forEach((link, index) => { link.label = `${index + 1}. ${link.label}`.trim() })
  }
  const items = Object.values(scene.entities).filter(({ type }) => !["legend", "legend-key", "fragment"].includes(type)).map(entity => {
    const occurrence = "occurrence:e." + localId(entity.id)
    const text = entities[occurrence]?.text ?? {}
    const body = lines([text.subtitle, text.body, text.detail, text.footer])
    const fields = Object.values(scene.ports).filter(port => port.owner === entity.id && port.attributes?.dataType)
      .sort((left, right) => Number(attribute(left, "ordinal")) - Number(attribute(right, "ordinal")))
      .map(port => [port.name + " : " + attribute(port, "dataType"), attribute(port, "pk") === "true" && "PK", attribute(port, "fk") && "FK"]
        .filter(Boolean).join(" "))
    return {
      id: entity.id, occurrence, parent: parents.get(entity.id),
      kicker: clean(text.kicker) || attribute(entity, "kicker"),
      title: clean(text.title) || attribute(entity, "name") || entity.id,
      text: [...body.length ? body : lines([attribute(entity, "description")]), ...fields],
    }
  })
  return { items: items.sort((left, right) => rank(left.id) === rank(right.id) ? 0 : rank(left.id) - rank(right.id)), links }
}

/** Cards of a drawing in reading order. `wide` items take the full row, the others sit two across. */
export function phoneCards(visual) {
  const source = visual.kind === "diagram" ? visual : visual.data
  const drawing = { ...source, scene: source.phoneScene ?? source.scene }
  const { items, links } = visual.kind === "diagram" ? sceneItems(drawing) : viewItems(drawing.scene)
  const byId = new Map(items.map(item => [item.id, item]))
  const children = Map.groupBy(items, item => byId.has(item.parent) ? item.parent : undefined)
  const node = item => {
    const nested = (children.get(item.id) ?? []).map(node)
    return {
      ...item, children: pair(nested),
      cards: nested.reduce((total, child) => total + child.cards, 0) || 1,
      links: links.filter(link => link.from === item.id && byId.has(link.to))
        .map(link => ({ id: link.id, label: link.label, target: byId.get(link.to).title })),
    }
  }
  return pair((children.get(undefined) ?? []).map(node))
}

// A zone that holds one card pairs up like a card. An item left without a neighbour takes the row.
function pair(nodes) {
  let open
  for (const node of nodes) {
    node.wide = node.cards > 1 || !open
    if (open && !node.wide) {
      open.wide = false
      open = undefined
    } else open = node.cards > 1 ? undefined : node
  }
  return nodes
}

/** Reasons to refuse a phone rendering, empty when it reads well. */
export function phoneProblems(nodes, sizes = phoneSizes) {
  const problems = Object.entries(phoneFloors).filter(([name, floor]) => !(sizes[name] >= floor))
    .map(([name, floor]) => ({ code: "phone-text-size", message: `Set the ${name} of the phone cards to at least ${floor} px, found ${sizes[name]} px.` }))
  const count = list => list.reduce((total, node) => total + node.cards, 0)
  const paired = list => list.some(node => !node.wide || paired(node.children))
  if (count(nodes) > 1 && !paired(nodes)) {
    problems.push({ code: "phone-columns", message: "Seat two cards across on a phone." })
  }
  return problems
}
