// One Chromium process, sequential cases. Optional output directory for local evidence.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import axe from "axe-core";
import { prepareExplorer } from "@sentropic/design-system-elements/explorer-static";
import { document as example, gaps } from "../../scripts/explorer-example.mjs";

import * as coverageExample from "../../scripts/explorer-companion.mjs";

const out = process.argv[2];
const fixture = readFileSync(new URL("../../fixtures/ontology-explorer/preview.html",import.meta.url),"utf8");
const plan = prepareExplorer(example,{gaps,operator:true});
const preview = plan.render("preview");
const control = plan.render("control").html;
const ordinary = plan.render().html;
assert.equal(preview.html,fixture);
const browser = await chromium.launch({ executablePath:process.env.CHROME_BIN || chromium.executablePath() });
const results = { browser:browser.version(), sha256:preview.sha256, contrast:{}, firstPaint:[], frames:[], transitions:[], errors:[], requests:[] };
const save = (name,value) => { if (out) writeFileSync(join(out,name),value); };
save("control.html",control);
save("static.html",ordinary);
save("preview.html",fixture);

function contrast() {
  const rgb = value => value.match(/[\d.]+/g).map(Number);
  const lum = c => c.slice(0,3).reduce((y,n,i) => {
    const s = n/255;
    return y + [0.2126,0.7152,0.0722][i] * (s <= 0.04045 ? s/12.92 : ((s+0.055)/1.055)**2.4);
  },0);
  const palette = getComputedStyle(document.body);
  const paper = rgb(palette.backgroundColor);
  const subtle = rgb(getComputedStyle(document.querySelector(".rail")).backgroundColor);
  const min = { text:Infinity, graphics:Infinity };
  function measure(kind,value) {
    if (!value.startsWith("rgb")) return;
    const fg = rgb(value);
    const alpha = fg[3] ?? 1;
    for (const bg of [paper,subtle]) {
      const a = lum(fg.map((v,i) => v*alpha+bg[i]*(1-alpha)))+.05;
      const b = lum(bg)+.05;
      min[kind] = Math.min(min[kind],Math.max(a,b)/Math.min(a,b));
    }
  }
  for (const el of document.querySelectorAll("main *")) {
    const s = getComputedStyle(el);
    if (el.matches("text,tspan")) measure("text",s.fill);
    else if (el.matches("path,rect")) {
      measure("graphics",s.stroke);
      if (el.matches("path,[data-entity-card-accent]")) measure("graphics",s.fill);
    } else if (!el.closest("svg")) measure("text",s.color);
    if (s.outlineStyle !== "none") measure("graphics",s.outlineColor);
    if (el.matches(".swatch,button")) measure("graphics",s.borderTopColor);
  }
  return min;
}

