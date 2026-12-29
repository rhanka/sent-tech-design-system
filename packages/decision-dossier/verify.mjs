import { dataTag, digest, formatVersion, manifestTag, metadata, nativeMount, pageBody, pageEnd, pageHead,
  pageLimit, pageStart, scriptEnd, scriptTag, settingValues, styleEnd, styleTag } from './page.mjs'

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
  if (fields.component !== metadata.component || !original.includes(nativeMount) || !source ||
      !script || !style || digest(script.data) !== metadata.scriptDigest || digest(style.data) !== metadata.styleDigest) {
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
  const title = payload.envelope.root.document?.title
  if (typeof title !== 'string' || !settings ||
      !Object.entries(settingValues).every(([key, values]) =>
        (key === 'readOnly' && settings[key] === undefined) || values.includes(settings[key])) ||
      original.slice(0, style.start) !== pageHead(title, settings) ||
      original.slice(style.end, source.start) !== pageBody || source.end !== script.start ||
      original.slice(script.end) !== pageEnd) {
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
