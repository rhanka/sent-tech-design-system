import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hashContent } from '@sentropic/diagram-core'
import { build, check } from '../index.mjs'
import { drawingFrame, drawingVariant, foldableZones, foldStates, phoneDiagnostics, phoneProblems } from '../dist/validation.mjs'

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
  for (const option of [false, true]) assert.deepEqual(phoneProblems(visual, option), { problems: [], unchecked: undefined })
})

test('the context drawing comes before the context text', async () => {
  const page = await build(nested())
  assert(page.indexOf('data-dossier-drawing="orchard"') < page.indexOf('Le verger doit choisir son organisation'))
})

const view = (cards, links, data = {}) => ({ id: 'plan', kind: 'component', component: 'DiagramView',
  data: { notation: 'simple', layout: 'architecture', title: 'Plan', textAlternative: 'Plan', scene: { cards, links }, ...data } })
const placeOf = tag => /translate\(([\d.]+) ([\d.]+)\)/.exec(tag).slice(1).map(Number)
const rectangles = (svg, pattern) => [...svg.matchAll(pattern)].map(match => {
  const [x, y] = placeOf(match[0])
  return { x, y, width: Number(match[1]), height: Number(match[2]) }
})
const cardsOf = svg => rectangles(svg, /<g class="st-diagramCard"[^>]*><rect[^>]* width="([\d.]+)" height="([\d.]+)"/g)
const labelsOf = svg => rectangles(svg, /<g data-(?:scene-)?label="[^>]*><title>[^<]*<\/title><rect width="([\d.]+)" height="([\d.]+)"/g)
const cross = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const statesOf = visual => {
  const drawing = drawingVariant(visual, 'phone')
  const start = drawingFrame(drawing, 'test', 'en')
  const walk = foldStates(drawing, start.containers, start.collapsed)
  return { ...walk, frames: walk.states.map(({ collapsed }) => drawingFrame(drawing, 'test', 'en', { collapsed })) }
}

test('every fold state a reader can reach shows all its links and covers no card', () => {
  const visual = nested().root.document.context.visuals[0]
  const { states, complete, frames } = statesOf(visual)
  // Orchard: folded, or open with two inner zones. Press: folded, or open with one inner zone.
  assert.equal(states.length, (1 + 2 * 2) * (1 + 2))
  assert(complete)
  const parents = new Map(Object.values(visual.scene.relations).filter(({ type }) => /contain/i.test(type)).map(({ endpoints }) => {
    const end = role => 'occurrence:e.' + endpoints.find(item => item.role === role).target.slice('entity:'.length)
    return [end('child'), end('parent')]
  }))
  const links = Object.values(visual.scene.relations).filter(({ type }) => !/contain/i.test(type))
  for (const [index, { svg, problems }] of frames.entries()) {
    const open = new Set(states[index].open)
    const visible = entity => {
      const chain = []
      for (let id = occurrence(entity.slice('entity:'.length)); id; id = parents.get(id)) chain.unshift(id)
      return chain.find((id, depth) => depth === chain.length - 1 || !open.has(id))
    }
    const expected = new Set(links.map(({ endpoints }) => endpoints.map(end => visible(end.target)).join()).filter(pair => new Set(pair.split(',')).size > 1))
    assert.deepEqual(problems, [])
    assert.equal(svg.match(/data-scene-edge=/g)?.length ?? 0, expected.size, 'open: ' + [...open])
    assert(labelsOf(svg).length > 0)
    for (const label of labelsOf(svg)) assert(!cardsOf(svg).some(card => cross(label, card)), 'open: ' + [...open])
  }
})

test('the walk over the fold states stops at its limit and says so', () => {
  const cards = Array.from({ length: 5 }, (_, index) => [{ id: 'z' + index, title: 'Zone' }, { id: 'c' + index, title: 'Card', parent: 'z' + index }]).flat()
  const drawing = drawingVariant(view(cards, []), 'phone')
  const containers = ['z0', 'z1', 'z2', 'z3', 'z4']
  assert.deepEqual([foldStates(drawing, containers, [], 32)].map(({ states, complete }) => [states.length, complete]), [[32, true]])
  assert.deepEqual([foldStates(drawing, containers, [], 10)].map(({ states, complete }) => [states.length, complete]), [[10, false]])
})

test('links both ways between two small neighbours keep a number each', () => {
  const links = ['a b', 'b a', 'a b'].map((ends, index) => ({ id: 'l' + index, from: ends[0], to: ends[2], label: 'daily exchange ' + index }))
  const { frames: [{ svg, problems }] } = statesOf(view([{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], links))
  assert.deepEqual(problems, [])
  for (const label of labelsOf(svg)) assert(!cardsOf(svg).some(card => cross(label, card)))
  for (const { label } of links) assert(svg.includes(label))
})

test('a link from a card to itself stays visible', () => {
  const { frames: [{ svg, problems }] } = statesOf(view([{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], [{ id: 'again', from: 'a', to: 'a', label: 'retry' }]))
  assert.deepEqual(problems, [])
  assert.match(svg, /data-link="again"/)
})

const exchanges = (ids, types) => ids.flatMap(from => ids.filter(to => to !== from).flatMap(to => types.map(type =>
  ({ id: [from, to, type].join('-'), from, to, type, label: 'exchange ' + [from, to, type].join(' ') }))))

test('a crowded drawing keeps every link, with more height', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']
  const links = exchanges(ids, [undefined])
  const { frames: [{ svg, problems }] } = statesOf(view(ids.map(id => ({ id, title: id.toUpperCase() })), links))
  assert.deepEqual(problems, [])
  assert.equal(svg.match(/data-link=/g).length, links.length)
  for (const label of labelsOf(svg)) assert(!cardsOf(svg).some(card => cross(label, card)))
  for (const { label } of links) assert(svg.includes(label), label)
})

test('check refuses a fold state without room for a number, names it, and the legend still lists the link', async () => {
  const input = JSON.parse(readFileSync(new URL('../example/greenhouse.json', import.meta.url)))
  const types = ['association', 'serving', 'flow', 'triggering', 'assignment', 'realization', 'access', 'influence', 'composition', 'aggregation', 'specialization']
  const links = exchanges(['a', 'b'], types)
  const card = id => ({ id, title: id.toUpperCase(), type: 'application-component', parent: 'z' })
  const visual = view([{ id: 'z', title: 'Zone', type: 'grouping', container: true }, card('a'), card('b')], links,
    { notation: 'archimate', collapsed: ['z'] })
  input.root.document.context.visuals = [visual]
  const { ok, refusals } = await check(input, { imageBaseDir: new URL('../example/', import.meta.url).pathname })
  assert.equal(ok, false)
  const refusal = refusals.find(({ code }) => code === 'label-unseated' || code === 'link-unrouted')
  assert.match(refusal.message, /when these zones are open: z/)
  const { states, frames } = statesOf(visual)
  const { svg } = frames[states.findIndex(({ open }) => open.length)]
  for (const label of labelsOf(svg)) assert(!cardsOf(svg).some(card => cross(label, card)))
  for (const { label } of links) assert(svg.includes(label), label)
})

test('links without a drawn number keep a plain legend line and the other numbers stay consecutive', () => {
  const types = ['association', 'serving', 'flow', 'triggering', 'assignment', 'realization', 'access', 'influence', 'composition', 'aggregation', 'specialization']
  const links = exchanges(['a', 'b'], types)
  const card = id => ({ id, title: id.toUpperCase(), type: 'application-component', parent: 'z' })
  const visual = view([{ id: 'z', title: 'Zone', type: 'grouping', container: true }, card('a'), card('b')], links,
    { notation: 'archimate', collapsed: ['z'] })
  const { states, frames } = statesOf(visual)
  const { svg, problems } = frames[states.findIndex(({ open }) => open.length)]
  const unseated = problems.filter(problem => problem.startsWith('label-unseated: '))
    .map(problem => problem.slice('label-unseated: '.length).split(' ')[0])
  assert(unseated.length, 'this crowded frame must lose some numbers')
  const drawn = new Map([...svg.matchAll(/<g data-label="([^"]+)" data-label-number[^>]*><title>[^<]*<\/title><rect[^>]*\/><text[^>]*>(\d+)<\/text>/g)]
    .map(([, id, number]) => [id, Number(number)]))
  assert.deepEqual([...drawn.values()].sort((one, two) => one - two), Array.from({ length: drawn.size }, (_, index) => index + 1))
  const legend = [...svg.matchAll(/<g data-legend-for="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g)].map(([, id, html]) => ({
    id, html, text: [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, line]) => line).join(' ')
  }))
  for (const { id, html, text } of legend) {
    if (drawn.has(id)) assert(text.startsWith(drawn.get(id) + ' '), id)
    else {
      assert(!html.includes('<rect'), id)
      assert.match(text, /^(?:A → B: exchange a b|B → A: exchange b a) .*\(not drawn\)$/, id)
    }
  }
  assert.deepEqual(legend.filter(({ id }) => !drawn.has(id)).map(({ id }) => id).sort(), [...unseated].sort())
})

