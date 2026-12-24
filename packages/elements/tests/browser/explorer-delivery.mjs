// Sequential Chromium checks on final bytes. No live host or proxy involved.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createServer} from "node:http";
import {tmpdir} from "node:os";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {chromium} from "playwright-core";
import axe from "axe-core";
import {renderExplorerDelivery} from "../../dist/explorer-static/index.js";
import {document as input,evidence} from "../../scripts/explorer-citations.mjs";
import {gaps} from "../../scripts/explorer-example.mjs";
import {contrast} from "./explorer-contrast.mjs";
import {checkHTML,sha} from "../../scripts/explorer-policy.mjs";

const out=process.argv[2];
function save(name,body) { if(out) writeFileSync(join(out,name),body); }
const fixture=structuredClone(input);
fixture.entities[1].searchTerms=["Échantillon"];
const options={scope:"demo",gaps,evidence};
const preview=renderExplorerDelivery(fixture,"preview",options);
const module=renderExplorerDelivery(fixture,"module",options);
for(const page of [preview,module]) {
  checkHTML(page.html,page===preview ? "compact" : "module",page.manifest.mode,
    Object.fromEntries(page.assets.map(({name,body})=>[name.split(".").at(-1),body])));
  save(page.manifest.mode+".html",page.html);
  save(page.manifest.mode+".json",JSON.stringify(page.manifest,null,2));
  for(const asset of page.assets) save(asset.name,asset.body);
}
const server=createServer((req,res)=>{
  const [variant,file]=req.url.slice(1).split("/");
  res.setHeader("Cache-Control","no-store");
  if(!file) {
    if(variant==="block-js") res.setHeader("Content-Security-Policy","script-src 'none'");
    if(variant==="block-css") res.setHeader("Content-Security-Policy","style-src 'none'");
    res.setHeader("Content-Type","text/html; charset=utf-8");
    return res.end(module.html);
  }
  const asset=module.assets.find(a=>a.name===file);
  if(!asset) {res.writeHead(404);return res.end();}
  const css=file.endsWith(".css");
  res.setHeader("Content-Type",css?"text/css":"text/javascript");
  res.end(asset.body+(variant===(css?"bad-css":"bad-js")?" ":""));
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
const results={browser:browser.version(),screens:[],assets:[],series:[],errors:[]};
const status=p=>p.locator("[role=status]").textContent();
const focused=(p,sel)=>p.evaluate(s=>document.activeElement.matches(s),sel);
async function page(width=1440,colorScheme="light",javaScriptEnabled=true) {
  const p=await browser.newPage({viewport:{width,height:width===1440?900:844},colorScheme,
    hasTouch:width===390,reducedMotion:width===320?"reduce":"no-preference",javaScriptEnabled});
  p.setDefaultTimeout(4000);
  p.on("pageerror",e=>results.errors.push(e.message));
  return p;
}
async function widthCheck(p) {
  assert(await p.evaluate(()=>innerWidth===document.documentElement.scrollWidth));
}
try {
  for(const variant of ["clean","bad-js","block-js","bad-css","block-css"]) {
    const p=await page();
    const requests=[],messages=[];
    p.on("request",r=>requests.push(r.url()));
    p.on("console",m=>{if(m.type()==="error") messages.push(m.text());});
    await p.goto(origin+"/"+variant+"/");
    const styled=await p.locator(".workspace").evaluate(el=>getComputedStyle(el).display==="grid");
    assert.equal(styled,!variant.endsWith("css"));
    assert.equal(await status(p),variant.endsWith("js") ? "Static only":"JS ready 3");
    assert.equal(await p.locator("article").count(),3);
    assert.equal(await p.locator(".ledger>ol>li").count(),4);
    assert(await p.getByText("Reading 44",{exact:true}).isVisible());
    assert(requests.every(url=>url===p.url() || module.assets.some(asset=>url===p.url()+asset.name)));
    if(variant==="clean") {
      assert.equal(requests.length,3);
      assert.deepEqual(messages,[]);
      await p.locator("g[data-key]").nth(1).press("Space");
      assert.equal(await status(p),"JS active 1 / Item B");
    } else assert(messages.some(m=>variant.startsWith("bad") ? /integrity/i.test(m) : /Content Security Policy/i.test(m)));
    results.assets.push({variant,styled,status:await status(p),requests:requests.length});
    await p.close();
  }
  for(const permission of ["","allow-scripts"]) {
    const host=await page(390);
    const requests=[];
    host.on("request",r=>requests.push(r.url()));
    await host.context().setOffline(true);
    await host.evaluate(({permission,html})=>{
      window.messages=0;
      window.addEventListener("message",()=>window.messages++);
      const frame=document.createElement("iframe");
      frame.setAttribute("sandbox",permission);
      frame.srcdoc=html;
      document.body.append(frame);
    },{permission,html:preview.html});
    const f=host.frameLocator("iframe");
    await f.locator("#demo-pick-1").check();
    assert.equal(await f.locator(".levels>section:visible").count(),1);
    assert.equal(await status(f),permission ? "JS ready 3":"Static only");
    if(permission) {
      await f.locator(".inspect:visible").click();
      assert.equal(await status(f),"JS active 1 / Item B");
    }
    assert.equal(await host.evaluate(()=>window.messages),0);
    assert.deepEqual(requests,[]);
    await host.close();
  }
  const html=preview.html;
  const island=html.match(/<script type="application\/json">([\s\S]*?)<\/script>/)[1];
  for(const broken of [html.replace(island,"{"),html.replace(island,island.replace('"scope":"demo"','"scope":"wrong"')),
    html.replace(island,island.replace('"key":"e1"','"key":"e0"')),html.replace('class="inspect"','class="missing"'),
    html.replace('id="demo-tip-e0"','id="bad"'),html.replace('data-panel="e1"','data-panel="e0"')]) {
    const p=await page();
    await p.setContent(broken);
    assert.equal(await status(p),"Static only. Check the data.");
    assert.equal(await p.locator("button:visible").count(),0);
    assert.equal(await p.locator("article").count(),3);
    await p.close();
  }
  {
    const p=await page();
    await p.evaluate(()=>{
      const bind=Element.prototype.addEventListener;
      Element.prototype.addEventListener=function(type,...rest) {
        if(type==="focusout" && this.matches(".oe")) throw Error("Synthetic binding failure");
        return bind.call(this,type,...rest);
      };
    });
    await p.setContent(html);
    await p.locator("g[data-key]").first().press("Enter");
    assert.equal(await status(p),"Static only. Check the data.");
    assert.equal(await p.locator("button:visible").count(),0);
    assert(await p.locator(".entry .plain").first().isVisible());
    await p.close();
  }
  {
    const p=await page();
    await p.setViewportSize({width:1440,height:550});
    await p.setContent(html);
    const first=p.locator(".inspect").first();
    const tip=p.locator("[role=tooltip]");
    await first.hover();
    assert(await tip.evaluate(el=>el.matches(":popover-open") && el.classList.contains("above")));
    await tip.hover();
    await p.waitForTimeout(180);
    assert(await tip.isVisible());
    await p.mouse.move(5,5);
    await tip.waitFor({state:"hidden"});
    await p.setViewportSize({width:1440,height:160});
    await first.focus();
    assert(await tip.evaluate(el=>!el.matches(":popover-open")));
    await p.close();
  }
  {
    const p=await page();
    const second=renderExplorerDelivery(fixture,"preview",{...options,scope:"other",locale:"fr"});
    const root=second.html.match(/<main>([\s\S]*?)<\/main>/)[1];
    await p.setContent(html.replace("</main>",()=>root+"</main>"));
    await p.locator("#other .inspect").last().press("Enter");
    assert.equal(await p.locator("#other [role=status]").textContent(),"JS active 1 / Item C");
    assert.equal(await p.locator("#demo [role=status]").textContent(),"JS ready 3");
    await p.close();
  }
  for(const variant of ["off","block","css"]) {
    const p=await page(320,"light",variant!=="off");
    await p.setContent(variant==="css"?html.replace("<style>","<style> "):variant==="block"?
      html.replace("base-uri","script-src 'none'; base-uri"):html);
    assert.equal(await status(p),variant==="css"?"JS ready 3":"Static only");
    await p.locator("#demo-pick-1").check();
    assert.equal(await p.locator(".levels>section:visible").count(),variant==="css"?3:1);
    assert.equal(await p.locator("article:visible").count(),3);
    await p.close();
  }
  for(const mode of ["light","dark"]) for(const width of [1440,390,320]) {
    const p=await page(width,mode);
    const requests=[];
    p.on("request",r=>requests.push(r.url()));
    await p.context().setOffline(true);
    await p.evaluate(()=>{
      const parse=JSON.parse;
      window.parses=0;
      JSON.parse=function(text,...other) {
        if(typeof text==="string" && text.startsWith('{"version":"1.0"')) window.parses++;
        return parse(text,...other);
      };
      window.violations=[];
      document.addEventListener("securitypolicyviolation",e=>window.violations.push(e.violatedDirective));
    });
    // A repeated mount must not parse or attach listeners twice.
    await p.setContent(html.replace("</body>","<script>"+module.assets[0].body+"</script></body>"));
    assert.equal(await status(p),"JS ready 3");
    assert.equal(await p.evaluate(()=>window.parses),1);
    const svg=await p.locator("svg").evaluate(el=>el.outerHTML);
    await widthCheck(p);
    const trigger=p.locator(".inspect").first();
    if(width===390) {
      await trigger.tap();
      assert.equal(await p.locator("[role=tooltip]").count(),0);
    } else {
      await trigger.evaluate(el=>el.setAttribute("aria-describedby","demo-title"));
      await trigger.focus();
      const tip=p.locator("[role=tooltip]");
      assert.equal(await trigger.getAttribute("aria-describedby"),"demo-title demo-tip-e0");
      const box=await tip.boundingBox();
      assert(box.x>=8 && box.x+box.width<=width-8 && box.y>=8 && box.y+box.height<=p.viewportSize().height-8);
      if(width===1440) save(mode+"-tooltip.png",await p.screenshot());
      await p.keyboard.press("Escape");
      assert.equal(await trigger.getAttribute("aria-describedby"),"demo-title");
      await p.keyboard.press("Enter");
    }
    assert.equal(await status(p),"JS active 1 / Item A");
    assert(await focused(p,".return"));
    await p.keyboard.press("]");
    assert(await focused(p,".right>summary"));
    await p.keyboard.press("]");
    assert(await focused(p,".return"));
    await p.locator("[data-panel]:visible .full").click();
    assert(await focused(p,"#demo-e0"));
    await p.locator("article .resume").first().click();
    await p.locator("[data-panel]:visible .cite").click();
    assert(await focused(p,"article .citations summary"));
    assert.match(await p.locator("article").first().innerText(),/Calibration began at sunrise/);
    await p.locator("article .resume").first().click();
    await p.locator("[data-panel]:visible button[data-key=e1]").first().click();
    assert.equal(await status(p),"JS active 2 / Item B");
    await p.keyboard.press("Enter");
    assert(await focused(p,".inspect[data-key=e0]"));
    await p.keyboard.press("Control+k");
    await p.keyboard.type("echantillon");
    assert.equal(await p.locator(".total").textContent(),"1 / 1");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Space");
    assert.equal(await status(p),"JS active 3 / Item B");
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("input[type=search]").inputValue(),"");
    await p.keyboard.type("item");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("End");
    assert(await focused(p,".hits [data-key=e2]"));
    await p.keyboard.press("Home");
    await p.keyboard.press("Enter");
    assert.equal(await status(p),"JS active 4 / Item A");
    await p.locator(".in").click();
    assert.equal(await p.locator(".zoom b").textContent(),"120%");
    await p.locator(".out").click();
    await p.locator(".out").click();
    assert(await p.locator("#demo-fit").isChecked());
    assert.equal(await p.locator("svg").evaluate(el=>el.outerHTML),svg);
    await p.locator(".return").focus();
    await widthCheck(p);
    const palette=await p.evaluate(contrast);
    assert(palette.min.text>=4.5 && palette.min.graphics>=3,JSON.stringify(palette));
    results.screens.push({width,mode,min:palette.min});
    await p.evaluate(()=>scrollTo(0,0));
    save(width+"-"+mode+".png",await p.screenshot());
    await p.locator(".scale").evaluate(el=>el.scrollIntoView());
    save(width+"-"+mode+"-drawing.png",await p.screenshot());
    if(width===1440) {
      await p.evaluate(axe.source);
      const issues=await p.evaluate(async()=>(await axe.run(document)).violations.filter(v=>
        ["critical","serious"].includes(v.impact)).map(v=>[v.id,v.nodes.map(n=>n.target)]));
      assert.deepEqual(issues,[]);
      await p.locator("#demo-pick-1").check();
      await p.locator("#demo-plus").check();
      await p.locator("details").evaluateAll(items=>items.forEach(el=>el.open=false));
      await p.emulateMedia({media:"print"});
      const pdf=await p.pdf({format:"A4"});
      let extracted;
      try { extracted=execFileSync("pdftotext",["-","-"],{input:pdf,encoding:"utf8"}); }
      catch(error) {
        if(error.code!=="ENOENT") throw error;
        console.warn("Missing Poppler. Checking print layout only.");
        extracted=await p.locator("body").innerText();
      }
      const text=extracted.replace(/\s+/g," ");
      for(const term of ["Reading 44","Calibration began at sunrise","Coverage review","Measured before validation."])
        assert(text.includes(term),term);
      save(mode+".pdf",pdf);
    } else {
      await p.emulateMedia({forcedColors:"active"});
      await widthCheck(p);
    }
    assert.deepEqual(requests,[]);
    assert.deepEqual(await p.evaluate(()=>window.violations),[]);
    await p.close();
  }
  if(out && existsSync(join(out,"series.json"))) {
    for(const item of JSON.parse(readFileSync(join(out,"series.json")))) {
      const html=readFileSync(join(out,item.name+".html"),"utf8");
      assert.equal(sha(html),item.sha256);
      checkHTML(html,"compact",item.name);
      const p=await page(390);
      await p.setContent(html,{timeout:60000});
      assert.equal(await status(p),"JS ready "+item.entities);
      await p.locator("input[type=search]").fill("reading");
      if(item.name==="optional") {
        assert.equal(await p.locator(".extra svg:visible").count(),0);
        await p.locator("#demo-extra, [id$='-extra']").check();
        assert.equal(await p.locator(".extra svg:visible").count(),1);
      }
      assert.equal(await p.locator(".hits button:visible").count(),50);
      await p.locator("input[type=search]").press("Enter");
      assert.match(await status(p),/^JS active 1/);
      await widthCheck(p);
      results.series.push({name:item.name,status:await status(p),total:await p.locator(".total").textContent()});
      await p.close();
    }
  }
  assert.deepEqual(results.errors,[]);
  console.log("M6 Chromium passed",results.browser,results.screens,results.series.length);
} finally {
  server.close();
  await browser.close();
  save("browser.json",JSON.stringify(results,null,2));
}

// Real default browser zoom in full Chromium (headless shell ignores profiles).
if(out || process.env.CHROME_BIN) for(const factor of [2,4]) {
  const dir=mkdtempSync(join(tmpdir(),"m6-zoom-"));
  try {
    mkdirSync(join(dir,"Default"));
    const level=Math.log(factor)/Math.log(1.2);
    writeFileSync(join(dir,"Default/Preferences"),JSON.stringify({partition:{default_zoom_level:{x:level,"0":level}}}));
    const ctx=await chromium.launchPersistentContext(dir,{
      executablePath:process.env.CHROME_BIN || chromium.executablePath(),viewport:{width:1440,height:900}});
    try {
      const p=ctx.pages()[0];
      await p.setContent(preview.html);
      assert.equal(await p.evaluate(()=>innerWidth),1440/factor);
      await p.keyboard.press("Control+k");
      await p.keyboard.type("item");
      await p.keyboard.press("Enter");
      assert.equal(await status(p),"JS active 1 / Item A");
      await widthCheck(p);
      // Playwright crops page screenshots in CSS pixels at non-default zoom.
      const session=await ctx.newCDPSession(p);
      const {data}=await session.send("Page.captureScreenshot",{captureBeyondViewport:false});
      save("zoom-"+factor+".png",Buffer.from(data,"base64"));
    } finally {await ctx.close();}
  } finally {rmSync(dir,{recursive:true,force:true});}
}
