import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import metadata from './dist/renderer-meta.json' with { type: 'json' }

export { metadata }
export const formatVersion = '2.0'
export const pageLimit = 3_000_000
export const pageStart = '<!doctype html>\n<!-- Sentropic DecisionDossier -->\n'
export const pageEnd = '</body>\n</html>\n'
export const manifestTag = '<script id="dossier-manifest" type="application/json">'
export const dataTag = '<script id="dossier-data" type="application/json">'
export const interactionsTag = '<script id="dossier-interactions" type="application/octet-stream">'
export const scriptTag = '<script id="dossier-renderer">'
export const styleTag = '<style id="dossier-style">'
export const scriptEnd = '</script>\n'
export const styleEnd = '</style>\n'
export const nativeMount = '<div id="dossier" data-component="DecisionDossier">'
export const nativeMountEnd = '</div>\n'
export const digest = value => createHash('sha256').update(value).digest('hex')
export function digestInteractions(encoded, maxOutputLength = metadata.interactionsSize) {
  const packed = Buffer.from(encoded, 'base64')
  if (packed.toString('base64') !== encoded) throw new Error('Invalid interaction encoding.')
  return digest(gunzipSync(packed, { maxOutputLength }))
}
export const jsonForHtml = value => JSON.stringify(value).replaceAll('<', '\\u003c')

export const defaultSettings = { locale: 'en', colorScheme: 'system', theme: 'sent-tech' }
export const settingValues = { locale: ['en', 'fr'], colorScheme: ['system', 'light', 'dark'], theme: ['sent-tech'], readOnly: [false, true] }
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; worker-src blob:; base-uri 'none'; form-action 'none'"

export function pageHead(title, settings, declaration = '') {
  const escaped = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const mode = settings.colorScheme === 'system' ? '' : ` data-color-mode="${settings.colorScheme}"`
  return pageStart +
    `<html lang="${settings.locale}" data-st-theme="${settings.theme}"${mode}>\n<head>\n` +
    '<meta charset="utf-8">\n' + declaration + '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    `<meta http-equiv="Content-Security-Policy" content="${policy}">\n` +
    `<title>${escaped}</title>\n<link rel="icon" href="data:,">\n`
}

export const pageBody = '</head>\n<body>\n' + nativeMount