async function accessibility(p) {
  await p.addScriptTag({content:axe.source});
  const issues = await p.evaluate(async () => (await axe.run(document)).violations
    .filter(v => ["critical","serious"].includes(v.impact)).map(v => [v.id,v.nodes.slice(0,3).map(n => n.target)]));
  assert.deepEqual(issues,[]);
}
async function links(frame) {
  const broken = await frame.evaluate(() => {
    const ids = Array.from(document.querySelectorAll("[id]"),el => el.id);
    const invalid = [...document.querySelectorAll("a,label,[aria-describedby]")].filter(el =>
      !ids.includes(el.htmlFor || el.getAttribute("aria-describedby") || el.getAttribute("href").slice(1)));
    return ids.length - new Set(ids).size + invalid.length;
  });
  assert.equal(broken,0);
}
// Check real hit targets before Playwright can scroll them into view.
async function firstPaint(p, width, enabled) {
  const paint = await p.evaluate(enabled => {
    const issues = [], gaps = {};
    const buttons = [...document.querySelectorAll("button[data-key]")];
    const cards = [...document.querySelectorAll("[data-entity-card]")];
    if (buttons.length !== 3 || cards.length !== 3) issues.push("missing fixture controls");
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      if (!enabled) {
        if (!button.hidden || button.offsetParent) issues.push("inactive Inspect");
      } else if (button.hidden || !button.offsetParent || !box.width || !box.height ||
        box.top < 0 || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth ||
        document.elementFromPoint(box.x+box.width/2,box.y+box.height/2) !== button)
        issues.push(button.textContent+" is unreachable");
    }
    if (!document.querySelector(".read").checked) issues.push("Read must be the default");
    const heights = [];
    for (const card of cards) {
      const name = card.querySelector("[data-entity-card-title]").textContent;
      const target = card.closest('g[role=button][data-key]');
      if (!target || target.tabIndex !== 0 || target.getAttribute("aria-label") !== name)
        issues.push(name+" has no focusable button");
      const box = card.getBoundingClientRect();
      heights.push(box.height);
      if (box.width < 24 || box.height < 24) issues.push(name+" too small on first paint");
    }
    const badges = [...document.querySelectorAll("[data-entity-card-badges]")];
    if (badges.map(b => b.textContent).join() !== "PK,NN") issues.push("missing badges");
    for (const badge of badges) {
      const name = badge.parentElement.querySelector("[data-entity-card-name]");
      const gap = name.getBoundingClientRect().left - badge.getBoundingClientRect().right;
      gaps[badge.textContent] = gap;
      if (gap < 8 * badge.getScreenCTM().a) issues.push(badge.textContent+" gap "+gap);
    }
    return { width:innerWidth, enabled, gaps, heights, cards:cards.length,
      inspect:buttons.filter(b => b.offsetParent).map(b => b.textContent), issues };
  },enabled);
  results.firstPaint.push(paint);
  assert.deepEqual(paint.issues,[],width+"px "+paint.issues.join(", "));
}

async function activateCards(p, enabled, archive = false) {
  const cards = p.locator(archive ? "svg a[href]" : "svg [role=button]");
  assert.equal(await cards.count(),3);
  await p.locator(".port").focus();
  for (let i=0; i<3; i++) {
    await p.keyboard.press("Tab");
    assert(await cards.nth(i).evaluate(el => document.activeElement === el && el.matches(":focus-visible")));
  }
  for (let i=0; i<3; i++) {
    const card = cards.nth(i);
    const label = ["Item A","Item B","Item C"][i];
    assert.equal(await p.locator("svg").getByRole(archive ? "link" : "button",{name:label,exact:true}).count(),1);
    assert.equal(await card.getAttribute("aria-label"),label);
    await card.focus();
    assert(await card.evaluate(el => document.activeElement === el));
    if (i === 1) {
      await card.evaluate(el => el.scrollIntoView({block:"center",inline:"center"}));
      const before = await p.evaluate(() => scrollY);
      await card.click({position:{x:8,y:8}});
      if (enabled && p.viewportSize().width === 1440) assert.equal(await p.evaluate(() => scrollY),before);
    } else await card.press(i === 2 && enabled ? "Space" : "Enter");
    if (enabled) {
      assert.equal(await p.evaluate(() => location.hash),"");
      assert.equal(await p.locator("[role=status]").textContent(),"JS active "+(i+3)+" / "+label);
      assert.equal(await p.locator("[data-record]:visible b").first().textContent(),label);
      assert.equal(await p.locator(".return").evaluate(el => document.activeElement === el),i !== 1);
      if (i === 1) assert(await card.evaluate(el => document.activeElement === el));
      await p.locator(".return").click();
      assert(await card.evaluate(el => document.activeElement === el));
    } else if (archive) {
      assert.equal(await p.evaluate(() => location.hash),"#lineage-e"+i);
      assert.equal(await p.locator(".records :target").textContent(),label);
    } else {
      assert.equal(await p.evaluate(() => location.hash),"");
      assert.equal(await p.locator("[role=status]").textContent(),"Static only");
    }
  }
}

