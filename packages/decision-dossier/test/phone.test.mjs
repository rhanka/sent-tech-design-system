import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build, check } from '../index.mjs'
import { foldableZones, phoneDiagnostics, phoneProblems } from '../dist/validation.mjs'

const read = name => JSON.parse(readFileSync(new URL('./fixtures/' + name, import.meta.url)))
const nested = (edit = () => {}) => {
  const input = read('nested-zones.json')
  edit(input.root.document.context.visuals[0], input.root.document)
  return input
}
const phone = page => /<svg[^>]*data-phone-composed[\s\S]*?<\/svg>/.exec(page)[0]
const occurrence = id => 'occurrence:e.' + id
const inOrder = svg => [...svg.matchAll(/data-scene-occurrence="occurrence:e\.([^"]+)"[^>]*translate\(([\d.]+) ([\d.]+)\)/g)]
  .map(([, id, x, y]) => ({ id, x: Number(x), y: Number(y) })).sort((a, b) => a.y - b.y || a.x - b.x).map(box => box.id)
const shown = svg => [...svg.matchAll(/data-scene-occurrence="occurrence:e\.([^"]+)"/g)].map(match => match[1]).sort()

test('the page opens with the authored zones folded, without scripts', async () => {
  const page = await build(nested(), { locale: 'fr' })
  assert.deepEqual(shown(phone(page)), ['marche', 'pressoir', 'registre', 'verger'])
  const wide = /data-variant="wide"[\s\S]*?data-dossier-drawing/.exec(page)[0]
  assert(!wide.includes('Parcelle nord'), 'the wide drawing starts folded too')
})

test('links to hidden cards end on the folded zone', async () => {
  const svg = phone(await build(nested(), { locale: 'fr' }))
  assert.match(svg, /fruits/)
  assert.equal([...svg.matchAll(/data-scene-edge=/g)].length, 5)
  assert(!svg.includes('mise en bouteille'), 'a link inside a folded zone is hidden')
})

test('an open zone keeps its inner zones folded', async () => {
  const svg = phone(await build(nested(visual => {
    visual.collapsed = visual.collapsed.filter(id => id !== 'occurrence:e.verger')
  })))
  assert.deepEqual(shown(svg), ['marche', 'outils', 'parcelles', 'pressoir', 'registre', 'verger'])
})

test('zones and cards keep the authored order, folded or open', async () => {
  const order = ['verger', 'pressoir', 'registre', 'marche']
  const zones = ['verger', 'parcelles', 'outils', 'pressoir', 'cave'].map(occurrence)
  for (const open of [[], ['verger'], ['pressoir'], ['verger', 'pressoir']]) {
    const svg = phone(await build(nested(visual => { visual.collapsed = zones.filter(id => !open.map(occurrence).includes(id)) })))
    assert.deepEqual(inOrder(svg).filter(id => order.includes(id)), order, 'open: ' + open)
  }
})

test('check refuses text below the phone floor and cards stacked one by one', () => {
  const text = size => `<svg viewBox="0 0 332 100"><text class="st-diagramCard-title" font-size="${size}">A</text></svg>`
  assert.deepEqual(phoneDiagnostics(text(14), [], 332, 332), [])
  assert.match(phoneDiagnostics(text(13.9), [], 332, 332)[0], /^phone-text-size: title/)
  const box = (id, x, y, solid = true) => ({ id, node: {}, x, y, width: 140, height: 50, solid })
  const diagnose = (...boxes) => phoneDiagnostics(text(14), boxes, 332, 332)
  assert.match(diagnose(box('a', 12, 0), box('b', 12, 80))[0], /^phone-columns: a, b/)
  assert.deepEqual(diagnose(box('a', 12, 0), box('b', 180, 0), box('c', 12, 80)), [])
  assert.deepEqual(diagnose(box('a', 12, 0), box('zone', 12, 80, false), box('b', 12, 160)), [], 'an open zone separates the cards')
  assert.match(diagnose(box('a', 250, 0))[0], /^phone-width/)
})

test('a view with a single folded zone is accepted', async () => {
  const keep = new Set(['entity:verger', 'entity:parcelles', 'entity:nord', 'entity:sud'])
  const input = nested(visual => {
    const { scene } = visual
    visual.collapsed = ['occurrence:e.verger']
    scene.entities = Object.fromEntries(Object.entries(scene.entities).filter(([id]) => keep.has(id)))
    scene.relations = Object.fromEntries(Object.entries(scene.relations).filter(([, { endpoints }]) => endpoints.every(end => keep.has(end.target))))
    scene.extensions = []
  })
  const result = await check(input)
  assert.deepEqual(result.refusals, [])
  assert.deepEqual(shown(phone(await build(input))), ['verger'])
})

test('check refuses an unknown zone in collapsed and lists the zones', async () => {
  const { ok, refusals } = await check(nested(visual => { visual.collapsed = ['entity:verger'] }))
  assert.equal(ok, false)
  assert.equal(refusals[0].path, '/root/document/context/visuals/0/collapsed')
  assert.match(refusals[0].message, /occurrence:e\.verger/)
})

test('collapsed also folds a DiagramView', async () => {
  const input = JSON.parse(readFileSync(new URL('../example/greenhouse.json', import.meta.url)))
  input.root.document.context.visuals = input.root.document.context.visuals.slice(0, 1)
  input.root.document.context.visuals[0].data.collapsed = ['abri', 'serre']
  const svg = phone(await build(input, { imageBaseDir: new URL('../example/', import.meta.url).pathname }))
  assert.deepEqual([...svg.matchAll(/data-card="([^"]+)"/g)].map(match => match[1]).sort(), ['abri', 'serre'])
})

test('long words, many links and deep zones stay above the reading floor in a block and an option', () => {
  const [visual] = nested(({ scene }) => {
    scene.relations['relation:long'] = { ...scene.relations['relation:l1'], id: 'relation:long',
      attributes: { label: { kind: 'text', value: 'approvisionnement hebdomadaire contrôlé' } } }
  }).root.document.context.visuals
  assert.equal(foldableZones(visual).length, 5)
  for (const option of [false, true]) assert.deepEqual(phoneProblems(visual, option), { problems: [] })
})

test('the context drawing comes before the context text', async () => {
  const page = await build(nested())
  assert(page.indexOf('data-dossier-drawing="orchard"') < page.indexOf('Le verger doit choisir son organisation'))
})
