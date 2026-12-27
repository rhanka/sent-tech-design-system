import { chromium } from 'playwright-core'
import { build } from 'vite'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, dirname } from 'node:path'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../ds-lane/maquette')
const source = resolve(root, process.argv.includes('final') ? 'remote.html' : process.argv.includes('cards') ? 'remote-cartes.html' : 'remote.next.html')
const file = pathToFileURL(source).href
const captures = resolve(root, 'captures-2', process.argv.includes('cards') ? 'cartes' : '.')
mkdirSync(captures,{recursive:true})
// Read the reference independently of the preview's model filtering and sort.
const catalogue = await build({
  configFile:false, envFile:false, publicDir:false, logLevel:'error',
  build: {write:false, lib:{entry:resolve(root,'../../worktrees/header-mobile/packages/llm-mesh/src/catalog.ts'),formats:['es']}}
})
const code = [catalogue].flat()[0].output.find(file=>file.type==='chunk').code
const {listModelProfilesByProvider} = await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const input=readFileSync(source)
const sha256=createHash('sha256').update(input).digest('hex')
const evidence=resolve(captures,'gestures.json')
const report = process.argv.includes('resume') ? JSON.parse(readFileSync(evidence,'utf8'))
  : { file: source, bytes: input.length, sha256, cases: [], errors: [], network: [] }
assert.equal(report.file,source)
assert.equal(report.sha256,sha256)
const browser = await chromium.launch({ headless: true, args: ['--disable-background-networking'] })
const forbidden = /attendue|bloquante|claude|\bmuse\b|codex|openai|\bvibe\b|\bagy\b|gemini|anthropic|terminal|affichage mobile|atelier interface/i

