import {chromium} from 'playwright-core'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve,dirname} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../../../ds-lane/maquette')
const approved=process.argv.includes('approved')
const path=approved?'remote-v1-1129.html':process.argv.includes('final')?'remote.html':process.argv.includes('cards')?'remote-cartes.html':'remote.next.html'
const dir=resolve(root,'captures-2',approved?'approved':process.argv.includes('cards')?'cartes':'.')
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({headless:true,args:['--disable-background-networking']})
const errors=[]
try{
const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce',offline:true,serviceWorkers:'block'})
page.setDefaultTimeout(2600)
page.on('pageerror',error=>{console.log('page error',error.stack.slice(0,750));errors.push(error.message)})
page.on('console',m=>{if(['warning','error'].includes(m.type())){console.log(m.type(),m.text().slice(0,320));errors.push(m.text())}})
page.on('request',q=>{if(q.url()!==pathToFileURL(resolve(root,path)).href){console.log('request',q.url().slice(0,120));errors.push('request')}})
page.on('websocket',()=>errors.push('websocket'))
await page.route(/^https?:/,r=>r.abort())
await page.goto(pathToFileURL(resolve(root,path)).href)
await page.waitForTimeout(330)
const frame=page.frames()[1]
console.log('frames',page.frames().map(x=>x.url()), 'body',await page.locator('body').innerText().then(v=>v.slice(0,150)))
const shot=async (name)=>{await page.mouse.move(0,0);await page.waitForTimeout(140);await page.screenshot({path:resolve(dir,name+'.png'),animations:'disabled'})}
await shot('preview')
if(!frame) throw Error('Missing product frame')
if(process.argv.includes('quick'))console.log((await frame.locator('body').innerText()).slice(0,1210))
if(process.argv.includes('quick')){process.exitCode=errors.length?1:0}
else{
  await frame.locator('.st-appChrome').waitFor()
  await page.addStyleTag({content:'main {display:block!important} body>main>aside{display:none!important} .stage{height:100%!important} iframe{width:100%!important;height:100%!important;min-width:0!important}'})
  const click=async(selector)=>frame.locator(selector).first().click()
  const button=name=>frame.getByRole('button',{name,exact:true}).click()
  const focused=async id=>assert.equal(await frame.evaluate(()=>document.activeElement.closest('[data-panel-section-id]')?.dataset.panelSectionId),id)
  const metrics=[]
  const measure=async name=>{
    const result=await frame.evaluate(()=>{
      const box=e=>{const {x,y,width,height}=e.getBoundingClientRect(),s=getComputedStyle(e);return [x,y,width,height,parseFloat(s.borderRadius),s.backgroundColor,s.borderLeftWidth,s.boxShadow].map(v=>typeof v==='number'?Math.round(v*100)/100:v)}
      const visible=s=>[...document.querySelectorAll(s)].filter(e=>e.getBoundingClientRect().width).map(box)
      const rows=visible('.groupLine,.st-agentRow')
      const buttons=visible('.st-appHeader__control,.st-identityMenu__trigger,.st-identityMenu__loginCompact')
      const selected=visible('.st-agentRow:has([aria-current=true])')
      return {buttons,gaps:buttons.slice(1).map((v,i)=>Math.round((v[0]-buttons[i][0]-buttons[i][2])*100)/100),rows:rows.map(r=>r.slice(0,4)),pitches:rows.slice(1).map((v,i)=>v[1]-rows[i][1]),selected,tools:visible('.st-agentRow__tool').length,
        header:visible('.st-appHeader'),logo:visible('.st-appChrome__brandMark'),bad:document.body.innerText.match(/attendue|bloquante|claude|muse|codex|openai|vibe|\bagy\b|terminal|affichage mobile|atelier interface/i)?.[0]??'',width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,font:document.fonts.check('16px Inter')}
    })
    metrics.push({name,...result})
    if(name.startsWith('remote-')){
      result.chat=await frame.evaluate(()=>{
        const info=selector=>{
          const el=document.querySelector(selector),s=getComputedStyle(el)
          return [parseFloat(s.fontSize),parseFloat(s.lineHeight),parseFloat(s.borderRadius),s.padding,el.offsetHeight]
        }
        return ['.st-chatMessage--user .st-chatMessage__bubble','.st-chatMessage--assistant .st-chatMessage__bubble',
          '.compose textarea','.st-chatPermission__title','.st-chatPermission__actions button','.st-codeSnippet'].map(info)
      })
      metrics.at(-1).chat=result.chat
      console.log(name,'text',result.chat)
      if(result.chat.some(([size,line,radius,padding],i)=>size!==(i>=4?11:12)||i<2&&(line!==16||radius!==4||padding!=='8px 12px')))errors.push(name+' text')
    }
    console.log(name,result.header[0]?.slice(0,4),result.buttons.map(b=>b.slice(2,5)),result.gaps,'rows',result.rows.length,[...new Set(result.pitches)],'selection',result.selected,'tools',result.tools,'overflow',result.overflow,result.bad)
    if(result.bad||result.overflow||result.buttons.some(b=>b[3]!==36||b[4]!==6)||result.gaps.some(n=>Math.abs(n-8)>.03)||result.pitches.some(n=>n!==30)||result.selected.some(row=>row[4]!==0||row[6]!=='0px'||row[7]!=='none'))errors.push(name+' geometry')
  }
  for(const [device,width,height] of [['desktop',1440,900],['phone',390,844],['phone360',360,800]]){
    const phone=width<768
    await page.setViewportSize({width,height})
    await page.waitForTimeout(60)
    for(const mode of ['light','dark']){
      const tag=device+'-'+mode
      await frame.evaluate(({mode})=>{window.review('Remote')}, {mode})
      if(phone){
        await click('.st-appChrome__burgerTrigger')
        await frame.getByRole('menuitem',{name:mode==='light'?'Clair':'Sombre',exact:true}).click()
        await click('.st-drawer__close')
      } else{
        for(let i=0;i<3 && await frame.locator('.st-appChrome__utilityNav > button').first().getAttribute('aria-label')!==(mode==='light'?'Sombre':'Automatique');i++)await click('.st-appChrome__utilityNav > button')
      }
      await shot('remote-'+tag)
      if(phone)await click(approved?'.openPane button':'.st-appChrome__phoneActions .st-appChrome__service button')
      if(phone&&!approved)await focused('portfolios')
      await shot('menu-'+tag)
      await measure('remote-'+tag)
      if(!approved){
        const fold=id=>click('[data-panel-section-id="'+id+'"] .st-panelSection__trigger')
        await fold('portfolios')
        await shot('activity-'+tag)
        await fold('activity')
        assert.equal(await frame.locator('.paneSplit').count(),0)
        await shot('folded-'+tag)
        await fold('portfolios')
        await shot('portfolios-'+tag)
        await click('.actions .end')
        await button('Décisions et suivi')
        await focused('activity')
        assert.equal(await frame.locator('.paneSplit').count(),1)
        await button('Nouvelle')
        await shot('new-'+tag)
        const marks=await frame.locator('.toolList img').evaluateAll(els=>els.map(e=>[e.getBoundingClientRect().y,e.width,e.height,e.complete&&e.naturalWidth>0]))
        assert.deepEqual(marks,Array(5).fill([marks[0][0],14,14,true]))
        await click('.st-modal__close')
      }
      if(phone||!approved)await click('.actions .end')
      if(!phone&&!approved){
        await shot('rail-'+tag)
        await button('Rechercher')
        assert.ok(await frame.locator('input[type=search]').evaluate(e=>e===document.activeElement))
        await page.keyboard.press('Escape')
        await click('.actions .end')
        await button('Portefeuilles et conversations')
        await focused('portfolios')
      }
      if(!process.argv.includes('bar')){
        await click(phone?'.st-appChrome__burgerTrigger':'.st-identityMenu__trigger')
        await shot('account-'+tag)
        await frame.getByRole('menuitem',{name:'Couper Remote'}).click()
        await shot('review-'+tag)
        await frame.getByRole('button',{name:'Annuler',exact:true}).click()
      }
      await frame.evaluate(()=>window.review('Pages'))
      await shot('pages-'+tag)
      await measure('pages-'+tag)
      if(phone){
        if(!approved){
          await button('Commentaires (3)')
          assert.equal(await frame.locator('.st-modal__title').innerText(),'Commentaires')
          await click('.st-modal__close')
        }
        await click('.st-appChrome__burgerTrigger');await shot('pages-menu-'+tag)
        if(approved)await click('.st-drawer__close')
        else{
          await button('Partager')
          assert.equal(await frame.locator('.st-modal__title').innerText(),'Partager le compte rendu')
          await click('.st-modal__close')
        }
      }
    }
  }
  writeFileSync(resolve(dir,'measures.json'),JSON.stringify({metrics,errors},null,2))
  if(errors.length){console.log(errors.map(x=>x.slice(0,80)));process.exitCode=1}
}
}finally{await browser.close()}
