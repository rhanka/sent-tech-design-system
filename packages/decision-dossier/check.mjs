import schema from './DecisionDossier.v2.json' with { type: 'json' }
import { foldableZones, layoutDossierScene, parseDossierText, planView } from './dist/validation.mjs'
import validateStructure from './dist/structure.mjs'
import { embedImage } from './images.mjs'
import { decisionDeclaration, declarationLimit, hasHiddenCharacters } from './declaration.mjs'
import { textSections } from './tables.mjs'

export const envelopeLimit = schema['x-sentropic'].limitBytes
export const pointer = value => String(value).replaceAll('~', '~0').replaceAll('/', '~1')
const documentPath = '/root/document'
const { maxCardWidth, maxCardHeight, maxTitleSize } = schema.$defs.scene['x-sentropic']
const imageLimit = schema.$defs.imageData.properties.src['x-sentropic'].maxBytes

function pagesAdvice(document, warn) {
  const message = 'This dossier will display, but its answers may not leave from Pages.'
  function advice(path, reason) {
    warn('pages-decision-limit', path, reason + ' ' + message)
  }
  function checkText(text, path) {
    if ([...text].length > 300) advice(path, 'Use at most 300 characters for this Pages text.')
    if (hasHiddenCharacters(text) || /\p{Surrogate}/u.test(text)) advice(path, 'Remove hidden characters or unpaired surrogates from this Pages text.')
  }

  const path = documentPath + '/questions'
  if (document.questions.length > 20) advice(path, 'Use at most 20 questions for a Pages decision.')
  for (const [i, question] of document.questions.entries()) {
    const questionPath = path + '/' + i
    checkText(question.question, questionPath + '/question')
    if (question.options.length > 12) advice(questionPath + '/options', 'Use at most 12 options per question for a Pages decision.')
    for (const [j, option] of question.options.entries()) {
      const optionPath = questionPath + '/options/' + j
      checkText(option.label, optionPath + '/label')
      checkText(option.consequence, optionPath + '/consequence')
    }
  }
  if (Buffer.byteLength(JSON.stringify(decisionDeclaration(document))) > declarationLimit) {
    advice(path, 'Shorten the questions or choices to fit the 32 KiB Pages budget.')
  }
}

function blockId(envelope, path) {
  let id = 'root'
  let node = envelope
  for (const part of path.split('/').slice(1)) {
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, part.replaceAll('~1', '/').replaceAll('~0', '~'))) break
    node = node[part.replaceAll('~1', '/').replaceAll('~0', '~')]
    if (typeof node?.kind === 'string' && typeof node.id === 'string') id = node.id
    if (typeof node?.ref === 'string' && id === 'root') id = node.ref
  }
  return id
}

function issue(envelope, code, path, message, source = 'catalog', severity = 'error') {
  const id = blockId(envelope, path)
  return { code, path, message, severity, source, detail: { blockId: id } }
}

function schemaIssue(envelope, { keyword, instancePath, params, message, propertyName }) {
  const field = params.unevaluatedProperty ?? params.additionalProperty ?? params.missingProperty ?? propertyName
  const path = field === undefined ? instancePath : instancePath + '/' + pointer(field)
  const copy = {
    unevaluatedProperties: 'Remove this unknown field.',
    required: 'Add this required field.',
    type: `Use a value of type ${params.type}.`,
    const: `Use ${JSON.stringify(params.allowedValue)}.`,
    enum: `Choose one of ${params.allowedValues?.map(value => JSON.stringify(value)).join(', ')}.`,
    minItems: `Provide at least ${params.limit} items.`,
    maxItems: /\/(?:scene|phoneScene)\/(cards|links)$/.test(path)
      ? `Keep this drawing within the renderer limit of ${params.limit} ${path.split('/').at(-1)}.`
      : `Provide at most ${params.limit} items.`,
    minLength: 'Provide some text.',
    maxLength: `Use at most ${params.limit} characters.`,
    dependentRequired: `Add ${params.missingProperty} when using ${params.property}.`,
    minimum: `Use a number at least ${params.limit}.`,
    maximum: `Use a number at most ${params.limit}.`,
    pattern: path.endsWith('/id') || params.pattern?.startsWith('^[A-Za-z0-9]')
      ? 'Start the ID with a letter or digit and use only letters, digits, dots, underscores, colons and hyphens.'
      : path.endsWith('/href') ? 'Use an HTTP(S) address or a same-page anchor.'
      : params.pattern === '\\S' ? 'Include text beyond spaces.'
      : `Use text matching ${params.pattern}.`,
  }
  const correction = copy[keyword] ?? `Correct this value. It ${message}.`
  return issue(envelope, 'schema-violation', path, correction)
}

