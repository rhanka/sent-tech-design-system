// Sequential, offline Chromium acceptance of actual static and control bytes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import axe from "axe-core";
import { checkCitations } from "./explorer-citations.mjs";
import { prepareExplorerShell, renderExplorerPage } from "../../dist/explorer-static/index.js";
import { document as input, options } from "../../scripts/explorer-companion.mjs";
import { compiledExplorerTheme } from "../../scripts/explorer-theme.mjs";
import { checkHTML } from "../../scripts/explorer-policy.mjs";

const out = process.argv[2];
function save(name,body) {
  if (out) writeFileSync(join(out,name),body);
}
const plan = prepareExplorerShell(input,{...options,scope:"archive"});
const page = plan.render();
const control = prepareExplorerShell(input,{...options,scope:"demo",control:true,selection:{entityId:"n3"}});
const second = prepareExplorerShell(input,{...options,scope:"second",control:true,locale:"fr"});
const pair = renderExplorerPage([control.part,second.part]);
for (const [key,p] of Object.entries({archive:page,control:control.render(),pair})) {
  checkHTML(p.html,p.mode,key);
  save(key+".html",p.html);
}
const theme = compiledExplorerTheme(page,plan);
save("subset.css",theme.css);
const executablePath = process.env.CHROME_BIN || chromium.executablePath();
const browser = await chromium.launch({executablePath});
const results = {browser:browser.version(),sha256:page.sha256,requests:[],errors:[],screens:[],
  theme:{full:Buffer.byteLength(theme.source),subset:Buffer.byteLength(theme.css),roles:theme.roles,comparisons:[]}};
function checkWidth(p) {
  return p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]).then(([w,s])=>assert.equal(s,w));
}
function contrast() {
  // Convert even OKLCH and alpha to sRGB with the browser's color pipeline.
  const ctx = document.createElement("canvas").getContext("2d",{willReadFrequently:true});
  const rgb = color=>{
    ctx.clearRect(0,0,1,1);
    ctx.fillStyle=color;
    ctx.fillRect(0,0,1,1);
    return [...ctx.getImageData(0,0,1,1).data].map(v=>v/255);
  };
  const lum = c=>c.slice(0,3).reduce((y,v,i)=>y+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),.05);
  const surfaces = [...new Set(["body",".rail","[data-entity-card-surface]"].map(sel=>{
    const s=getComputedStyle(document.querySelector(sel));
    return sel.startsWith("[") ? s.fill : s.backgroundColor;
  }))];
  const colors = {text:new Set(),graphics:new Set()};
  for (const el of document.querySelectorAll(".oe,.oe *")) {
    const s = getComputedStyle(el);
    if (el.matches("text")) colors.text.add(s.fill);
    else if (el.matches("path,rect")) {
      if (s.stroke!=="none") colors.graphics.add(s.stroke);
      if (el.matches("path,rect[width='8']") && s.fill!=="none") colors.graphics.add(s.fill);
    } else if (!el.closest("svg")) colors.text.add(s.color);
    if (s.outlineStyle!=="none") colors.graphics.add(s.outlineColor);
    if (el.matches(".swatch,.rail,.port")) colors.graphics.add(s.borderTopColor);
  }
  const min = {text:100,graphics:100};
  for (const [key,values] of Object.entries(colors)) for (const value of values) for (const surface of surfaces) {
    const fg=rgb(value), bg=rgb(surface);
    const a=lum(fg.map((v,i)=>v*fg[3]+bg[i]*(1-fg[3]))),b=lum(bg);
    min[key]=Math.min(min[key],Math.max(a,b)/Math.min(a,b));
  }
  return {min,surfaces,text:[...colors.text],graphics:[...colors.graphics]};
}
async function open(html,width=1440,mode="light",js=false) {
  const p=await browser.newPage({viewport:{width,height:width===1440?900:844},colorScheme:mode,
    reducedMotion:"reduce",javaScriptEnabled:js,hasTouch:width===390});
  p.on("request",r=>results.requests.push(r.url()));
  p.on("pageerror",e=>results.errors.push(e.message));
  await p.context().setOffline(true);
  await p.setContent(html);
  return p;
}

