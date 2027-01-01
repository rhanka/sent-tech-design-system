import { dataTag, digest, digestInteractions, formatVersion, interactionsTag, manifestTag, metadata, nativeMount, nativeMountEnd, pageBody, pageEnd, pageHead,
  pageLimit, pageStart, scriptEnd, scriptTag, settingValues, styleEnd, styleTag } from './page.mjs'
import { declarationMeta } from './declaration.mjs'

// The original 2.0.0 browser-only build had the same manifest version.
const legacyRenderer = {
  scriptDigest: 'd5c95a5d1d7a68fd13f31da08590cf5222a361f9b6ff5baab562f72bc9365711',
  styleDigest: 'f594f59afd124cf1afab0cad8cb316f91b52ffc1589ec6a893436a5551f711ee',
}

// Earlier static bundles also used module version 2.0.0.
const previousStaticRenderers = [{
  scriptDigest: 'b65ef366ff1ac382520ee0d5fefab5e9a4c14b97329ddd0add0edf098d5c54dc',
  styleDigest: '7fc313c8128e6d9a30f1b391f965592cc614d270142c8e252ea216cbc203539f',
  interactionsDigest: '01326b81ddaadbeac813f0697336a2027fc022547577a64b75d8ef4345c43a35',
}, {
  scriptDigest: 'b65ef366ff1ac382520ee0d5fefab5e9a4c14b97329ddd0add0edf098d5c54dc',
  styleDigest: '41371efdac346dd5b3a9180fb32a7393f4b5dbe3a2e5fc6e5386d362062ea340',
  interactionsDigest: '3bbe0b19bdf7cd833e676ee3f2da1ee39ca0c8679d519086362336d746cd3349',
}, {
  scriptDigest: 'b65ef366ff1ac382520ee0d5fefab5e9a4c14b97329ddd0add0edf098d5c54dc',
  styleDigest: '2851ab0f0c9ceddf38e67f386e85270f8efab3f468967602d36f36cc0f1fcfaa',
  unpackedInteractionsDigest: '73218e60991be21aced56564a77e69a8caf9dd7f50fde5ab0ae4cddd2938e7a9',
  interactionsSize: 1326819,
}, {
  scriptDigest: 'b65ef366ff1ac382520ee0d5fefab5e9a4c14b97329ddd0add0edf098d5c54dc',
  styleDigest: '946cb7a5ed5748805f2b23a99b395952b1db9e0293ae70d734e72ae823641fdd',
  unpackedInteractionsDigest: '2d8983ee83c7e6a5bf4300d4578d3de2b72a304df6f1e21eca29e6039819bf60',
  interactionsSize: 1411822,
  declared: true,
}]

function hasCurrentInteractions(interactions) {
  try {
    return digestInteractions(interactions) === metadata.interactionsDigest
  } catch {
    return false
  }
}

function refuse(code, message) {
  return { ok: false, refusals: [{ code, path: '', message, severity: 'error', source: 'host', detail: { blockId: 'page' } }], warnings: [] }
}

function segment(html, opening, closing) {
  const start = html.indexOf(opening)
  const end = html.indexOf(closing, start + opening.length)
  if (start === -1 || end === -1) return null
  return { start, end: end + closing.length, data: html.slice(start + opening.length, end) }
}