async function exercise(f,enabled,touch = false) {
  const status = f.locator("[role=status]");
  assert.equal(await status.textContent(),enabled ? "JS ready 3" : "Static only");
  if (enabled) {
    const a = f.getByRole("button",{name:"Inspect A",exact:true});
    const b = f.getByRole("button",{name:"Inspect B",exact:true});
    if (touch) {
      await a.tap();
      assert.equal(await f.getByRole("tooltip").count(),0);
    } else {
      await a.focus();
      assert.equal(await f.getByRole("tooltip").count(),1);
      await a.press("Escape");
      assert.equal(await f.getByRole("tooltip").count(),0);
      await a.press("Enter");
    }
    const first = await status.textContent();
    assert.equal(first,"JS active 1 / Item A");
    await f.locator(".rail > summary").click();
    if (touch) await b.tap(); else await b.press("Enter");
    assert.equal(await f.locator(".rail").evaluate(e => e.open),true);
    assert.equal(await f.getByRole("tooltip").count(),0);
    assert.equal(await status.textContent(),"JS active 2 / Item B");
    results.transitions.push(["JS ready 3",first,await status.textContent()]);
    await f.locator(".return").press("Enter");
    assert(await b.evaluate(el => el === document.activeElement));
  }
  assert.equal(await f.locator("#lineage-levels > legend").textContent(),
    "Levels. Choose one to filter the index immediately below.");
  const displays = () => f.locator(".levels section").evaluateAll(nodes => nodes.map(el => getComputedStyle(el).display));
  for (const i of [0,1,2]) {
    const pick = f.locator(".pick-"+i);
    if (touch) await pick.tap();
    else await f.locator(i ? ".pick-"+(i-1) : ".all").press("ArrowRight");
    assert(await pick.isChecked());
    assert.deepEqual(await displays(),[0,1,2].map(n => n === i ? "block" : "none"));
    assert.equal(await f.locator(".levels section:visible h3").textContent(),"Level "+(i+1)+" (1)");
    assert(await f.locator(".lane-"+i+" rect").evaluateAll(rects => rects.length && rects.every(rect => {
      const s = getComputedStyle(rect);
      return s.stroke === "rgb(37, 99, 235)" && s.strokeWidth === "3px";
    })));
    assert.equal(await f.locator(".records article:visible").count(),3);
    assert.equal(await f.locator(".ledger > ol > li:visible").count(),4);
    if (!touch) {
      assert(await pick.evaluate(el => el === document.activeElement));
      await pick.press("Tab");
      assert(await f.locator(".level-"+i+" summary").first().evaluate(el => el === document.activeElement));
    }
  }
  await f.locator(".all").check();
  assert.deepEqual(await displays(),["block","block","block"]);
  const noPan = async () => assert(await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await f.locator(".read").check();
  await noPan();
  const original = await f.locator("svg").boundingBox();
  await f.locator(".plus").check();
  await noPan();
  assert(Math.abs((await f.locator("svg").boundingBox()).width-original.width*1.2)<1);
  await f.locator(".fit").check();
  await noPan();
  assert(await f.locator(".port").evaluate(e => e.scrollWidth === e.clientWidth));
  await f.locator(".level-0 summary").first().press("Enter");
  assert(await f.locator(".level-0 details .hover").isVisible());
  await links(f);
}

async function checkTips(p) {
  const prior = "lineage-index lineage-levels";
  await p.setContent(fixture.replace('data-key="e0" hidden','data-key="e0" aria-describedby="'+prior+'" hidden'));
  for (const i of [0,2]) {
    const button = p.locator(".trigger button").nth(i);
    const tip = p.getByRole("tooltip");
    await button.focus();
    const box = await button.boundingBox();
    const popup = await tip.boundingBox();
    assert(Math.abs(box.x-popup.x)<1 && Math.abs(box.y+box.height-popup.y)<1);
    assert.equal(await button.getAttribute("aria-describedby"),(i ? "" : prior+" ")+"lineage-tip-e"+i);
    await button.press("Escape");
    assert.equal(await tip.count(),0);
    assert.equal(await button.getAttribute("aria-describedby"),i ? null : prior);
    await button.press("Tab");
    await button.hover();
    await tip.hover();
    await p.waitForTimeout(200);
    assert.equal(await tip.count(),1);
    await p.mouse.move(0,0);
    await tip.waitFor({state:"hidden"});
    await button.focus();
    await button.press("Tab");
    await tip.waitFor({state:"hidden"});
    assert.equal(await button.getAttribute("aria-describedby"),i ? null : prior);
  }
}

async function printFromSelection(p, mode) {
  if (mode === "preview") assert.equal(await p.locator("[data-record]:visible").count(),1);
  await p.locator(".pick-1").check();
  await p.locator(".plus").check();
  await p.locator("details").evaluateAll(nodes => nodes.forEach(el => el.open = false));
  await p.emulateMedia({media:"print",forcedColors:"none"});
  assert.equal(await p.locator(".levels section:visible").count(),3);
  assert.equal(await p.locator("tbody tr:visible").count(),47);
  assert.equal(await p.locator(".rail:visible,button:visible").count(),0);
  const pdf = await p.pdf({format:"A4"});
  save(mode+".pdf",pdf);
  const verify = printed => {
    for (const text of ["Reading 44","Measured before validation.","Coverage review","Sheet 1, B2–B45","Link blocked"])
      assert(printed.replace(/\s+/g," ").includes(text),mode+" print missing "+text);
  };
  verify(await p.locator("body").innerText());
  const extracted = spawnSync("pdftotext",["-","-"],{input:pdf,encoding:"utf8"});
  if (extracted.error?.code === "ENOENT" && !out) {
    console.warn("Install pdftotext for PDF extraction. Checked Chromium print layout text only.");
  } else {
    if (extracted.error) throw extracted.error;
    assert.equal(extracted.status,0,extracted.stderr);
    verify(extracted.stdout);
  }
  await p.emulateMedia({media:"screen",colorScheme:"light"});
}

// The harness observes the document before the first interaction-index read.
// No instrumentation is included in the saved or distributed file.
async function observe() {
  globalThis.receipt = { reads:0, mutations:0, violations:0, messages:0 };
  addEventListener("securitypolicyviolation",() => receipt.violations++);
  addEventListener("message",() => receipt.messages++);
  const parse = JSON.parse;
  JSON.parse = function (s,...args) {
    if (typeof s === "string" && s.startsWith('{"version":"1.0","revision":')) {
      receipt.reads++;
      receipt.svg = document.querySelector("svg");
      new MutationObserver(rows => receipt.mutations += rows.length).observe(receipt.svg,
        {attributes:true,childList:true,subtree:true,characterData:true});
    }
    return parse(s,...args);
  };
}
async function sandbox(html,enabled,touch = false) {
  const p = await browser.newPage({hasTouch:touch,viewport:{width:touch ? 390 : 1440,height:900}});

  await p.route("**/*",r => { results.requests.push(r.request().url()); return r.abort(); });
  p.on("pageerror",e => results.errors.push(e.message));
  p.on("console",m => { if (m.type()==="error" && enabled) results.errors.push(m.text()); });
  const escaped = html.replaceAll("&","&amp;").replaceAll('"',"&quot;");
  // Chrome 159 crashes creating an opaque srcdoc under the initial about:blank
  // (SiteInstanceImpl: has_site_). Give the parent a site, served entirely in memory.
  const host = "https://preview.invalid/";
  await p.route(host,route => route.fulfill({contentType:"text/html",
    body:`<iframe width="100%" height="800" sandbox="${enabled ? "allow-scripts" : ""}" srcdoc="${escaped}"></iframe>`,
  }),{times:1});
  await p.goto(host);
  const f = p.frames()[1];
  await f.waitForSelector("main");
  await f.waitForLoadState();
  assert.equal(await f.evaluate(() => origin),"null");
  if (enabled) await f.evaluate(() => {
    globalThis.observed = document.querySelector("svg");
    globalThis.changed = 0;
    new MutationObserver(rows => changed += rows.length).observe(observed,
      {attributes:true,childList:true,subtree:true,characterData:true});
  });
  await exercise(f,enabled,touch);
  if (enabled && touch) {
    const card = f.locator("svg [role=button]").last();
    await card.tap();
    assert.equal(await f.locator("[role=status]").textContent(),"JS active 3 / Item C");
    await f.locator(".return").tap();
    assert(await card.evaluate(el => document.activeElement === el));
  }
  if (!enabled) {
    const original = await f.evaluateHandle(() => document);
    const url = await f.evaluate(() => location.href);
    assert.equal(url,"about:srcdoc");
    const cards = f.locator("svg [role=button]");
    assert.equal(await cards.count(),3);
    assert.equal(await f.locator("[href]").count(),0);
    for (const card of await cards.all()) {
      for (const action of ["Enter","tap"]) {
        if (action === "Enter") await card.press("Enter");
        else await card.tap();
        assert.equal(await f.evaluate(() => location.href),url);
        assert(await f.evaluate(doc => document === doc && !!doc.querySelector("main"),original));
        assert.equal(await f.locator(".records article").count(),3);
      }
    }
    results.frames.push({mode:html === control ? "control" : "preview",scripts:false,url,
      unchangedDocument:true,cards:3,actions:["Enter","tap"]});
    await original.dispose();
  }
  assert.equal(await f.evaluate(() => document.URL),"about:srcdoc");
  if (enabled) {
    assert.deepEqual(await f.evaluate(() => [observed === document.querySelector("svg"), changed]),[true,0]);
  }
  await p.close();
}

try {
  for (const width of [1440,390,320,720,360]) for (const enabled of [true,false]) {
    const p = await browser.newPage({viewport:{width,height:width === 1440 ? 900 : 844},
      javaScriptEnabled:enabled,reducedMotion:"reduce"});
    p.on("pageerror",e => results.errors.push(e.message));
    await p.route("**/*",r => { results.requests.push(r.request().url()); return r.abort(); });
    if (enabled) await p.evaluate(observe);
    await p.setContent(fixture);
    const fits = async () => assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),"overflow "+width);
    await fits();
    if ([1440,390,320].includes(width)) await firstPaint(p,width,enabled);
    assert.equal(await p.locator("tbody tr").count(),47);
    assert.equal(await p.locator(".ledger > ol > li").count(),4);
    assert.equal(await p.locator(".records").getByText("Reading 44",{exact:true}).count(),1);
    if (out && [1440,390].includes(width)) {
      const file = join(out,`${width}-scripts-${enabled?"on":"off"}`);
      await p.screenshot({path:file+".png",fullPage:true});
      await p.screenshot({path:file+"-viewport.png"});
    }
    await exercise(p,enabled);
    if ([1440,390,320].includes(width)) await activateCards(p,enabled);
    if (enabled) assert.deepEqual(await p.evaluate(() => [receipt.reads,receipt.mutations,
      receipt.svg === document.querySelector("svg"),receipt.violations,receipt.messages]),[1,0,true,0,0]);
    await fits();
    if (width === 1440 && enabled) {
      for (const colorScheme of ["light","dark"]) {
        await p.emulateMedia({colorScheme});
        await p.locator(".port").focus();
        const min = await p.evaluate(contrast);
        results.contrast[colorScheme] = min;
        assert(min.text >= 4.5 && min.graphics >= 3 && Number.isFinite(min.graphics),JSON.stringify(min));
      }
      await p.emulateMedia({forcedColors:"active"});
      await fits();
      await printFromSelection(p,"preview");
      await accessibility(p);
      await checkTips(p);
    }
    await p.close();
  }
  const measured = prepareExplorer(coverageExample.document,{...coverageExample.options,format:"m3"});
  const m3Page = await browser.newPage({viewport:{width:1440,height:900},javaScriptEnabled:false});
  await m3Page.setContent(measured.render().html);
  // Sweep measured rows so the expanded case does not compare every pair.
  function textOverlaps(texts) {
    const rows = texts.map(t => ({box:t.getBBox(),text:t.textContent})).sort((a,b)=>a.box.y-b.box.y);
    const collisions = [];
    for (const [i,{box:a,text}] of rows.entries()) {
      for (let j=i+1;j<rows.length && rows[j].box.y<a.y+a.height;j++) {
        const b = rows[j].box;
        if (a.x<b.x+b.width && b.x<a.x+a.width && a.y<b.y+b.height)
          collisions.push([text,rows[j].text]);
      }
    }
    return collisions;
  }
  assert.equal(await m3Page.locator("svg [data-entity-card]").count(),3);
  assert.deepEqual(await m3Page.locator(".port svg text").evaluateAll(textOverlaps),[]);

  const optional = structuredClone(example);
  optional.lineage.lanes[1].optional = true;
  // A fresh document clears the preceding export's style hash policy.
  await m3Page.goto("about:blank");
  await m3Page.setContent(prepareExplorer(optional).render().html);
  const toggle = m3Page.getByRole("checkbox",{name:"Show Level 2"});
  for (const shown of [false,true,false]) {
    await toggle.setChecked(shown);
    for (const media of ["screen","print"]) {
      await m3Page.emulateMedia({media});
      const state = shown ? "extra" : "base";
      for (const parent of [".port",".ledger",".ledger > ol > li:first-child"]) {
        assert.deepEqual(await m3Page.locator(parent+" > :is(.base,.extra):visible").evaluateAll(
          nodes => nodes.map(n => n.className)),[state]);
      }
      assert.equal(await m3Page.locator(".port svg:visible").getByText("Item B",{exact:true}).count(),Number(shown));
    }
    await m3Page.emulateMedia({media:"screen"});
  }

  const expanded = structuredClone(example);
  const fields = expanded.entities[2].attributes.slice(0,12);
  for (let i=0;i<824;i++) expanded.entities.push({
    id:"extra"+i,label:"Reading "+i,laneId:"l"+(1+i%3),attributes:fields,
  });
  await m3Page.goto("about:blank");
  await m3Page.setContent(prepareExplorer(expanded,{format:"m3"}).svg);
  const runs = m3Page.locator("svg text");
  assert(await runs.count() >= 824*25);
  assert.deepEqual(await runs.evaluateAll(textOverlaps),[]);
  await m3Page.close();

  const covered = prepareExplorer(coverageExample.document,coverageExample.options).render("preview");
  for (const width of [320,390,1440]) {
    const page = await browser.newPage({viewport:{width,height:844},reducedMotion:"reduce"});
    await page.setContent(covered.html);
    const labels = ["/// ? Missing source","···· Partial","— Not applicable","─┤ ├─ Not covered"];
    for (const [index,label] of labels.entries()) {
      const marks = page.locator(`svg [data-link="${index+1}"] text`).filter({hasText:label});
      assert.equal(await marks.count(),index === 3 ? 2 : 1);
      assert(await marks.first().isVisible());
      assert(await page.locator(".legend span").filter({hasText:label}).isVisible());
    }
    assert(await page.locator("svg [data-link] text").evaluateAll(texts => {
      const rows = texts.filter(t => t.textContent.startsWith("Link ")).map(t => t.getBBox());
      const box = texts[0].ownerSVGElement.viewBox.baseVal;
      return rows.every((r,i) => r.x >= 0 && r.x+r.width <= box.width && r.y+r.height <= box.height &&
        (!i || r.y >= rows[i-1].y+rows[i-1].height));
    }));
    await page.locator("svg [data-key=e0]").press("Enter");
    assert.equal(await page.locator(".rail [data-record]:visible .coverage").first().locator("li").count(),4);
    assert.match(await page.locator(".rail [data-record]:visible").textContent(),/Within level 1 · North · Observations · Sheet 4/);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const colorScheme of ["light","dark"]) {
      await page.emulateMedia({colorScheme});
      const min = await page.evaluate(contrast);
      assert(min.text >= 4.5 && min.graphics >= 3,JSON.stringify(min));
      results.contrast["coverage-"+colorScheme] = min;
    }
    if (width === 1440) await accessibility(page);
    await page.close();
  }
  await sandbox(fixture,true);
  await sandbox(fixture,true,true);
  await sandbox(fixture,false,true);
  await sandbox(control,false,true);
  const p = await browser.newPage();
  p.on("pageerror",e => results.errors.push(e.message));
  const baseline = await browser.newPage({javaScriptEnabled:false});
  await baseline.setContent(control);
  await printFromSelection(baseline,"control");
  await baseline.close();
  const missingTrigger = fixture.replace(/class="trigger"(?=><button type="button" data-key="e1")/,"");
  assert.notEqual(missingTrigger,fixture);
  for (const bad of [missingTrigger,fixture.replace(preview.data,"{"),fixture.replace('"version":"1.0"','"version":"2"'),
    fixture.replace('data-revision="','data-revision="bad'),fixture.replace('data-key="e0"','data-key="bad"'),
    fixture.replace('"key":"e1"','"key":"e0"')]) {
    await p.setContent(bad);
    assert.equal(await p.locator("[role=status]").textContent(),"Static only. Check the data.");
    assert.equal(await p.locator("tbody tr").count(),47);
    assert.equal(await p.locator("button[data-key]:visible").count(),0);
    await p.locator("svg [role=button]").first().press("Enter");
    await p.locator("svg [role=button]").first().click();
    assert.equal(await p.locator("[role=status]").textContent(),"Static only. Check the data.");
    assert.equal(await p.locator("[data-record]:visible").count(),3);
  }
  // Fail after root listeners and the first trigger have already bound.
  const interrupted = await browser.newPage();
  interrupted.on("pageerror",e => results.errors.push(e.message));
  await interrupted.evaluate(() => {
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (name,...args) {
      if (name === "focus" && this.dataset?.key === "e2") throw new Error("Interrupted");
      return add.call(this,name,...args);
    };
  });
  await interrupted.setContent(fixture);
  assert.equal(await interrupted.locator("button[data-key]:visible").count(),0);
  await interrupted.locator("svg [role=button]").first().press("Enter");
  await interrupted.locator("svg [role=button]").first().click();
  assert.equal(await interrupted.locator("[role=status]").textContent(),"Static only. Check the data.");
  assert.equal(await interrupted.locator("[data-record]:visible").count(),3);
  await interrupted.close();
  const hostile = structuredClone(example);
  const label = "a[b] \" ' & </script> \u2028\u2029";
  hostile.entities[0].label = label;
  const companion = prepareExplorer(hostile,{gaps}).render("preview");
  await p.setContent(companion.html);
  assert.equal(await p.locator("script").count(),2);
  assert.equal(JSON.parse(companion.data).records[0].label,label);
  await p.locator("svg [role=button]").first().press("Enter");
  assert.equal(await p.locator(".choice").textContent(),label);
  assert.equal(await p.locator("[data-record]:visible b").first().textContent(),label);
  await p.setContent(fixture.replace("connect-src","script-src 'none'; connect-src"));
  await exercise(p,false);
  await p.close();
  const plain = await browser.newPage({javaScriptEnabled:false});
  await plain.setContent(ordinary);
  await links(plain);
  await activateCards(plain,false,true);
  await plain.locator('nav a').last().click();
  await plain.locator(".level-2 li b a").click();
  assert.equal(await plain.evaluate(() => location.hash),"#lineage-e2");
  await plain.locator(".records article").last().locator("a").last().click();
  assert.equal(await plain.evaluate(() => location.hash),"#lineage-levels");
  await plain.close();
  const cssOff = await browser.newPage({javaScriptEnabled:false});
  await cssOff.setContent(fixture.replace(/<style>[\s\S]*?<\/style>/,""));
  assert.equal(await cssOff.locator(".levels section:visible").count(),3);
  assert.equal(await cssOff.locator("tbody tr:visible").count(),47);
  await cssOff.close();
  // External-module integrity control only. The normal site packager belongs to M6.
  for (const state of ["good","corrupt","blocked"]) {
    const site = await browser.newPage();
    const sri = createHash("sha384").update(preview.js).digest("base64");
    const page = fixture.replace("<script>"+preview.js+"</script>",
      `<script type="module" src="/controller.mjs" crossorigin="anonymous" integrity="sha384-${sri}"></script>`)
      .replace("connect-src","script-src 'self'; connect-src");
    await site.route("**/*",route => {
      if (route.request().url().endsWith(".mjs")) return state === "blocked" ? route.abort() :
        route.fulfill({contentType:"text/javascript",body:preview.js+(state === "corrupt" ? " " : "")});
      return route.fulfill({contentType:"text/html",body:page});
    });
    await site.goto("https://example.invalid/");
    await exercise(site,state === "good");
    await site.close();
  }
  // Separate instance scopes must also work in one document, including radio groups.
  const twin = prepareExplorer(example,{scope:"peer",gaps}).render("preview");
  const both = await browser.newPage();
  const main = html => html.slice(html.indexOf("<main"),html.indexOf("</main>")+7);
  await both.setContent(main(fixture)+main(twin.html));
  await links(both);
  await both.locator("#peer button[data-key=e0]").hover();
  assert.equal(await both.getByRole("tooltip").count(),1);
  await both.locator("#peer button[data-key=e0]").click();
  assert(await both.locator("#lineage-read").isChecked());
  await both.locator("#lineage-fit").check();
  await both.locator("#peer-plus").check();
  assert(await both.locator("#lineage-fit").isChecked());
  assert.equal(await both.locator("#lineage [role=status]").textContent(),"JS ready 3");
  assert.equal(await both.locator("#peer [role=status]").textContent(),"JS active 1 / Item A");
  await both.close();
  assert.deepEqual(results.errors,[]);
  assert.deepEqual(results.requests,[]);

} finally {
  await browser.close();
}

// Exercise real Chromium page zoom in isolated profiles. Check the resulting
// CSS viewport as well as layout so an ignored preference cannot pass.
for (const zoom of [2,4]) {
  const dir = mkdtempSync(join(tmpdir(),"explorer-zoom-"));
  try {
    mkdirSync(join(dir,"Default"));
    const level = Math.log(zoom)/Math.log(1.2);
    const prefs = {partition:{default_zoom_level:{x:level,"0":level}}};
    writeFileSync(join(dir,"Default/Preferences"),JSON.stringify(prefs));
    const ctx = await chromium.launchPersistentContext(dir,{
      executablePath:process.env.CHROME_BIN || chromium.executablePath(),viewport:{width:1440,height:900},
    });
    try {
      const p = ctx.pages()[0];
      await p.goto(new URL("../../fixtures/ontology-explorer/preview.html",import.meta.url).href);
      const size = await p.evaluate(() => [innerWidth,document.documentElement.scrollWidth]);
      assert.deepEqual(size,[1440/zoom,1440/zoom]);
      await exercise(p,true);
    } finally { await ctx.close(); }
  } finally { rmSync(dir,{recursive:true,force:true}); }
}
console.log(results);
save("chromium.json",JSON.stringify(results,null,2)+"\n");