try {
  for (const mode of ["light","dark"]) for (const width of [1440,390,320]) {
    const p=await open(page.html,width,mode);
    await checkWidth(p);
    const broken = await p.evaluate(()=>{
      const ids = [...document.querySelectorAll("[id]")].map(n=>n.id);
      const refs = [...document.querySelectorAll("[href],[for],[aria-labelledby]")].map(n=>
        n.getAttribute("href")?.slice(1) ?? n.getAttribute("for") ?? n.getAttribute("aria-labelledby"));
      return [...ids.filter((id,i)=>ids.indexOf(id)!==i),...refs.filter(id=>!document.getElementById(id))];
    });
    assert.deepEqual(broken,[]);
    const key = width+"-"+mode;
    save(key+".png",await p.screenshot());
    const left=p.locator(".left>summary"),right=p.locator(".right>summary");
    await left.focus();
    assert.equal(await left.evaluate(el=>getComputedStyle(el).outlineWidth),"3px");
    const palette=await p.evaluate(contrast);
    assert(palette.min.text>=4.5 && palette.min.graphics>=3,JSON.stringify(palette));
    results.screens.push({width,mode,palette});
    await left.press("Enter");
    assert.equal(await p.locator(".rail[open]").count(),1);
    await right.press("Space");
    assert.equal(await p.locator(".rail[open]").count(),0);
    assert.equal(await p.evaluate(()=>window.find("Reading 44")),true);
    await p.locator('nav a[href="#archive-records"]').click();
    assert.equal(await p.evaluate(()=>document.activeElement.id),"archive-records");
    const plus=p.locator("#archive-plus");
    if (width===390) await plus.tap();
    else await plus.check();
    await checkWidth(p);
    assert.equal(await p.locator(".port").evaluate(el=>el.scrollWidth>el.clientWidth),true);
    await p.locator(".port").scrollIntoViewIfNeeded();
    save(key+"-drawing.png",await p.screenshot());
    await p.close();
  }

  for (const mode of ["light","dark","auto-light","auto-dark"]) {
    const p=await open("",1440,mode.endsWith("dark")?"dark":"light");
    async function computed(css) {
      const attr=mode.startsWith("auto")?"":' data-color-mode="'+mode+'"';
      // Isolated test document only. Keep both inputs under the same cascade.
      await p.setContent('<!doctype html><html data-st-theme="sent-tech"'+attr+'><style>'+page.css+'\n'+css+'</style>'+page.html.slice(page.html.indexOf("<body>")));
      const values=await p.evaluate(roles=>{
        const style=getComputedStyle(document.documentElement);
        return roles.map(name=>style.getPropertyValue(name).trim());
      },theme.roles);
      assert(values.every(Boolean));
      return {values,palette:await p.evaluate(contrast)};
    }
    const full=await computed(theme.source);
    assert.deepEqual(await computed(theme.css),full);
    results.theme.comparisons.push({mode,...full});
    await p.close();
  }
  results.theme.qualified=results.theme.comparisons.every(({palette:{min}})=>min.text>=4.5 && min.graphics>=3);

  const p=await open(pair.html,320);
  await checkWidth(p);
  await p.locator("#demo-all").focus();
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  assert.equal(await p.locator("#demo .levels>section:visible").count(),1);
  assert.equal(await p.locator("#second .levels>section:visible").count(),3);
  await p.keyboard.press("Tab");
  assert(await p.evaluate(()=>!!document.activeElement.closest(".level-1")));
  results.keyboard=[];
  for (let i=0;i<20;i++) {
    const item=await p.evaluate(()=>document.activeElement.id || document.activeElement.innerText);
    results.keyboard.push(item);
    if (item==="demo-read") break;
    await p.keyboard.press("Tab");
  }
  assert.equal(results.keyboard.at(-1),"demo-read");
  await p.keyboard.press("ArrowRight");
  assert(await p.locator("#demo-plus").isChecked());
  assert(await p.locator("#second-read").isChecked());
  await p.keyboard.press("Tab");
  assert(await p.evaluate(()=>document.activeElement.matches(".port")));
  await p.locator("#demo .left>summary").press("Space");
  assert.equal(await p.locator("#second .rail[open]").count(),2);
  assert.equal(await p.locator("#demo article").count(),3);
  assert.equal(await p.locator("#demo .ledger>ol>li").count(),4);
  await p.emulateMedia({forcedColors:"active"});
  await checkWidth(p);
  save("forced.png",await p.screenshot());
  await p.evaluate(()=>{document.querySelector("style").disabled=true});
  assert.equal(await p.locator(".levels>section:visible").count(),6);
  assert.equal(await p.locator("article:visible").count(),6);
  await p.close();

  for (const [mode,html] of [["control",control.render().html],["archive",page.html]]) {
    const p=await open(html);
    if (mode==="control") await p.locator("#demo-pick-1").check();
    await p.locator('[id$="-plus"]').check();
    await p.locator("details").evaluateAll(rows=>rows.forEach(d=>d.open=false));
    await p.emulateMedia({media:"print"});
    assert.equal(await p.locator(".levels>section:visible").count(),3);
    assert.equal(await p.locator("tbody tr:visible").count(),47);
    assert.equal(await p.locator(".rail:visible").count(),0);
    const pdf=await p.pdf({format:"A4"});
    const text=execFileSync("pdftotext",["-","-"],{input:pdf,encoding:"utf8"});
    save(mode+".pdf",pdf);
    save(mode+".txt",text);
    for (const s of ["Reading 44","Measured before validation.","Coverage review","Sheet 1, B2–B45","Link blocked","Only one sample"])
      assert(text.replace(/\s+/g," ").includes(s),"print missing "+s);
    await p.close();
  }
  // Exercise the exact frame bytes under an opaque origin in both sandboxes.
  for (const permission of ["","allow-scripts"]) {
    const host=await open("",390,"light",true);
    await host.evaluate(({permission,html})=>{
      window.messages=0;
      window.addEventListener("message",()=>window.messages++);
      const frame=document.createElement("iframe");
      frame.setAttribute("sandbox",permission);
      frame.srcdoc=html;
      document.body.append(frame);
    },{permission,html:control.render().html});
    const frame=host.frameLocator("iframe");
    await frame.locator("#demo-pick-1").check();
    assert.equal(await frame.locator(".levels>section:visible").count(),1);
    assert.equal(await frame.locator("article").count(),3);
    assert.equal(await frame.locator("[href],script").count(),0);
    assert.equal(await host.evaluate(()=>window.messages),0);
    await host.close();
  }

  const audit=await open(page.html,1440,"light",true);
  await audit.evaluate(axe.source);
  results.issues=await audit.evaluate(async()=>(await axe.run(document)).violations.filter(v=>
    ["critical","serious"].includes(v.impact)).map(v=>[v.id,v.nodes.map(n=>n.target)]));
  assert.deepEqual(results.issues,[]);
  await audit.close();
  results.citations=await checkCitations(open,save,checkWidth);
  assert.deepEqual(results.requests,[]);
  assert.deepEqual(results.errors,[]);
} finally {
  save("browser.json",JSON.stringify(results,null,2));
  await browser.close();
}

for (const zoom of [2,4]) {
  const dir=mkdtempSync(join(tmpdir(),"shell-zoom-"));
  try {
    mkdirSync(join(dir,"Default"));
    const level=Math.log(zoom)/Math.log(1.2);
    writeFileSync(join(dir,"Default/Preferences"),JSON.stringify({partition:{default_zoom_level:{x:level,"0":level}}}));
    const ctx=await chromium.launchPersistentContext(dir,{executablePath,viewport:{width:1440,height:900}});
    try {
      const p=ctx.pages()[0];
      await p.setContent(page.html);
      assert.equal(await p.evaluate(()=>innerWidth),1440/zoom);
      await checkWidth(p);
      save("zoom-"+zoom+".png",await p.screenshot());
    } finally { await ctx.close(); }
  } finally { rmSync(dir,{recursive:true,force:true}); }
}
console.log("Explorer shell passed",results.browser,results.theme.comparisons.map(c=>[c.mode,c.palette.min]));
