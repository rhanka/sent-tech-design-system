import { readFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { check, prepare, visuals } from './check.mjs'
import { dataTag, defaultSettings, digest, digestInteractions, formatVersion, interactionsTag, jsonForHtml, manifestTag, metadata, nativeMountEnd,
  pageBody, pageEnd, pageHead, pageLimit, scriptEnd, scriptTag, settingValues, styleEnd, styleTag } from './page.mjs'
import schema from './DecisionDossier.v2.json' with { type: 'json' }
import { renderPage } from './dist/static.mjs'
import { verify } from './verify.mjs'
import { declarationMeta } from './declaration.mjs'

export { check, schema, verify }

let renderer

export class DossierError extends Error {
  constructor(result) {
    super(result.refusals[0].message)
    this.name = 'DossierError'
    this.result = result
  }
}

function settingsFor(options) {
  const settings = { ...defaultSettings }
  for (const [key, value] of Object.entries(options)) {
    if (!Object.hasOwn(settingValues, key) || !settingValues[key].includes(value)) {
      throw new TypeError(`Invalid build option ${key}.`)
    }
    settings[key] = value
  }
  return settings
}

function readRenderer() {
  const packed = readFileSync(new URL('./dist/renderer.json.gz', import.meta.url))
  const bundle = JSON.parse(gunzipSync(packed, { maxOutputLength: pageLimit }))
  if (metadata.scriptDigest !== digest(bundle.script) || metadata.styleDigest !== digest(bundle.style) ||
      metadata.interactionsDigest !== digestInteractions(bundle.interactions)) {
    throw new Error('The installed renderer has changed. Reinstall the decision-dossier package.')
  }
  return bundle
}

export async function build(input, options = {}) {
  return (await buildResult(input, options)).html
}

export async function buildResult(input, options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Provide build options as an object.')
  const { imageBaseDir, ...displayOptions } = options
  const settings = settingsFor(displayOptions)
  const { result, envelope } = await prepare(input, { imageBaseDir })
  if (!result.ok) throw new DossierError(result)
  renderer ??= readRenderer()
  const { markup, problems, folds } = renderPage(envelope, settings)
  if (problems.length) {
    const paths = new Map(Array.from(visuals(envelope.root.document), ([visual, path]) => [visual.id, path]))
    const refusals = problems.map(({ id, variant, message }) => ({
      code: 'drawing-geometry', path: paths.get(id), severity: 'error', source: 'diagram-core',
      message: `Correct drawing ${id} (${variant}). ${message}`, detail: { blockId: id },
    }))
    throw new DossierError({ ...result, ok: false, refusals })
  }
  const document = envelope.root.document
  // Stored fold states only save time: a page too large with them is built without.
  const packed = Object.fromEntries(Object.entries(folds).map(([prefix, states]) =>
    [prefix, gzipSync(JSON.stringify(states), { level: 9 }).toString('base64')]))
  const page = data => pageHead(document.title, settings, declarationMeta(document)) +
    styleTag + renderer.style + styleEnd + pageBody + markup + nativeMountEnd +
    dataTag + jsonForHtml(data) + scriptEnd + interactionsTag + renderer.interactions + scriptEnd + scriptTag + renderer.script + scriptEnd
  const full = page({ envelope, settings, folds: packed })
  // The manifest takes the last thousand bytes.
  const fullSize = Buffer.byteLength(full)
  const omitFolds = fullSize >= pageLimit - 1000 && Object.keys(packed).length > 0
  const html = omitFolds ? page({ envelope, settings }) : full
  if (omitFolds) {
    result.warnings.push({
      code: 'fold-states-omitted', path: '/root/document', severity: 'warning', source: 'host',
      message: `Omitted stored fold states because the page would reach ${fullSize} bytes before the manifest (page limit ${pageLimit} bytes). Folds may take longer.`,
      detail: { blockId: 'document' },
    })
  }
  const manifest = {
    formatVersion, moduleVersion: metadata.moduleVersion, dsVersions: metadata.dsVersions,
    component: metadata.component, contentDigest: digest(html + pageEnd), sourceDigest: digest(JSON.stringify(envelope)),
  }
  const output = html + manifestTag + jsonForHtml(manifest) + scriptEnd + pageEnd
  const verification = verify(output)
  if (!verification.ok) throw new DossierError({ ...verification, warnings: result.warnings })
  return { html: output, warnings: result.warnings }
}