test('check reports a link whose end the phone drawing does not show', async () => {
  const { refusals } = await check(nested(({ scene }) => {
    const extension = scene.extensions.find(({ namespace }) => namespace === 'sentropic:diagram-presentation')
    const presentation = JSON.parse(extension.source)
    presentation.entities['entity:marche'] = { form: 'legend', text: { title: 'Légende' } }
    extension.source = JSON.stringify(presentation)
    extension.contentHash = hashContent(extension.source)
  }))
  assert(refusals.length)
  for (const { code, message } of refusals) {
    assert.equal(code, 'link-endpoint')
    assert.match(message, /occurrence:e\.marche/)
  }
})

test('the phone follows the authored order, not the place on the wide canvas', async () => {
  const visual = nested().root.document.context.visuals[0]
  const extension = visual.scene.extensions.find(({ namespace }) => namespace === 'sentropic:ds-layout-hints')
  const order = ['registre', 'marche', 'pressoir', 'verger']
  const hints = { ...extension && JSON.parse(extension.source), rootOrder: order.map(id => 'entity:' + id) }
  const { scene, collapsed, ...rest } = visual
  const { extensions, ...plain } = scene
  const zones = foldableZones(visual)
  const frameFor = extra => drawingFrame(drawingVariant({ ...rest, collapsed: zones, scene: { ...plain, extensions: extensions.filter(item => item !== extension) }, ...extra }, 'phone'), 'test', 'en')
  assert.deepEqual(inOrder(frameFor({}).svg), Object.keys(scene.entities).map(id => id.slice('entity:'.length)).filter(id => order.includes(id)))
  assert.deepEqual(inOrder(frameFor({ hints: { rootOrder: hints.rootOrder } }).svg), order)
})