function* blocks(document) {
  if (document.context) yield [document.context, documentPath + '/context']
  for (const [index, question] of (Array.isArray(document.questions) ? document.questions : []).entries()) {
    if (!question || typeof question !== 'object') continue
    const path = documentPath + '/questions/' + index
    yield [question, path]
    if (Array.isArray(question.options)) {
      for (const [optionIndex, option] of question.options.entries()) {
        if (option && typeof option === 'object') yield [option, path + '/options/' + optionIndex]
      }
    }
  }
  if (Array.isArray(document.annexes)) {
    for (const [index, annex] of document.annexes.entries()) {
      if (annex && typeof annex === 'object') yield [annex, documentPath + '/annexes/' + index]
    }
  }
}

export function* visuals(document) {
  for (const [block, path] of blocks(document)) {
    if (!Array.isArray(block.visuals)) continue
    for (const [index, visual] of block.visuals.entries()) {
      if (visual && typeof visual === 'object') yield [visual, path + '/visuals/' + index]
    }
  }
}

function validateSheets(document, report) {
  const { sheets } = document
  if (!sheets) return
  const drawingIds = new Set()
  for (const [visual] of visuals(document)) {
    const drawing = visual.kind === 'diagram' ? visual : visual.component === 'DiagramView' ? visual.data : null
    if (!drawing) continue
    for (const scene of [drawing.scene, drawing.phoneScene]) {
      if (!scene) continue
      const ids = visual.kind === 'diagram' ? Object.keys(scene.entities) : scene.cards.map(card => card.id)
      for (const id of ids) drawingIds.add(id)
    }
  }
  const pathFor = id => documentPath + '/sheets/' + pointer(id)
  const targets = new Map()
  for (const [id, sheet] of Object.entries(sheets)) {
    const links = sheet.neighbours.map(({ entityId }, index) => [entityId, `/neighbours/${index}/entityId`])
    if (sheet.kindEntityId !== undefined) links.push([sheet.kindEntityId, '/kindEntityId'])
    targets.set(id, links.flatMap(([target, path]) => {
      if (Object.hasOwn(sheets, target)) return [target]
      report('unknown-sheet-id', pathFor(id) + path, `Unknown sheet ID "${target}". Add an entry under sheets.`)
      return []
    }))
  }
  const pending = [...targets.keys()].filter(id => drawingIds.has(id))
  const reached = new Set(pending)
  for (const id of pending) {
    for (const target of targets.get(id)) {
      if (reached.has(target)) continue
      reached.add(target)
      pending.push(target)
    }
  }
  for (const id of targets.keys()) {
    if (!reached.has(id)) {
      report('unknown-sheet-id', pathFor(id), `Unknown drawing entity ID "${id}". Use a card or element ID, or link to this sheet from a reachable sheet.`)
    }
  }
}

