import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { gzip } from 'pako'
import { build } from 'vite'
import Ajv from 'ajv/dist/2020.js'
import standalone from 'ajv/dist/standalone/index.js'
import ucs2length from 'ajv/dist/runtime/ucs2length.js'
import { contractFiles, schema } from './contract.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root)
const packages = dirname(root)
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const workspace = new Map()
for (const item of readdirSync(packages, { withFileTypes: true })) {
  const path = join(packages, item.name)
  const manifestFile = join(path, 'package.json')
  if (!item.isDirectory() || !existsSync(manifestFile)) continue
  const manifest = readJson(manifestFile)
  workspace.set(manifest.name, { path, manifest })
}

const versions = new Map()
// Resolve workspace imports to this checkout's source, even when node_modules is shared.
function workspaceSources() {
  return {
    name: 'dossier-workspace-sources',
    enforce: 'pre',
    resolveId(id) {
      const [, name, subpath] = /^(@sentropic\/[^/]+)(\/.*)?$/.exec(id) ?? []
      const entry = workspace.get(name)
      if (!entry) return
      const { manifest, path } = entry
      const key = subpath ? '.' + subpath : '.'
      const mapping = manifest.exports?.[key]
      let target = typeof mapping === 'string' ? mapping : mapping?.svelte ?? mapping?.import ?? mapping?.default
      if (!target && subpath?.endsWith('.svelte') && manifest.exports?.['./*.svelte']) {
        target = `./dist${subpath}`
      }
      if (!target && !subpath) target = manifest.main
      if (!target) this.error(`No workspace export for ${id}`)
      let file = resolve(path, target)
      if (target.startsWith('./dist/')) {
        const source = path.endsWith('/components-svelte') ? 'src/lib' : 'src'
        file = join(path, source, target.slice('./dist/'.length))
        if (!existsSync(file) && file.endsWith('.js')) file = file.slice(0, -3) + '.ts'
      }
      if (!existsSync(file)) this.error(`No workspace source for ${id}: ${file}`)
      versions.set(name, manifest.version)
      return file
    },
  }
}

const nativeRegistry = {
  name: 'dossier-native-visuals',
  enforce: 'pre',
  resolveId(id, importer) {
    if (id === './DecisionDossierText.svelte' && /\/DecisionDossier(?:Block)?\.svelte$/.test(importer ?? '')) {
      return join(root, 'renderer/Text.svelte')
    }
    if (id === './DecisionDossierRegistry.js' && importer?.endsWith('/DecisionDossier.svelte')) {
      return join(root, 'renderer/visual-registry.js')
    }
  },
}

const inlineSceneWorker = {
  name: 'dossier-inline-scene-worker',
  enforce: 'pre',
  transform(source, id) {
    if (!id.endsWith('/DiagramSceneFigure.svelte')) return
    const worker = 'new Worker(new URL("./diagramLayout.worker.js", import.meta.url), { type: "module" })'
    if (!source.includes(worker)) this.error('Check the scene layout worker constructor.')
    return source.replace('<script>', '<script>import LayoutWorker from "./diagramLayout.worker.ts?worker&inline";')
      .replace(worker, 'new LayoutWorker()')
  },
}

async function bundle(entry, format, plugins, platform) {
  const result = await build({
    root, configFile: false, envDir: false, publicDir: false,
    cacheDir: join(root, '../../tmp/decision-dossier/vite'),
    logLevel: 'warn',
    plugins,
    ssr: { noExternal: true },
    worker: { plugins: () => [workspaceSources()] },
    build: {
      target: platform === 'node' ? 'node22' : 'es2022',
      ssr: platform === 'node',
      minify: true, write: false, reportCompressedSize: false, assetsInlineLimit: Infinity,
      lib: { entry: join(root, 'renderer', entry), name: 'SentropicDecisionDossier', formats: [format] },
      rolldownOptions: {
        platform,
        // Module region comments can include the path to a shared node_modules.
        ...(entry === 'static.js' && { experimental: { attachDebugInfo: 'none' } }),
        output: {
          codeSplitting: false,
          // Preserve module initialization order when the browser's eager
          // imports and lazy diagram features share the same single chunk.
          ...(platform === 'browser' && { strictExecutionOrder: true }),
        },
      },
    },
  })
  return (Array.isArray(result) ? result : [result]).flatMap(output => output.output)
}

const ajv = new Ajv({ allErrors: true, strictSchema: false, strictTypes: false, code: { source: true, esm: true } })
const validationCode = standalone(ajv, ajv.compile(schema))
  .replace('require("ajv/dist/runtime/ucs2length").default', '(' + ucs2length.default.toString() + ')')