export function verify(input) {
  if (typeof input !== 'string' && !(input instanceof Uint8Array)) {
    return refuse('invalid-page', 'Provide the HTML page as text or bytes.')
  }
  const bytes = typeof input === 'string' ? Buffer.byteLength(input) : input.byteLength
  if (bytes > pageLimit) return refuse('page-too-large', `Use a page up to ${pageLimit} bytes.`)
  let html
  try {
    html = typeof input === 'string' ? input : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input)
  } catch {
    return refuse('content-digest-mismatch', 'Use the original UTF-8 page produced by build.')
  }
  if (!html.startsWith(pageStart)) {
    if (html.includes(manifestTag) || html.includes(nativeMount)) {
      return refuse('content-digest-mismatch', 'Restore the original page header.')
    }
    return refuse(pageStart.startsWith(html) && html !== '' ? 'truncated-page' : 'foreign-page',
      'Provide the complete HTML page produced by decision-dossier build.')
  }
  if (!html.endsWith(pageEnd)) {
    if (html.includes('</html>')) return refuse('content-digest-mismatch', 'Restore the original page ending.')
    return refuse('truncated-page', 'Use the complete page produced by build.')
  }
  const manifest = segment(html, manifestTag, scriptEnd)
  if (!manifest) return refuse('missing-manifest', 'Rebuild this dossier to restore its manifest.')
  if (html.indexOf(manifestTag, manifest.start + manifestTag.length) !== -1) {
    return refuse('duplicate-manifest', 'Rebuild this dossier with one manifest.')
  }
  if (manifest.end !== html.length - pageEnd.length) {
    return refuse('invalid-manifest', 'Rebuild this dossier to restore the manifest at the end of the page.')
  }
  let fields
  try {
    fields = JSON.parse(manifest.data)
  } catch {
    return refuse('invalid-manifest', 'Rebuild this dossier to restore a valid manifest.')
  }
  if (!fields || typeof fields !== 'object' || typeof fields.formatVersion !== 'string') {
    return refuse('invalid-manifest', 'Rebuild this dossier to restore the manifest fields.')
  }
  if (fields.formatVersion !== formatVersion) {
    return refuse('unsupported-format-version', `Use a verifier that supports dossier format ${JSON.stringify(fields.formatVersion)}.`)
  }
  const names = Object.keys(metadata.dsVersions)
  if (fields.moduleVersion !== metadata.moduleVersion ||
      Object.keys(fields.dsVersions ?? {}).length !== names.length ||
      names.some(name => fields.dsVersions[name] !== metadata.dsVersions[name])) {
    return refuse('unsupported-renderer-version', 'Use the verifier from the module release that built this page.')
  }
  const original = html.slice(0, manifest.start) + html.slice(manifest.end)
  if (fields.contentDigest !== digest(original)) {
    return refuse('content-digest-mismatch', 'Use the original page produced by build.')
  }

  const script = segment(original, scriptTag, scriptEnd)
  const style = segment(original, styleTag, styleEnd)
  const source = segment(original, dataTag, scriptEnd)
  const interactions = segment(original, interactionsTag, scriptEnd)
  const legacy = interactions === null
  const scriptDigest = script && digest(script.data)
  const styleDigest = style && digest(style.data)
  const currentRenderer = !legacy && scriptDigest === metadata.scriptDigest && styleDigest === metadata.styleDigest &&
    hasCurrentInteractions(interactions.data)
  const previousRenderers = legacy ? [legacyRenderer] : previousStaticRenderers
  const encodedDigest = !currentRenderer && interactions ? digest(interactions.data) : undefined
  const previousRenderer = currentRenderer ? undefined : previousRenderers.find(renderer => {
    if (scriptDigest !== renderer.scriptDigest || styleDigest !== renderer.styleDigest) return false
    if (!renderer.unpackedInteractionsDigest) return encodedDigest === renderer.interactionsDigest
    try {
      return digestInteractions(interactions.data, renderer.interactionsSize) === renderer.unpackedInteractionsDigest
    } catch {
      return false
    }
  })
  if (fields.component !== metadata.component || !original.includes(nativeMount) || !source ||
      !(currentRenderer || previousRenderer)) {
    return refuse('native-renderer-required', 'Rebuild with the native DecisionDossier renderer.')
  }
  let payload
  try {
    payload = JSON.parse(source.data)
    if (payload.envelope.root.component !== metadata.component || payload.envelope.contract !== formatVersion ||
        fields.sourceDigest !== digest(JSON.stringify(payload.envelope))) throw new Error()
  } catch {
    return refuse('source-digest-mismatch', 'Rebuild the HTML from its original DecisionDossier envelope.')
  }
  const { settings } = payload
  const document = payload.envelope.root.document
  const title = document?.title
  let declaration
  try {
    declaration = currentRenderer || previousRenderer.declared ? declarationMeta(document) : ''
  } catch {
    return refuse('source-digest-mismatch', 'Rebuild the HTML from its original DecisionDossier envelope.')
  }
  const bodyMatches = legacy
    ? original.slice(style.end, source.start) === pageBody + nativeMountEnd && source.end === script.start
    : original.slice(style.end, style.end + pageBody.length) === pageBody &&
      source.start > style.end + pageBody.length + nativeMountEnd.length &&
      original.slice(source.start - nativeMountEnd.length, source.start) === nativeMountEnd &&
      source.end === interactions.start && interactions.end === script.start
  if (typeof title !== 'string' || !settings ||
      !Object.entries(settingValues).every(([key, values]) =>
        (key === 'readOnly' && settings[key] === undefined) || values.includes(settings[key])) ||
      original.slice(0, style.start) !== pageHead(title, settings, declaration) ||
      !bodyMatches || original.slice(script.end) !== pageEnd) {
    return refuse('native-renderer-required', 'Rebuild with the original native DecisionDossier page structure.')
  }
  // The manifest itself is outside the content digest. Require its exact build encoding.
  const expected = JSON.stringify({
    formatVersion, moduleVersion: metadata.moduleVersion, dsVersions: metadata.dsVersions,
    component: metadata.component, contentDigest: fields.contentDigest, sourceDigest: fields.sourceDigest,
  })
  if (manifest.data !== expected) return refuse('invalid-manifest', 'Rebuild this dossier to restore the original manifest encoding.')
  return { ok: true, refusals: [], warnings: [], manifest: fields }
}