function hasNonHttpsLink(text) {
  for (const section of textSections(text)) {
    const sources = section.headings ? [...section.headings, ...section.rows.flat()] : [section.text]
    for (const source of sources) {
      if (parseDossierText(source).some(block => (block.inlines ?? block.items.flat()).some(inline => {
        if (inline.type !== 'link') return false
        if (!/^https:\/\//i.test(inline.href)) return true
        try {
          const url = new URL(inline.href)
          return url.protocol !== 'https:' || Boolean(url.username || url.password)
        } catch {
          return true
        }
      }))) return true
    }
  }
  return false
}

/** Returns the foldable zones of a drawing that lays out. */
async function validateDrawing(drawing, path, report, member) {
  const { notation, layout, title } = drawing.data
  const scene = drawing.data[member]
  const data = path + '/data'
  const scenePath = data + '/' + member
  const cards = new Map(scene.cards.map((card, index) => [card.id, { card, index }]))
  const ids = new Set()
  let valid = true
  function reject(path, message) {
    valid = false
    report('semantic-invalid', path, message, 'diagram-core')
  }
  function addId(id, path) {
    if (ids.has(id)) reject(path, 'Use a unique card or arrow ID within this drawing.')
    ids.add(id)
  }
  const parents = new Set(scene.cards.flatMap(card => card.parent === undefined ? [] : [card.parent]))
  for (const [index, card] of scene.cards.entries()) {
    const field = scenePath + '/cards/' + index
    addId(card.id, field + '/id')
    if (card.parent !== undefined && !cards.has(card.parent)) {
      reject(field + '/parent', 'Name a card in this scene as the parent.')
    }
    if (card.container !== undefined && card.container !== parents.has(card.id)) {
      reject(field + '/container', 'Set container to true for a card with children or omit the flag.')
    }
    const ancestors = new Set([card.id])
    let parent = card.parent
    while (parent !== undefined && cards.has(parent)) {
      if (ancestors.has(parent)) {
        reject(field + '/parent', 'Remove the cycle in the parent references.')
        break
      }
      ancestors.add(parent)
      parent = cards.get(parent).card.parent
    }
  }
  for (const [index, link] of scene.links.entries()) {
    const field = scenePath + '/links/' + index
    addId(link.id, field + '/id')
    for (const endpoint of ['from', 'to']) {
      if (!cards.has(link[endpoint])) reject(field + '/' + endpoint, 'Name a card in this scene.')
    }
  }
  if (!valid) return

  try {
    const options = { notation, layout, title, prefix: 'dossier-drawing-' + drawing.id }
    const open = await planView(scene, options)
    if (parents.size && !open.containers.length) {
      reject(data + '/layout', 'Choose a layout that preserves a foldable container.')
      return
    }
    const plans = open.containers.length ? [open, await planView(scene, { ...options, collapsed: open.containers })] : [open]
    const oversize = new Set()
    const oversizedTitles = new Set()
    for (const plan of plans) {
      for (const box of plan.facts.boxes) {
        if ((box.container && !box.folded) || box.strip) continue
        if (box.rect.width * plan.maxDisplayScale > maxCardWidth + 0.01 ||
            box.rect.height * plan.maxDisplayScale > maxCardHeight + 0.01) oversize.add(box.id)
      }
      for (const group of plan.root.children ?? []) {
        const id = group.attrs['data-card'] ?? group.attrs['data-outside']
        if (id === undefined) continue
        const sizes = group.attrs['data-outside'] === undefined
          ? (group.children ?? []).filter(child => child.attrs['data-slot'] === 'title').map(child => child.attrs['font-size'])
          : [group.attrs['font-size']]
        if (sizes.some(size => Number(size) * plan.maxDisplayScale > maxTitleSize + 0.01)) oversizedTitles.add(id)
      }
    }
    for (const id of oversize) {
      if (cards.has(id)) reject(scenePath + '/cards/' + cards.get(id).index,
        `Shorten this card to fit ${maxCardWidth} × ${maxCardHeight} pixels at 100%.`)
    }
    for (const id of oversizedTitles) {
      if (cards.has(id)) reject(scenePath + '/cards/' + cards.get(id).index + '/title',
        `Choose a card type or notation with titles at most ${maxTitleSize} pixels at 100%.`)
    }
    if (valid) return open.containers
  } catch (error) {
    reject(scenePath, `Correct the drawing so it can be laid out. ${error.message}`)
  }
}

function drawingSizeAdvice(visual, path, warn, member) {
  for (const field of ['cards', 'links']) {
    const threshold = schema.$defs.scene.properties[field]['x-advice-maxItems']
    if (visual.data[member][field].length > threshold) {
      warn('drawing-size-advice', path + '/data/' + member + '/' + field,
        `Drawings with more than ${threshold} ${field} can take longer to lay out. Fold groups or zoom and pan to read details.`)
    }
  }
}

/** Returns the foldable zones of a scene that lays out. */
function validateSceneVisual(visual, path, report, member) {
  const field = path + '/' + member
  try {
    const layout = layoutDossierScene({ ...visual, scene: visual[member] })
    if (layout.status === 'refused') {
      const reasons = layout.refusals.map(({ code, message }) => `${code}: ${message}`)
      report('diagram-scene-refused', field, `Correct the scene so the diagram engine can lay it out. ${reasons.join(' ')}`, 'diagram-core')
      return
    }
    return foldableZones({ ...visual, scene: visual[member] })
  } catch {
    report('invalid-diagram-scene', field, 'Provide a valid Diagram Core document and well-formed presentation and layout extensions.', 'diagram-core')
  }
}

/** A phone scene can have its own zones, so an entry may name a zone of either scene. */
function validateCollapsed({ collapsed = [] }, scenes, path, report) {
  // A scene that does not lay out already has its own refusal.
  if (scenes.includes(undefined)) return
  const zones = new Set(scenes.flat())
  for (const [index, id] of collapsed.entries()) {
    if (!zones.has(id)) report('semantic-invalid', path + '/collapsed/' + index,
      `${JSON.stringify(id)} is not a foldable zone of this drawing. ` +
      (zones.size ? `Use ${[...zones].map(zone => JSON.stringify(zone)).join(', ')}.` : 'This drawing has no foldable zone, so remove collapsed.'))
  }
}

// This walk runs only after structural validation succeeds.
function lengthAdvice(value, rule, path, warn) {
  if (rule.$ref) rule = schema.$defs[rule.$ref.split('/').at(-1)]
  if (rule === schema.$defs.visual) {
    rule = schema.$defs[value.kind === 'diagram' ? 'diagram' : 'componentVisual']
  }
  if (typeof value === 'string') {
    const length = rule['x-advice-maxLength']
    const words = rule['x-advice-maxWords']
    if (length && [...value].length > length) warn('length-advice', path, 'Aim for at most ' + length + ' characters.')
    if (words && value.trim().split(/\s+/u).length > words) warn('word-count-advice', path, 'Aim for one to ' + words + ' words.')
  } else if (Array.isArray(value)) {
    if (rule.items) value.forEach((item, index) => lengthAdvice(item, rule.items, path + '/' + index, warn))
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(rule.properties ?? {})) {
      // Visual data is described by the applicable component branch below.
      if (rule.if && key === 'data') continue
      if (Object.hasOwn(value, key)) lengthAdvice(value[key], child, path + '/' + pointer(key), warn)
    }
    if (rule.if) {
      const branch = value.component === 'DiagramView' ? rule.then : rule.else
      lengthAdvice(value.data, schema.$defs[branch.$ref.split('/').at(-1)].properties.data, path + '/data', warn)
    }
  }
}