// Build both renderers against this schema before dist/structure.mjs is written.
const compiledSchema = {
  name: 'dossier-compiled-schema',
  resolveId(id) {
    if (id === './dist/structure.mjs') return '\0dossier:validate-schema'
  },
  load(id) {
    if (id === '\0dossier:validate-schema') {
      return validationCode
    }
  },
}
const svelteCompiler = () => svelte({
  configFile: false,
  // Client and server scopes use the component basename and CSS on every checkout.
  compilerOptions: { cssHash: ({ filename, css, hash }) => 'svelte-' + hash(win32.basename(filename ?? '') + '\n' + css) },
})
const browser = await bundle('main.js', 'iife',
  [workspaceSources(), nativeRegistry, inlineSceneWorker, compiledSchema, svelteCompiler()], 'browser')
const script = browser.find(file => file.type === 'chunk')
const style = browser.find(file => file.type === 'asset' && file.fileName.endsWith('.css'))
if (browser.length !== 2 || !script || script.imports.length || script.dynamicImports.some(file => file !== script.fileName) || typeof style?.source !== 'string') {
  throw new Error('Expected one self-contained browser script and stylesheet.')
}
const [server, ...serverAssets] = await bundle('static.js', 'es',
  [workspaceSources(), nativeRegistry, compiledSchema, svelteCompiler()], 'node')
if (serverAssets.some(file => file.type !== 'asset' || !file.fileName.endsWith('.css')) ||
    server.type !== 'chunk' || server.imports.some(file => !file.startsWith('node:')) ||
    server.dynamicImports.some(file => file !== server.fileName && !file.startsWith('node:'))) {
  throw new Error('Expected one self-contained server renderer. ' +
    JSON.stringify([server.fileName, server.imports, server.dynamicImports, serverAssets.map(file => file.fileName)]))
}
const [validator, ...other] = await bundle('validation.js', 'es', [workspaceSources()], 'node')
if (other.length || validator.type !== 'chunk' || validator.imports.some(file => !file.startsWith('node:')) || validator.dynamicImports.some(file => file !== validator.fileName)) {
  throw new Error('Expected a self-contained dossier validator.')
}

const escapeEndTag = (text, tag) => text.replace(new RegExp('</' + tag, 'gi'), match => '<\\/' + match.slice(2))
const scriptText = readFileSync(join(root, 'renderer/bootstrap.js'), 'utf8')
const interactionBytes = Buffer.from(script.code)
const styleText = escapeEndTag(style.source, 'style')
const digest = data => createHash('sha256').update(data).digest('hex')
const rendererFile = 'dist/renderer.json.gz'
const renderer = { script: scriptText, style: styleText }
// Pin the encoder and clear the gzip timestamp for both layers of the artifact.
const compress = bytes => Buffer.from(gzip(bytes, { level: 9, header: { time: 0, os: 3 } }))

function hasCurrentRenderer() {
  try {
    const { interactions, ...shell } = JSON.parse(gunzipSync(readFileSync(join(root, rendererFile))))
    const packed = Buffer.from(interactions, 'base64')
    return JSON.stringify(shell) === JSON.stringify(renderer) &&
      packed.toString('base64') === interactions &&
      interactionBytes.equals(gunzipSync(packed, { maxOutputLength: interactionBytes.length }))
  } catch {
    return false
  }
}

const metadata = {
  component: 'DecisionDossier',
  moduleVersion: readJson(join(root, 'package.json')).version,
  dsVersions: Object.fromEntries([...versions].sort(([left], [right]) => left.localeCompare(right, 'en'))),
  scriptDigest: digest(scriptText),
  styleDigest: digest(styleText),
  interactionsDigest: digest(interactionBytes),
  interactionsSize: interactionBytes.length,
}
const files = {
  'dist/static.mjs': Buffer.from(server.code),
  'dist/structure.mjs': Buffer.from(validationCode),
  'dist/validation.mjs': Buffer.from(validator.code),
  'dist/renderer-meta.json': Buffer.from(JSON.stringify(metadata, null, 2) + '\n'),
  ...contractFiles(),
}
if (process.argv.includes('--check')) {
  const stale = Object.keys(files).filter(name => {
    const file = join(root, name)
    return !existsSync(file) || !files[name].equals(readFileSync(file))
  })
  if (!hasCurrentRenderer()) stale.unshift(rendererFile)
  for (const name of stale) {
    console.error(`${name} is stale. Run npm run build --workspace @sentropic/decision-dossier.`)
  }
  if (stale.length) process.exitCode = 1
} else {
  const interactions = compress(interactionBytes).toString('base64')
  files[rendererFile] = compress(Buffer.from(JSON.stringify({ ...renderer, interactions })))
  for (const [name, bytes] of Object.entries(files)) {
    const file = join(root, name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, bytes)
  }
}
