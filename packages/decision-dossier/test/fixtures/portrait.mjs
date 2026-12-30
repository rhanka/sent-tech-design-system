import { hashContent } from '@sentropic/diagram-core'

const card = (title, parent) => ({ id: title.toLowerCase(), title, type: 'node', ...(parent && { parent }) })
const zone = (title, parent) => ({ id: title.toLowerCase(), title, type: 'container', container: true, ...(parent && { parent }) })

const zoneCases = [
  ['two-single-zones', [zone('North'), card('Oak', 'north'), zone('South'), card('Elm', 'south')], [2]],
  ['three-single-zones', [zone('North'), card('Oak', 'north'), zone('South'), card('Elm', 'south'),
    zone('West'), card('Ash', 'west')], [2, 1]],
  ['two-double-zones', [zone('North'), card('Oak', 'north'), card('Elm', 'north'),
    zone('South'), card('Ash', 'south'), card('Beech', 'south')], [2, 2]],
  ['nested-zones', [zone('Garden'), zone('North', 'garden'), card('Oak', 'north'), card('Elm', 'north'),
    zone('South'), card('Ash', 'south'), card('Beech', 'south')], [2, 2]],
  ['nested-full-rows', [zone('Garden'), zone('North', 'garden'), card('Oak', 'north'), card('Elm', 'north'),
    zone('Field'), zone('South', 'field'), card('Ash', 'south'), card('Beech', 'south')], [2, 2]],
  ['full-row-then-card', [{ ...zone('North'), id: 'a-north' }, card('Oak', 'a-north'),
    card('Elm', 'a-north'), { ...card('Ash'), id: 'b-ash' }], [2, 1], true],
  ['single-card', [card('Oak')], [1]],
]

function legacy(id, cards, linked = true) {
  const [from, to] = cards.filter(card => !card.container)
  const links = linked && to ? [{ id: 'path', from: from.id, to: to.id, type: 'link', label: 'Path' }] : []
  return { id, kind: 'component', component: 'DiagramView', caption: 'Planting plan',
    data: { notation: 'simple', layout: 'architecture', title: 'Trees at the nursery',
      textAlternative: 'Trees are grouped by plot.', scene: { cards, links } } }
}

function native(id, cards) {
  const profile = 'archimate@2'
  const entities = cards.map(({ id, title, container }) => {
    const ref = 'entity:' + id
    return [ref, { id: ref, profile, type: container ? 'grouping' : 'application-component',
      attributes: { name: { kind: 'text', value: title },
        aspect: { kind: 'enum', value: container ? 'composite' : 'active' },
        ...(!container && { layer: { kind: 'enum', value: 'application' } }),
      } }]
  })
  const relations = cards.filter(({ parent }) => parent).map(({ id, parent }) => {
    const ref = 'relation:contains-' + id
    return [ref, { id: ref, profile, type: 'groupingContainment', attributes: {},
      endpoints: [{ role: 'parent', target: 'entity:' + parent }, { role: 'child', target: 'entity:' + id }] }]
  })
  return { id, kind: 'diagram', title: 'Trees at the nursery', alt: 'Trees are grouped by plot.',
    scene: { documentId: 'document:' + id, schemaVersion: { major: 1, minor: 1 }, revision: 0,
      profileRefs: [profile], entities: Object.fromEntries(entities), relations: Object.fromEntries(relations),
      typeDefinitions: {}, ports: {}, resources: {}, extensions: [] } }
}

function griddedSingletonZones() {
  const [, cards, rows] = zoneCases[0]
  const visual = native('native-gridded-single-zones', cards)
  const source = JSON.stringify({
    vocabulary: 'ds-layout-hints@2', mode: 'stage-columns',
    grids: { root: {
      stage_columns: ['left', 'right'],
      transverse_bands: [
        { id: 'top', items: ['entity:north'] },
        { id: 'bottom', items: ['entity:south'] },
      ],
      cells: { 'entity:north': { column: 'left' }, 'entity:south': { column: 'right' } },
    } },
  })
  visual.scene.extensions.push({
    namespace: 'sentropic:ds-layout-hints', schemaVersion: '2', scope: { kind: 'document' },
    validation: 'validated', source, contentHash: hashContent(source),
  })
  return { visual, rows }
}

export const portraitCases = [
  ...zoneCases.flatMap(([id, cards, rows, startsFirstColumn]) => [legacy, native].map(visual => ({
    visual: visual(visual.name + '-' + id, cards, !startsFirstColumn), rows, startsFirstColumn,
  }))),
  ...[3, 4, 5, 6, 7].flatMap(count => [legacy, native].map(visual => ({
    visual: visual(visual.name + '-siblings-' + count, Array.from({ length: count }, (_, index) => card('Tree-' + (index + 1)))),
    rows: [...Array(Math.floor(count / 2)).fill(2), ...(count % 2 ? [1] : [])],
  }))),
  { visual: legacy('legacy-unlinked-pair', [card('Oak'), card('Elm')], false), rows: [2] },
  griddedSingletonZones(),
]