test('without scripts the page holds no dead fold control', async () => {
  const page = await build(nested())
  const controls = [...page.matchAll(/<g[^>]*data-toggle="true"[^>]*>/g)].map(match => match[0])
  assert.equal(controls.length, 4, 'two folded zones in each variant')
  for (const control of controls) assert(!/ (role|tabindex|aria-expanded)=/.test(control), control)
  for (const [button] of page.matchAll(/<button[^>]*data-drawing-action="fold"[^>]*>/g)) assert.match(button, / disabled/)
})

test('headers, kickers and the legend keep their margins', () => {
  const kicker = 'à créer demain'
  const cards = [{ id: 'z', title: 'Zone' }, { id: 'a', title: 'A', kicker, type: 'service', parent: 'z' }, { id: 'b', title: 'B', parent: 'z' }]
  const links = [0, 1, 2].map(index => ({ id: 'l' + index, from: index % 2 ? 'b' : 'a', to: index % 2 ? 'a' : 'b', label: 'a long label that needs the legend ' + index }))
  const { frames } = statesOf(view(cards, links, { collapsed: [] }))
  const { svg } = frames[0]
  const zone = rectangles(svg, /<g class="st-diagramZone"[^>]*><rect[^>]* width="([\d.]+)" height="([\d.]+)"/g)[0]
  const title = Number(/class="st-diagramZone-title" x="[^"]*" y="([^"]+)"/.exec(svg)[1])
  const gap = Math.min(...cardsOf(svg).map(card => card.y)) - zone.y - title
  assert(gap > 12 && gap <= 32, 'gap ' + gap)
  const rows = [...svg.matchAll(/<g data-legend-for="[^"]*" transform="translate\(([\d.]+)/g)]
  assert(rows.length)
  for (const [, x] of rows) assert(Number(x) >= 12)
})
