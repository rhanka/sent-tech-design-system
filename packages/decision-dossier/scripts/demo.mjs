import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build as bundle } from 'vite'
import { build } from '../index.mjs'
import input from '../example/greenhouse.json' with { type: 'json' }

const [output] = process.argv.slice(2)
if (!output || process.argv.length !== 3) throw new Error('Supply the output filename for the hosted demo.')
const url = name => new URL('../demo/' + name, import.meta.url)
const [page, hostHtml, result] = await Promise.all([
  build(input, { locale: 'fr', imageBaseDir: fileURLToPath(new URL('../example/', import.meta.url)) }),
  readFile(url('host.html'), 'utf8'),
  bundle({
    configFile: false, envDir: false, publicDir: false, logLevel: 'warn',
    build: { write: false, lib: { entry: fileURLToPath(url('host.js')), name: 'DossierDemo', formats: ['iife'] } },
  }),
])
const code = result[0].output[0].code.replace(/<\/script/gi, '<\\/script')
const demo = page.replace('<body>\n', () => '<body>\n' + hostHtml)
  .replace(/<script id="dossier-manifest"[^]*?<\/script>\n/, () => '<script>' + code + '</script>\n')
await writeFile(output, demo)
