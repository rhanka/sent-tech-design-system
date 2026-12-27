import { build } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { readFileSync, writeFileSync, statSync, renameSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../..')
const ds = resolve(repo, 'packages/components-svelte/src/lib')
const chat = resolve(repo, '../header-mobile/packages/chat-ui/src')
const maquette = resolve(repo, '../../ds-lane/maquette')
const docs = resolve(repo, 'apps/docs/static')
const source = path => readFileSync(path, 'utf8')
const data = path => 'data:image/svg+xml;base64,' + Buffer.from(source(path)).toString('base64')
const asset = name => source(resolve(docs, 'chrome', name, 'logo.svg')).match(/<path [^>]+>/g)
function mark(name, i, size, color){
  const path = asset(name)[i].match(/ d="([^"]+)"/)[1]
  return 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><path d="${path}" fill="${color}"/></svg>`).toString('base64')
}
const definitions = {
  __MARK__: data(resolve(docs,'SENT-logo-squared.svg')),
  // Each SVG is an isolated image, so repeated gradient and mask IDs never share a document.
  __TOOLS__: [mark('anthropic',0,257,'#d97757'), mark('openai',0,24,'#2582db'),
    ...['muse','agy','vibe'].map(name=>data(resolve(maquette,'logos',name+'.svg')))],
}
const components = 'AgentRow Badge StatusDot PaneSign Drawer NavShell PanelSection PanelStack ScopePanel Input Switch OverflowMenu'.split(' ')
const result = await build({
  root: here, configFile:false, publicDir:false, envFile:false, logLevel:'error',
  plugins: [
    { name: 'local-components', enforce:'pre',
      resolveId(id) { if(id==='@sentropic/design-system-svelte') return '\0components' },
      load(id) { if(id==='\0components') return components.map(name => 'export {default as '+name+'} from "' + ds+'/'+name+'.svelte"').join('\n') }
    },
    svelte({configFile:false, compilerOptions:{dev:false}, onwarn(warn,handler){ if(warn.code==='compiler_error') handler(warn) }})
  ],
  define: Object.fromEntries(Object.entries(definitions).map(([k,v])=>[k,JSON.stringify(v)])),
  resolve: { alias:{
    '@ds':ds,'@chat':chat,
    '@sentropic/chat-ui/utils/model-selection':resolve(chat,'utils/model-selection.ts'),
    '@catalog':resolve(repo,'../header-mobile/packages/llm-mesh/src/catalog.ts')
  }, dedupe:['svelte'] },
  build: { write:false, target:'es2022', minify:true, cssMinify:true, cssCodeSplit:false,
    lib: {entry: resolve(here,'main.js'), formats:['iife'], name:'Demo'}, assetsInlineLimit:1000000 }
})
const files = [result].flat().flatMap(r=>r.output)
const script = files.find(f=>f.type==='chunk').code.replace(/<\/script/gi,'<\\/script')
const css = files.filter(f=>f.fileName.endsWith('.css')).map(f=>f.source).join('\n')
const font = readFileSync(resolve(maquette,'bar/inter-latin-wght-normal.woff2')).toString('base64')
const license = source(resolve(maquette,'bar/Inter-LICENSE.txt')).replaceAll('--','—')
const html = `<!doctype html><html lang="fr" data-st-theme="sent-tech" data-color-mode="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-src 'self' about:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>Remote · Pages — Maquette</title>
<!--${license}-->
<style id="skin">${css}</style></head><body><script id="runtime">
(async()=>{const font=new FontFace('Inter',Uint8Array.from(atob('${font}'),c=>c.charCodeAt(0)),{weight:'100 900'}); document.fonts.add(await font.load());${script}
})()
</script></body></html>`
if(Buffer.byteLength(html)>=3000000) throw Error('Output too large')
const output=resolve(maquette,process.argv.includes('cards')?'remote-cartes.html':'remote.next.html')
writeFileSync(output+'.tmp',html)
renameSync(output+'.tmp',output)
console.log(statSync(output).size,'bytes')
