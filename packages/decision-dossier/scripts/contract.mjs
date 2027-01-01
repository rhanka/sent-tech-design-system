import { readFileSync } from 'node:fs'
import ts from 'typescript'

const canonicalSource = readFileSync(new URL('../../elements/src/generator/canonical.ts', import.meta.url), 'utf8')
const { stableStringify } = await import('data:text/javascript;base64,' + Buffer.from(ts.transpile(canonicalSource, { module: ts.ModuleKind.ESNext })).toString('base64'))

const standard = JSON.parse(readFileSync(new URL('../../elements/envelope.json', import.meta.url)))
const standardValidator = readFileSync(new URL('../../elements/src/validate/envelope.ts', import.meta.url), 'utf8')
const limitBytes = Number(/export const ENVELOPE_LIMIT_BYTES = (\d+);/.exec(standardValidator)[1])
const catalog = JSON.parse(readFileSync(new URL('../../elements/catalog.json', import.meta.url)))
const base = catalog.$id.replace('/v1/catalog.json', '/v2')
const semantic = JSON.parse(readFileSync(new URL('../dossier.document.json', import.meta.url)))
const ref = name => ({ $ref: '#/$defs/' + name })
const object = (properties, required, description) => ({
  type: 'object', properties, required, unevaluatedProperties: false, description,
})
const text = (maxLength, description) => ({ type: 'string', minLength: 1, 'x-advice-maxLength': maxLength, pattern: '\\S', description })
const list = (name, maxItems, minItems = 0) => ({ type: 'array', items: ref(name), minItems, maxItems })
const drawingItems = (name, maxItems, advice, minItems) => ({
  ...list(name, maxItems, minItems), 'x-advice-maxItems': advice,
})
const component = object({
  ...standard.properties.root.properties, component: { const: 'DecisionDossier' }, document: ref('document'),
}, [...standard.properties.root.required, 'document'], 'A2UI v0.9.1 DecisionDossier component object.')
component['x-sentropic'] = { contract: '2.0', engine: 'core', events: ['propose', 'comment'] }

export const schema = {
  ...standard,
  $id: base + '/components/DecisionDossier.json',
  title: 'Native DecisionDossier render envelope',
  description: 'Sentropic JSON render envelope with the native dossier document.',
  properties: {
    ...standard.properties,
    catalogId: { const: base + '/catalog.json', description: 'Defaults to this renderer’s catalogue.' },
    contract: { const: component['x-sentropic'].contract },
    mode: { const: 'snapshot', description: 'Snapshot is the default.' },
    root: ref('component'),
  },
  'x-sentropic': { limitBytes },
  $defs: {
    ...semantic.$defs,
    component,
    componentVisual: {
      ...semantic.$defs.componentVisual,
      if: { properties: { component: { const: 'DiagramView' } }, required: ['component'] },
      then: ref('drawing'), else: ref('image'),
    },
    drawing: {
      properties: { component: { const: 'DiagramView' }, data: ref('drawingData') },
      description: 'Foldable native diagram.',
    },
    image: {
      properties: { component: { const: 'Image' }, data: ref('imageData') },
      description: 'Raster image embedded by build.',
    },
    imageData: object({
      title: text(120), alt: text(400),
      src: { type: 'string', minLength: 1, pattern: '\\S',
        'x-sentropic': { maxBytes: Math.floor(limitBytes / 4) * 3 },
        description: 'Relative image file path or padded base64 raster data URL. PNG, JPEG, GIF, WebP and AVIF are supported. Image bytes must match the extension or declared media type.' },
      width: { type: 'integer', minimum: 1, maximum: 4096 },
      height: { type: 'integer', minimum: 1, maximum: 4096 },
    }, ['src', 'alt']),
    drawingData: object({
      collapsed: semantic.$defs.diagram.properties.collapsed,
      notation: { enum: ['simple', 'archimate', 'atlas'] },
      layout: { enum: ['workflow', 'architecture'] },
      scene: ref('scene'), phoneScene: { ...ref('scene'), description: 'Optional scene for viewports up to 600 CSS pixels.' }, title: text(120), textAlternative: text(1600),
    }, ['notation', 'layout', 'scene', 'title', 'textAlternative']),
    scene: {
      ...object({ cards: drawingItems('card', 240, 40, 1), links: drawingItems('link', 200, 80, 0) }, ['cards', 'links'],
        'Parent references must be acyclic. A parent with children can be folded.'),
      'x-sentropic': { maxCardWidth: 285, maxCardHeight: 124, maxTitleSize: 20 },
    },
    card: object({
      id: ref('id'), type: text(48), title: text(96), kicker: text(36), subtitle: text(96), body: text(180),
      detail: text(160), footer: text(80), container: { type: 'boolean' }, parent: ref('id'),
    }, ['id', 'type', 'title']),
    link: object({
      id: ref('id'), type: text(48), from: ref('id'), to: ref('id'),
      label: { ...text(48), 'x-advice-maxWords': 3, description: 'Use a short label for the arrow.' },
    }, ['id', 'type', 'from', 'to', 'label']),
  },
}

function describe(field) {
  const type = field.$ref ? '[`' + field.$ref.split('/').at(-1) + '`](#' + field.$ref.split('/').at(-1).toLowerCase() + ')' : field.type ?? ''
  return [
    type, field.items && describe(field.items), field.const !== undefined && '`' + field.const + '`',
    field.enum?.map(value => '`' + value + '`').join(', '),
    field.minItems !== undefined && (field.maxItems === undefined ? `at least ${field.minItems} items` : `${field.minItems}–${field.maxItems} items`),
    field['x-advice-maxItems'] && `warns above ${field['x-advice-maxItems']} items`,
    field['x-sentropic']?.maxBytes && `up to ${field['x-sentropic'].maxBytes} image bytes`,
    field.maxLength !== undefined && `up to ${field.maxLength} characters`,
    field['x-advice-maxLength'] && `aim for at most ${field['x-advice-maxLength']} characters`,
    field['x-advice-maxWords'] && `aim for one to ${field['x-advice-maxWords']} words`,
    field.minimum !== undefined && `${field.minimum}–${field.maximum}`,
    field.description,
  ].filter(Boolean).join('. ')
}

export function contractFiles() {
  const geometry = schema.$defs.scene['x-sentropic']
  const sections = [
    '# Decision dossier field reference',
    'Generated from the contract schema. See [the JSON Schema](DecisionDossier.v2.json) for machine validation.',
    `Envelope size limit is ${limitBytes} UTF-8 bytes. In DiagramView, leaf cards fit within ${geometry.maxCardWidth} × ${geometry.maxCardHeight} CSS pixels at 100% and diagram titles use at most ${geometry.maxTitleSize} CSS pixels.`,
  ]
  for (const [name, definition] of [['envelope', schema], ...Object.entries(schema.$defs)]) {
    const rows = [`## ${name}`, definition.description].filter(Boolean)
    if (definition.properties) {
      rows.push('', '| Field | Required | Value |', '| --- | --- | --- |')
      for (const [key, field] of Object.entries(definition.properties)) {
        rows.push(`| \`${key}\` | ${definition.required?.includes(key) ? 'Yes' : 'No'} | ${describe(field)} |`)
      }
    } else rows.push(describe(definition))
    if (definition.then) rows.push(describe(definition.then) + ' or ' + describe(definition.else))
    sections.push(rows.join('\n'))
  }
  return {
    'DecisionDossier.v2.json': Buffer.from(stableStringify(schema)),
    'FIELDS.md': Buffer.from(sections.join('\n\n') + '\n'),
  }
}