async function play(width, height, mode) {
  const phone = width < 768
  const tag = (phone ? (width===360?'phone360-':'phone-') : 'desktop-') + mode
  const result = { tag, width, height, gestures: [], captures: [] }
  report.cases.push(result)
  const context = await browser.newContext({
    viewport: {width, height}, hasTouch: phone, deviceScaleFactor: 1,
    reducedMotion: 'reduce', offline: true, locale: 'fr-CA', serviceWorkers: 'block',
    permissions:['clipboard-read','clipboard-write']
  })
  const page = await context.newPage()
  page.setDefaultTimeout(2600)
  const error = msg => { console.error(tag,msg); report.errors.push({tag,msg}) }
  page.on('pageerror', e => error(e.message))
  page.on('console', m => { if (['error','warning'].includes(m.type())) error(m.type()+' '+m.text().slice(0,320)) })
  context.on('request', q => { if (q.url() !== file) report.network.push(q.url().slice(0,150)) })
  page.on('websocket', ws => report.network.push(ws.url()))
  await context.route(/^https?:/, r => r.abort())
  const frame = page.frameLocator('iframe')
  const l = selector => frame.locator(selector)
  const role = (what,name) => frame.getByRole(what,{name,exact:true})
  const use = el => phone ? el.tap() : el.click()
  const click = selector => use(l(selector))
  const button = name => use(role('button',name))
  const item = name => use(role('menuitem',name))
  const present = selector => l(selector).waitFor({state:'visible'})
  const absent = selector => l(selector).waitFor({state:'hidden'})
  const text = selector => l(selector).innerText()
  const attr = (selector,name) => l(selector).getAttribute(name)
  const type = async (selector, value) => l(selector).fill(value)
  const mark = async msg => {
    assert.doesNotMatch(await text('body'), forbidden)
    assert.equal(await l('html').evaluate(el=>el.scrollWidth-el.clientWidth),0)
    assert.deepEqual(report.errors,[])
    assert.deepEqual(report.network,[])
    result.gestures.push(msg)
    console.log(tag, msg)
  }
  const shot = async name => {
    const path = resolve(captures,name+'-'+tag+'.png')
    await page.mouse.move(0,0)
    const box = await page.locator('iframe').boundingBox()
    const clip = {x: Math.round(box.x), y: Math.round(box.y), width, height}
    const png = await page.screenshot({path, clip, animations:'disabled'})
    assert.equal(png.readUInt32BE(16),width)
    assert.equal(png.readUInt32BE(20),height)
    result.captures.push(name)
  }
  const expandControls = async () => {
    if (phone && !await page.locator('.choices').isVisible()) await use(page.locator('aside > button'))
  }
  const tab = async name => {
    await expandControls()
    await use(page.getByRole('tab',{name,exact:true}))
  }
  const site = () => click('.st-appChrome__burgerTrigger')
  const closeSite = () => click('.st-drawer__close')
  const account = () => phone ? site() : click('.st-identityMenu__trigger')
  const portfolios='Portefeuilles et conversations', decisions='Décisions et suivi'
  const phoneAction='.st-appChrome__phoneActions .st-appChrome__service:first-child button'
  const menu = async () => {
    if (!await l('.paneTree').isVisible()) await button(portfolios)
    await present('.paneTree')
  }
  const treeMain = key => '[data-row="'+key+'"] > .line .st-agentRow__main'
  const group = key => '[data-row="'+key+'"] > .groupLine'
  const toggle = key => click(key==='ds' ? '[data-row="ds"] > .line .st-agentRow__toggle' : group(key)+' .disclose')
  const session = async key => {
    await menu()
    await click(treeMain(key))
    if (phone) await absent('.paneTree')
    await present('.column h1')
    assert.ok((await text('.column h1')).includes(' · '))
  }
  const locale = async (name, lang) => {
    if (phone) await site()
    else await click('.st-appChrome__localeWrap > button')
    await item(name)
    assert.equal(await attr('html','lang'),lang)
    if (phone) await closeSite()
  }
  const appearance = async value => {
    if (phone) {
      await site()
      const label = {light:'Clair',dark:'Sombre',auto:'Automatique'}[value]
      await item(label)
      const checks = l('.st-appChrome__drawer .st-menu__item[aria-current=true]')
      assert.equal(await checks.count(),2)
      assert.deepEqual(await checks.allInnerTexts(),[label,'Français'])
      assert.equal(await checks.locator('svg').count(),2)
      await closeSite()
    } else {
      const next = '.st-appChrome__utilityNav > button'
      for(let i=0;i<3 && await attr('html','data-color-mode')!==value;i++) await click(next)
    }
    assert.equal(await attr('html','data-color-mode'),value)
  }
  const drag = async (selector, dx, dy) => {
    const b = await l(selector).boundingBox()
    const x = b.x + b.width/2, y = b.y + b.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+dx,y+dy,{steps:5})
    await page.mouse.up()
  }
  const stop = '.chat-composer-stop-button'
  const draft = '.compose textarea'
  const send = '[data-testid="chat-composer-send-button"]'
  const started = () => present(stop)
  const finished = () => l(stop).waitFor({state:'hidden',timeout:6000})
  const actionLayout=async ()=>{
    const dimensions=await l('.st-chatRequest__actions').evaluate(row=>{
      const rect=row.getBoundingClientRect()
      const controls=[...row.querySelectorAll('button')].map(b=>b.getBoundingClientRect())
      return {width:rect.width, left:controls[0].left-rect.left, right:rect.right-controls.at(-1).right,
        rows:new Set(controls.map(r=>r.y)).size}
    })
    assert.equal(dimensions.rows,1)
    if(phone)assert.equal(dimensions.left,0)
    else assert.ok(Math.abs(dimensions.left-dimensions.right)<1)
    return dimensions
  }
  const receipt=async expected=>{
    await present('.st-chatRequest summary')
    const summary=l('.st-chatRequest__answer')
    assert.match(await summary.innerText(),expected)
    assert.ok((await summary.boundingBox()).height<=18)
    assert.ok((await l('.st-chatRequest').boundingBox()).height<=38)
    assert.equal(await l('.st-chatRequest details').getAttribute('open'),null)
  }
  try {
    await page.goto(file)
    await present('.st-appChrome')
    assert.equal(await attr('html','lang'),'fr')
    assert.equal(await attr('html','data-color-mode'),'light')
    assert.equal(await text('.st-appChrome__brandProduct'),'Remote')
    // Keep the real review controls available, with the exact requested product viewport.
    const barHeight = (await page.locator('aside').boundingBox()).height
    await page.setViewportSize({width,height:height+Math.ceil(barHeight)})
    assert.deepEqual(await l('html').evaluate(()=>[innerWidth,innerHeight]),[width,height])
    await appearance(mode)
    await shot('conversation')
    await click('.st-appChrome__brand')
    await present('.workspace')
    result.conversation=await l('.column').evaluate(root=>{
      const style = sel => getComputedStyle(root.querySelector(sel))
      const rgb = value => {
        const span = document.createElement('span')
        span.style.color = value
        root.append(span)
        const color = getComputedStyle(span).color
        span.remove()
        return color
      }
      return {
        heading:style('h1').fontSize,
        headingHeight:root.querySelector('h1').offsetHeight,
        cardBorder:style('.st-chatPermission').borderColor,
        neutral:rgb('var(--st-semantic-border-subtle)'),
        icon:style('.st-chatPermission__icon').color,
        gap:style('.st-chatThread__list').gap,
        padding:style('.st-chatThread').padding
      }
    })
    const info = result.conversation
    result.permissionActions=await actionLayout()
    assert.equal(info.cardBorder,info.neutral)
    assert.notEqual(info.icon,info.neutral)
    assert.deepEqual([info.gap, info.padding, info.headingHeight],['12px','12px',24])
    await type(draft,'Brouillon à conserver')
    await appearance('auto')
    await appearance(mode==='light'?'dark':'light')
    await appearance(mode)
    await locale('English','en')
    assert.match(await text('.column h1'),/Keyboard review/)
    assert.equal(await role('combobox','Reasoning').count(),1)
    assert.equal(await role('combobox','Model').count(),1)
    assert.equal(await l(draft).inputValue(),'Brouillon à conserver')
    await shot('english')
    await locale('Français','fr')
    await type(draft,'')
    await mark('Remote, FR/EN, clair, sombre, automatique et brouillon')
    const original=await text('.st-chatMessage--user .st-chatMessage__content')
    await button('Copier')
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),original)
    await button('Modifier')
    assert.equal(await l(draft).inputValue(),original)
    assert.ok(await l(draft).evaluate(el=>el===document.activeElement&&el.selectionStart===el.value.length))
    await type(draft,'')
    const model=l('#chat-model-selection'), reasoning=l('#chat-reasoning-selection')
    const options=sel=>sel.locator('option').evaluateAll(opts=>opts.map(o=>o.value))
    const checkRow=async ()=>{
      const controls=await l('.compose select,.compose button:not([disabled][hidden])').evaluateAll(els=>els.filter(e=>e.offsetWidth).map(el=>{
        const {y,right,width}=el.getBoundingClientRect()
        return {y,right,width}
      }))
      assert.ok(controls.length>=2&&controls.every(c=>c.y===controls[0].y&&c.right<=width&&c.width>=32))
    }
    await checkRow()
    await model.selectOption('gemini::gemini-4-argon')
    assert.deepEqual(await options(reasoning),['low','medium','high'])
    await reasoning.selectOption('high')
    await mark('Copie vérifiée dans le presse-papiers, modification, modèle et niveau de raisonnement')
    const trigger=id=>'[data-panel-section-id="'+id+'"] .st-panelSection__trigger'
    const treeTrigger=trigger('portfolios'), activityTrigger=trigger('activity')
    const closePane=()=>click('.actions .end')
    const focus=async selector=>assert.ok(await l(selector).evaluate(el=>el.matches(':focus')),selector+' focus')
    const sectionCheck=async (tree,activity)=>{
      assert.equal(await attr(treeTrigger,'aria-expanded'),String(tree))
      assert.equal(await attr(activityTrigger,'aria-expanded'),String(activity))
      assert.equal(await l('.paneTree').isVisible(),tree)
      assert.equal(await l('.paneActivity').isVisible(),activity)
      assert.equal(await l('.paneSplit').count(),Number(tree&&activity))
      const bounds=await l('.st-panelStack').boundingBox()
      const first=await l('[data-panel-section-id=portfolios]').boundingBox()
      const second=await l('[data-panel-section-id=activity]').boundingBox()
      assert.equal(first.y,bounds.y)
      if(tree||activity)assert.ok(Math.abs(second.y+second.height-(bounds.y+bounds.height))<1)
      else assert.ok(second.y+second.height-bounds.y<=82)
    }
    const opens = async () => {
      const buttons=l(phone?'.st-appChrome__phoneActions .st-appChrome__service button':'.st-navRail__item')
      const names=[portfolios,decisions,...(phone?[]:['Nouvelle conversation','Rechercher'])]
      assert.deepEqual(await buttons.evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label'))),names)
      assert.deepEqual(await buttons.evaluateAll(bs=>bs.map(b=>b.title)),names)
      assert.equal(await buttons.nth(1).locator('[data-sign=halted]').count(),1)
      assert.equal(await buttons.nth(1).evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent),'Attend ta réponse')
      assert.equal(await l('.st-navRail__label,.openPane').count(),0)
      if(phone) {
        assert.equal(await l('.st-navRail').count(),0)
        const brand=await l('.st-appChrome__brandName').boundingBox()
        assert.ok(brand.x+brand.width<(await buttons.first().boundingBox()).x)
        assert.ok(await l('.st-appChrome__brandName').evaluate(el=>el.scrollWidth<=el.clientWidth))
      } else {
        assert.equal((await l('.st-appShell__primaryRail').boundingBox()).width,72)
        assert.equal((await l('.thread').boundingBox()).x,72)
      }
      assert.equal(await l('.column h1').evaluate(el=>el.getBoundingClientRect().y),phone?76:92)
    }
    if(!phone)await closePane()
    await opens()
    await menu()
    await focus(treeTrigger)
    await sectionCheck(true,true)
    await l(treeTrigger).press('Enter')
    await sectionCheck(false,true)
    await l(activityTrigger).press('Space')
    await sectionCheck(false,false)
    await closePane()
    await button(decisions)
    await focus(activityTrigger)
    await sectionCheck(false,true)
    await use(role('tab','Suivi'))
    await click(activityTrigger)
    await sectionCheck(false,false)
    await closePane()
    await menu()
    await focus(treeTrigger)
    await sectionCheck(true,false)
    await click(activityTrigger)
    await sectionCheck(true,true)
    assert.equal(await role('tab','Suivi').getAttribute('aria-selected'),'true')
    await use(role('tab','Décisions'))
    if(!phone){
      await closePane()
      await button('Nouvelle conversation')
      await present('.toolList')
      await page.keyboard.press('Escape')
      await absent('.toolList')
      await button('Rechercher')
      await focus('input[type=search]')
      await l('input[type=search]').press('Escape')
    }
    const logos=await l('.st-agentRow__tool img').evaluateAll(images=>images.map(img=>[img.width,img.height,img.naturalWidth>0,atob(img.src.split(',')[1]).match(/<title>([^<]+)<\/title>/)?.[1]??'']))
    assert.deepEqual(logos.map(logo=>logo.slice(0,3)),Array(5).fill([14,14,true]))
    assert.deepEqual(logos.map(logo=>logo[3]),['','Muse','','Antigravity','Mistral'])
    await mark('Quatre états des sections, focus, clavier, place libre, raccourcis, signe de décision et cinq logos')
    const checkTools=async ()=>{
      const images=await l('.toolList img').evaluateAll(imgs=>imgs.map(img=>[img.getBoundingClientRect().top,img.width,img.height,img.naturalWidth>0]))
      assert.deepEqual(images,Array(5).fill([images[0][0],14,14,true]))
    }
    assert.equal(await l('.st-panelSection__trigger').first().evaluate(el=>getComputedStyle(el).fontSize),info.heading)
    assert.equal(await l('.st-agentRow__pin + .st-agentRow__total').count(),1)
    assert.equal(await l('.st-agentRow__tool').count(),5)
    const sw = '.inactive [role=switch]'
    await present(sw)
    assert.ok(await l(sw).evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.bottom<innerHeight && r.top>=document.querySelector('.paneTree').getBoundingClientRect().bottom
    }))
    assert.equal(await attr(sw,'aria-checked'),'false')
    await toggle('ds')
    await absent(treeMain('builder'))
    assert.equal(await attr(treeMain('ds')+' .st-paneSign','data-sign'),'halted')
    await toggle('r-ds')
    assert.equal(await attr(group('r-ds')+' .st-paneSign','data-sign'),'halted')
    await toggle('p-team')
    assert.equal(await attr(group('p-team')+' .st-paneSign','data-sign'),'halted')
    await click(group('p-team')+' .group')
    await click(group('r-ds')+' .group')
    await toggle('ds')
    await l(treeMain('ds')).press('ArrowRight')
    assert.ok(await l(treeMain('archi')).evaluate(el=>el.matches(':focus')))
    await page.keyboard.press('ArrowLeft')
    assert.ok(await l(treeMain('ds')).evaluate(el=>el.matches(':focus')))
    await button('Options des portefeuilles')
    await item('Tout replier')
    assert.equal(await l('.st-agentRow').count(),0)
    await button('Options des portefeuilles')
    await item('Tout déplier')
    await present(treeMain('agent'))
    await absent(treeMain('infra-2'))
    await click('.inactive .st-switch__label')
    assert.equal(await attr(sw,'aria-checked'),'true')
    await present(treeMain('infra-2'))
    await present(treeMain('office-2'))
    await click('.inactive .st-switch__label')
    await absent(treeMain('infra-2'))
    await mark('Replier, déplier, clavier, priorité des signes, épingle et inactifs')
    await button('Rechercher')
    const search = 'input[type=search]'
    await type(search,'zzz-aucun-résultat')
    assert.equal(await l('[data-row]').count(),0)
    await type(search,'relecture')
    assert.equal(await l('.st-agentRow').count(),2)
    await l(search).press('Escape')
    await absent(search)
    await present('.paneTree')
    await button('Rechercher')
    await type(search,'graphify')
    await present(treeMain('graph'))
    await session('graph')
    assert.match(await text('.column h1'), /graphify/)
    await menu()
    if (phone) await present(treeMain('reviewer'))
    if(!await l(search).isVisible()) await button('Rechercher')
    await click('.actions .end')
    await present(treeMain('reviewer'))
    await use(role('tab','Suivi'))
    assert.equal(await l('.st-scopePanel__track').count(),3)
    await use(role('tab','Décisions'))
    const split='.paneSplit'
    await l(split).press('Home')
    assert.equal(await attr(split,'aria-valuenow'),'20')
    await l(split).press('End')
    assert.equal(await attr(split,'aria-valuenow'),'50')
    await drag(split,0,60)
    assert.ok(Number(await attr(split,'aria-valuenow'))<50)
    await l(split).press('Home')
    await l(split).press('ArrowUp')
    await l(split).press('ArrowUp')
    assert.equal(await attr(split,'aria-valuenow'),'30')
    if (!phone) {
      const resize='.st-appShell__resizeHandle'
      await drag(resize,48,0)
      assert.equal(await attr(resize,'aria-valuenow'),'368')
      await l(resize).press('ArrowLeft')
      assert.equal(await attr(resize,'aria-valuenow'),'358')
      await drag(resize,-38,0)
      assert.equal(await attr(resize,'aria-valuenow'),'320')
    }
    await click('.actions .end')
    await absent('.paneTree')
    await menu()
    assert.equal(await attr(split,'aria-valuenow'),'30')
    if(phone) {
      await page.keyboard.press('Escape')
      await absent('.paneTree')
      await menu()
      await site()
      await absent('.paneTree')
      await closeSite()
    }
    await mark('Recherche, aucun résultat, suivi, décisions, séparateurs et fermeture du volet')
    result.models={}
    for (const [key,name,provider,newest] of [
      ['ds','conductor · ds','anthropic','claude-opus-5-5'],
      ['builder','builder · Construction','openai','gpt-6.3-astra'],
      ['archi','archi · Conception','muse','muse-ember-1.1'],
      ['agent','agent · Vérification','mistral','mistral-5-flash'],
      ['reviewer','reviewer · Relecture','gemini','gemini-4-helium']
    ]) {
      await session(key)
      assert.ok((await text('.column h1')).startsWith(name))
      const ids=await options(model)
      const profiles=listModelProfilesByProvider(provider)
      assert.equal(ids[0],provider+'::'+newest)
      assert.deepEqual(ids.slice().sort(),profiles.map(p=>provider+'::'+p.modelId).sort())
      assert.doesNotMatch(await model.textContent(),/Claude|Muse|OpenAI|Gemini|Mistral|Anthropic/i)
      if (key==='agent') await present('.st-chatPermission__fallback')
      const previous=await model.inputValue(), previousLevel=await reasoning.count()?await reasoning.inputValue():null
      if(key==='reviewer') {
        assert.equal(previous,'gemini::gemini-4-argon')
        assert.equal(previousLevel,'high')
      }
      result.models[provider]=[]
      for(const id of ids) {
        await model.selectOption(id)
        assert.equal(await model.inputValue(),id)
        const profile=profiles.find(p=>id===provider+'::'+p.modelId)
        const levels=profile.capabilities.reasoning.supportedEfforts??[]
        const [ch,labelLength]=await model.evaluate(el=>[el.style.width,el.selectedOptions[0].textContent.length])
        assert.equal(ch,Math.max(labelLength+4,18)+'ch')
        if(levels.length) assert.deepEqual(await options(reasoning),levels)
        else await absent('#chat-reasoning-selection')
        await checkRow()
        result.models[provider].push({id:profile.modelId,levels})
      }
      await model.selectOption(previous)
      if(previousLevel) await reasoning.selectOption(previousLevel)
    }
    assert.equal(await model.inputValue(),'gemini::gemini-4-argon')
    assert.equal(await reasoning.inputValue(),'high')
    await mark('Cinq outils, tous les modèles du catalogue et les niveaux de chacun')
    await menu()
    await click('.st-scopePanel__answer')
    await click('button[data-choice=yes]')
    await started()
    await present('.st-chatPermission[data-outcome=applied]')
    await receipt(/Autoriser une fois/)
    await finished()
    assert.match(await text('.st-chatThread'),/Vérification terminée/)
    await shot('answered')
    await menu()
    await present('.st-scopePanel__empty')
    assert.equal(await attr(treeMain('reviewer')+' .st-paneSign','data-sign'),'success')
    await toggle('ds')
    assert.equal(await attr(treeMain('ds')+' .st-paneSign','data-sign'),'awaiting')
    await toggle('ds')
    await session('archi')
    await l('.st-chatPermission').screenshot({path:resolve(captures,'permission-file-'+tag+'.png'),animations:'disabled'})
    await click('button[data-choice=always]')
    await present('.st-chatPermission__review')
    await actionLayout()
    await shot('permissions-review')
    await click('button[data-review=back]')
    await click('button[data-choice=always]')
    await page.keyboard.press('Escape')
    await absent('.st-chatPermission__review')
    await click('button[data-choice=always]')
    await click('button[data-review=confirm]')
    await present('.st-chatPermission[data-outcome=applied]')
    await receipt(/Toujours autoriser/)
    await session('builder')
    await click('button[data-choice=no]')
    await present('.st-chatPermission[data-outcome=denied]')
    await receipt(/Refuser/)
    await finished()
    assert.match(await text('.st-chatThread'),/Aucune commande/)
    await mark('Décision du volet, autorisation unique, retour, Échap, confirmation et refus')
    await session('ds')
    await shot('question')
    result.questionActions=await actionLayout()
    assert.equal(await l('.st-chatQuestion [data-field-id]').count(),3)
    assert.equal(await l('.st-chatQuestion input:checked').count(),0)
    assert.equal(await text('.st-chatQuestion__recommended'),'(Recommandé)')
    assert.match(await text('[data-option-id=chat]'),/même endroit/)
    assert.match(await text('[data-option-id=chat]'),/conversation \(Recommandé\)/)
    assert.equal((await text('.st-chatQuestion')).match(/facultatif/gi)?.length,1)
    assert.equal(await l('.st-chatQuestion').evaluate(el=>getComputedStyle(el).borderColor),info.neutral)
    await button('Répondre')
    assert.equal(await l('.st-chatQuestion__error').count(),2)
    await focus('[data-option-id=chat] input')
    await click('[data-option-id=menu] input')
    await click('[data-option-id=chat] input')
    assert.ok(!await l('[data-option-id=menu] input').isChecked())
    await button('Répondre')
    await focus('[data-option-id=portfolios] input')
    await click('[data-option-id=decisions] input')
    await click('[data-option-id=portfolios] input')
    await click('[data-option-id=decisions] input')
    await click('[data-option-id=decisions] input')
    assert.equal(await l('input[type=checkbox]:checked').count(),2)
    await type('.st-chatQuestion__input','Garder le dernier choix')
    await shot('question-filled')
    if (phone) await button('Répondre')
    else await role('button','Répondre').press('Enter')
    await receipt(/dernière conversation.*Portefeuilles et conversations, Décisions et suivi.*Garder le dernier choix.*transmise/)
    if (!phone) await focus('.st-chatRequest summary')
    await started()
    await click(stop)
    await absent(stop)
    await shot('question-answered')
    await click('.st-chatRequest summary')
    assert.equal(await l('.st-chatQuestion dd').count(),3)
    assert.equal(await l('.st-chatQuestion dd').last().innerText(),'Garder le dernier choix')
    await shot('question-details')
    await l('.st-chatRequest summary').press('Enter')
    await receipt(/Garder le dernier choix/)
    await session('base')
    await actionLayout()
    assert.equal(await l('.st-chatQuestion [data-field-id]').count(),1)
    await shot('single')
    await locale('English','en')
    assert.equal(await text('.st-chatQuestion__recommended'),'(Recommended)')
    await shot('single-english')
    await click('[data-option-id=sqlite] input')
    await button('Answer')
    await receipt(/SQLite.*Answer delivered/)
    await finished()
    await locale('Français','fr')
    await receipt(/SQLite.*Réponse transmise/)
    await shot('single-answered')
    await session('ds')
    await receipt(/dernière conversation.*Garder le dernier choix/)
    if(!phone)await closePane()
    assert.equal(await l('.st-appChrome__indicator,.st-navRail__indicator').count(),0)
    if(!phone)await menu()
    await mark('Réponses simple, multiple et libre, recommandation, validation et résumé après réouverture')
    await session('reviewer')
    await type(draft,'   ')
    assert.ok(await l(send).isDisabled())
    await type(draft,'Sur téléphone')
    await l(draft).press('Shift+Enter')
    await page.keyboard.insertText('et ordinateur ?')
    const multiline='Sur téléphone\net ordinateur ?'
    assert.equal(await l(draft).inputValue(),multiline)
    await session('builder')
    assert.equal(await l(draft).inputValue(),'')
    await session('reviewer')
    assert.equal(await l(draft).inputValue(),multiline)
    await click(send)
    await started()
    await present('.st-chatMessage[data-model="gemini-4-argon"][data-reasoning=high]')
    const last=l('.st-chatMessage--assistant .st-chatMessage__content').last()
    await page.waitForTimeout(220)
    const firstText=await last.innerText()
    await page.waitForTimeout(220)
    assert.ok((await last.innerText()).length>firstText.length)
    await shot('stream')
    await click(stop)
    const partial=await last.innerText()
    await page.waitForTimeout(200)
    assert.equal(await last.innerText(),partial)
    assert.ok(partial.length>0 && partial.length<150)
    await type(draft,'Vérifie les deux formats.')
    await l(draft).press('Enter')
    await started()
    const steps=l('.st-collapsible__trigger').last()
    await use(steps)
    const details='.st-collapsible__region li'
    assert.equal(await l(details).count(),2)
    assert.equal(await l(details).first().evaluate(el=>getComputedStyle(el).fontSize),'11px')
    await finished()
    assert.match(await last.innerText(),/conversation est choisie\./)
    await shot('steps')
    assert.ok(await last.evaluate(el=>{
      const bottom=el.closest('article').getBoundingClientRect().bottom
      return bottom+11<=document.querySelector('.compose').getBoundingClientRect().top
    }))
    await use(steps)
    await absent('.st-collapsible__region')
    assert.equal(await l(draft).inputValue(),'')
    await mark('Brouillons par session, deux modes d’envoi, multiligne, flux, arrêt, reprise et étapes')
    for(let id=1;id<=5;id++) {
      await menu()
      await button('Nouvelle')
      await present('.toolList')
      assert.equal(await l('.toolList button').count(),5)
      await checkTools()
      if (id===1) {
        await shot('new')
        await click('.st-modal__close')
        await button('Nouvelle')
      }
      await button('Outil '+id)
      await absent('.toolList')
      assert.equal(await l('.st-chatMessage').count(),0)
      assert.match(await text('.column h1'),/Nouvelle conversation/)
      if (phone) await absent('.paneTree')
    }
    await mark('Nouvelle conversation, fermeture et cinq choix d’outil')
    await tab('Pages')
    await present('.reader')
    await click('.st-appChrome__brand')
    assert.equal(await text('.reader h1'),'Compte rendu de réunion')
    if (!phone) {
      const title = '.st-appChrome__documentTitle'
      assert.equal(await text(title),'Compte rendu de réunion')
      assert.equal(await l(title).evaluate(el=>getComputedStyle(el).borderBottomWidth),'0px')
      await button('Plus')
      await page.keyboard.press('Escape')
      await absent('.st-appChrome__service .st-appChrome__menu')
    } else {
      await present('.st-appChrome__phoneActions button[aria-label="Commentaires (3)"]')
      assert.equal(await role('button','Partager').count(),0)
      await site()
      assert.equal(await l('.st-appChrome__drawer').getByRole('button',{name:'Commentaires (3)'}).count(),0)
      assert.equal(await l('.st-appChrome__drawer').getByRole('button',{name:'Partager'}).count(),1)
      const rows=await l('.st-appChrome__drawer button, .st-appChrome__drawer a, .st-drawer .st-identityMenu__item')
        .evaluateAll(els=>els.map(el=>getComputedStyle(el).fontSize))
      assert.ok(rows.length>=12 && rows.every(size=>size==='14px'))
      await use(role('link','Compte rendu de réunion'))
      await absent('.st-drawer')
    }
    for (const [action,title,more] of [
      ['Commentaires (3)','Commentaires'],['Partager','Partager le compte rendu'],
      ['Copier le lien','Partager le compte rendu',true],['Ouvrir seule','Compte rendu de réunion',true],
      ['Versions','Versions',true],['Supprimer','Supprimer cette page ?',true]
    ]) {
      if (phone && action!=='Commentaires (3)') await site()
      else if (more) await button('Plus')
      await button(action)
      assert.equal(await text('.st-modal__title'),title)
      await click('.st-modal__close')
    }
    await locale('English','en')
    assert.equal(await text('.reader h1'),'Meeting minutes')
    await locale('Français','fr')
    await account()
    assert.equal(await role('menuitem','Couper Remote').count(),0)
    if (phone) await closeSite()
    else await page.keyboard.press('Escape')
    await tab('Remote')
    await present('.workspace')
    await mark('Pages, titre, six actions, compte, langue et retour à Remote')
    await account()
    if (phone) {
      await click('.st-drawer .st-identityMenu__trigger')
      await absent('.st-drawer .st-identityMenu__menu')
      await click('.st-drawer .st-identityMenu__trigger')
    } else {
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('ArrowUp')
    }
    await page.keyboard.press('Escape')
    await absent('.st-identityMenu__menu')
    const openReview = async () => {
      await account()
      await item('Couper Remote')
      await present('.cutReview')
    }
    await openReview()
    await page.keyboard.press('Shift+Tab')
    assert.ok(await l('.cutReview .st-button--danger').evaluate(el=>el.matches(':focus')))
    await page.keyboard.press('Tab')
    assert.ok(await l('.cutReview .st-modal__close').evaluate(el=>el.matches(':focus')))
    const sizes=await l('.cutReview').evaluate(el=>[...el.querySelectorAll('p,button')].map(e=>[getComputedStyle(e).fontSize,e.offsetHeight,e.offsetWidth]))
    assert.deepEqual(sizes[0].slice(1),[36,36])
    assert.deepEqual(sizes.slice(1).map(row=>row[0]),['15px','15px','15px'])
    result.review=sizes
    await click('.cutReview .st-modal__close')
    await openReview()
    await button('Annuler')
    await openReview()
    await page.keyboard.press('Escape')
    await absent('.cutReview')
    await openReview()
    await button('Couper Remote')
    await present('.welcome')
    await absent('.workspace')
    await shot('cut')
    await button('Rouvrir l’accès')
    await present('.workspace')
    await account()
    await item('Se déconnecter')
    await present('.welcome')
    if (phone) {
      await site()
      await click('.st-drawer .st-identityMenu__login')
    } else {
      assert.equal((await l('.st-identityMenu__loginCompact').boundingBox()).height,36)
      await click('.st-identityMenu__loginCompact')
    }
    await present('.workspace')
    await mark('Compte, fermeture, annulation, Échap, coupure, réouverture et déconnexion/reconnexion')
    await tab(phone?'Ordinateur':'Téléphone')
    await present(phone?'.paneTree':phoneAction)
    await tab(phone?'Téléphone':'Ordinateur')
    await present(phone?phoneAction:'.paneTree')
    await tab('Pages')
    await expandControls()
    await use(page.getByRole('button',{name:'Recommencer',exact:true}))
    await present('.workspace')
    assert.equal(await attr('html','lang'),'fr')
    assert.equal(await attr('html','data-color-mode'),'light')
    await present('button[data-choice=yes]')
    assert.match(await text('.column h1'),/Relecture/)
    await mark('Téléphone, ordinateur et retour à l’état initial')
  } catch (e) {
    console.error(tag, await text('body').then(t=>t.slice(-490)).catch(()=>''),e.message)
    throw e
  } finally {
    await context.close()
  }
}

try {
  for (const [w,h] of [[360,800],[390,844],[1440,900]]) {
    for (const mode of ['light','dark']) {
      if (process.argv.includes('desktop') && w<768) continue
      if (process.argv.includes('narrow') && w!==360) continue
      if (process.argv.includes('once') && mode==='dark') continue
      if(report.cases.some(c=>c.width===w&&c.height===h&&c.tag.endsWith('-'+mode))) continue
      await play(w,h,mode)
      assert.deepEqual(report.errors,[])
      assert.deepEqual(report.network,[])
      if(!process.argv.some(arg=>['desktop','narrow','once'].includes(arg))){
        writeFileSync(evidence,JSON.stringify(report,null,2)+'\n')
      }
    }
  }
  assert.deepEqual(report.errors,[])
  assert.deepEqual(report.network,[])
  console.log('OK',report.cases.length,'cases, zero console errors, zero network requests')
} finally {
  await browser.close()
}