export async function prepare(input, { imageBaseDir } = {}) {
  if (imageBaseDir !== undefined && (typeof imageBaseDir !== 'string' || !imageBaseDir.trim())) {
    throw new TypeError('Provide imageBaseDir as a nonempty directory path.')
  }
  const refusals = []
  const warnings = []
  const result = () => ({ ok: refusals.length === 0, refusals, warnings })
  let envelope
  try {
    const serialized = JSON.stringify(input, (_key, value) => {
      if (typeof value === 'undefined' || typeof value === 'function' || typeof value === 'symbol' ||
          (typeof value === 'number' && !Number.isFinite(value))) throw new TypeError()
      return value
    })
    envelope = JSON.parse(serialized)
  } catch {
    return { result: { ...result(), ok: false, refusals: [issue(input, 'schema-violation', '', 'Provide a JSON object with only JSON values.')] } }
  }
  const report = (...args) => refusals.push(issue(envelope, ...args))
  const contract = envelope?.contract
  if (typeof contract === 'string' && /^\d+\.\d+$/.test(contract) && contract !== schema.properties.contract.const) {
    report('unsupported-contract', '/contract', 'Use contract 2.0 and its native DecisionDossier document. Rewrite any older document against the 2.0 schema.')
  }
  if (envelope?.mode === 'preview') report('unsupported-mode', '/mode', 'Use snapshot mode or omit mode.')
  if (typeof envelope?.root?.component === 'string' && envelope.root.component !== 'DecisionDossier') {
    report('component-unavailable', '/root/component', 'Use DecisionDossier as the root component.')
  }
  const document = envelope?.root?.document
  if (document && typeof document === 'object') {
    for (const [visual, path] of visuals(document)) {
      if (visual.kind !== 'diagram' && typeof visual.component === 'string' && !['DiagramView', 'Image'].includes(visual.component)) {
        report('component-unavailable', path + '/component', 'Use DiagramView, Image or a native diagram visual.')
      }
    }
  }
  if (refusals.length) return { result: result() }
  if (!validateStructure(envelope)) {
    const seen = new Set()
    for (const error of validateStructure.errors) {
      if (error.keyword === 'if' || error.keyword === 'propertyNames') continue
      const diagnostic = schemaIssue(envelope, error)
      const key = diagnostic.path + diagnostic.message
      if (seen.has(key)) continue
      seen.add(key)
      refusals.push(diagnostic)
    }
    return { result: result() }
  }

  const warn = (code, path, message) => warnings.push(issue(envelope, code, path, message, 'catalog', 'warning'))
  lengthAdvice(envelope, schema, '', warn)
  pagesAdvice(document, warn)
  validateSheets(document, report)
  const registered = new Set()
  const imageSources = new Set()
  let embeddedImageBytes = 0
  function register(id, path) {
    const key = id.toLowerCase()
    if (registered.has(key)) report('semantic-invalid', path + '/id', 'Use an ID that is unique across dossier blocks and visuals, ignoring case.')
    registered.add(key)
  }
  function checkLinks(text, path) {
    if (text && hasNonHttpsLink(text)) report('semantic-invalid', path, 'Use an absolute HTTPS address without credentials in a text link.')
  }
  checkLinks(document.subject, documentPath + '/subject')
  for (const [block, path] of blocks(document)) {
    register(block.id, path)
    for (const field of ['body', 'recommendation', 'consequence']) checkLinks(block[field], path + '/' + field)
    if (block.kind === 'question' && !block.options.some(option => option.id === block.recommendedOptionId)) {
      report('semantic-invalid', path + '/recommendedOptionId', 'Name one of this question’s options as the recommendation.')
    }
  }
  for (const [visual, path] of visuals(document)) {
    register(visual.id, path)
    if (visual.kind === 'diagram') {
      const members = ['scene', 'phoneScene'].filter(member => visual[member])
      validateCollapsed(visual, members.map(member => validateSceneVisual(visual, path, report, member)), path, report)
    } else if (visual.component === 'DiagramView') {
      const zones = []
      for (const member of ['scene', 'phoneScene']) {
        if (!visual.data[member]) continue
        drawingSizeAdvice(visual, path, warn, member)
        zones.push(await validateDrawing(visual, path, report, member))
      }
      validateCollapsed(visual.data, zones, path + '/data', report)
    }
    else {
      const field = path + '/data/src'
      try {
        const source = await embedImage(visual.data.src, imageBaseDir, imageLimit)
        embeddedImageBytes += source.length
        if (embeddedImageBytes > envelopeLimit) {
          report('payload-too-large', '', `Reduce the envelope to fit the ${envelopeLimit}-byte JSON budget after embedding.`)
          return { result: result() }
        }
        visual.data.src = source
        if (imageSources.has(source)) warn('repeated-image', field, 'This image is already embedded elsewhere in the dossier.')
        imageSources.add(source)
      } catch (error) {
        report('invalid-image', field, error.message)
      }
    }
  }
  if (Buffer.byteLength(JSON.stringify(envelope)) > envelopeLimit) {
    report('payload-too-large', '', `Reduce the envelope to fit the ${envelopeLimit}-byte JSON budget after embedding.`)
  }
  return { result: result(), envelope }
}

export async function check(input, options) {
  return (await prepare(input, options)).result
}
