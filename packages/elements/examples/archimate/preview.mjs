// Run from the worktree with the destination directory as the only argument.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { renderDossierDiagramSvg } from "@sentropic/design-system-elements/diagram-svg";
import { views } from "./loan.mjs";
import { descriptions, renderPanel } from "./panel.mjs";
import { fitCardText } from "./fit.mjs";
import { offline } from "./offline.mjs";

const dir = resolve(process.argv[2]);
await mkdir(dir, { recursive: true });
const theme = await readFile(new URL("../../../themes/css/sent-tech.css", import.meta.url), "utf8");
// Keep just the layer and connector colours used by the inline DS exports.
const colours = theme.split("@media")[1].split(":root[data-color-mode")[0];
const paint = css => [...css.matchAll(/--st-component-diagram(?:Archimate-\w+|Scene-linkStroke):[^;]+;/g)].map(m => m[0]).join("");
const css = await readFile(new URL("preview.css", import.meta.url), "utf8");
const panels = [...views].sort((a, b) => a.number - b.number)
  .map(view => renderPanel(view, renderDossierDiagramSvg(view)));
const page = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Le prêt d’outils · ArchiMate</title><style>:root{${paint(theme.split("@media")[0])}}@media(prefers-color-scheme:dark){:root{${paint(colours)}}}${css}</style>
<header><small>ARCHIMATE 3.2 &nbsp; / &nbsp; BIBLIOTHÈQUE D’OUTILS</small>
<h1>Le prêt d’outils</h1><nav id="vp-1" aria-label="1 · Cadre de navigation"><b>1 · Cadre de navigation</b>${[...views].sort((left,right)=>left.number-right.number).map(view => '<a href="#'+view.id+'">'+view.number+' · '+view.title+'</a>').join("")}<a href="focus.html">Dossier Focus hors ligne</a></nav>
<div class="legend"><span>Motivation</span><span>Stratégie</span><span>Métier</span><span>Application</span></div></header>
<main>${panels.join("")}</main>
<script>
for(const a of document.querySelectorAll("article")){
  const phone = matchMedia("(max-width:899px)").matches;
  const pan = a.querySelector(".pan");
  const zoom = a.querySelector(".zoom"), fold = a.querySelector(".fold");
  const labels = a.querySelector(".labels");
  if (labels) labels.onclick = () => labels.setAttribute("aria-pressed", String(!a.classList.toggle("unlabelled")));
  if (a.id === "vp-10") for (const sheet of pan.querySelectorAll(".expanded svg")) {
    const bounds = sheet.viewBox.baseVal;
    bounds.x -= 240;
    bounds.width += 240;
    sheet.removeAttribute("width");
    sheet.removeAttribute("height");
    sheet.parentElement.style.setProperty("--reading", Math.ceil(bounds.width * .86) + "px");
    const frame = key => sheet.querySelector('[data-scene-occurrence="occurrence:e.' + key + '"]');
    const top = key => frame(key).transform.baseVal.getItem(0).matrix.f;
    for (const [question, first, last] of [["Pour qui ?", "parties", "parties"], ["Pourquoi ?", "drivers", "findings"],
      ["Quoi ?", "goals", "goals"], ["Comment ?", "results", "requirements"], ["Avec quoi ?", "core", "core"]]) {
      const height = top(last) + frame(last).querySelector("rect").height.baseVal.value - top(first);
      const note = document.createElementNS(sheet.namespaceURI, "g");
      note.setAttribute("transform", "translate(-238 " + top(first) + ")");
      note.innerHTML = '<path d="M0 0H174L210 36V' + height + 'H0Z M174 0V36H210" fill="var(--panel)" stroke="var(--soft)" stroke-width="2"/>' +
        '<text x="105" y="' + (height / 2 + 9) + '" text-anchor="middle" font-size="28" font-weight="700" fill="var(--ink)">' + question + '</text>';
      sheet.append(note);
    }
  }
  if (!phone) (${fitCardText})(pan.querySelector(".wide.expanded svg"));
  const menu = a.querySelector("select");
  menu.selectedIndex = a.id === "vp-39" ? 4 : menu.length === 2 ? 0 : 1;
  const text = a.querySelector("details");
  let open;
  addEventListener("beforeprint", () => { open = text.open; text.open = true; });
  addEventListener("afterprint", () => { text.open = open; });
  const visible = key => [...pan.querySelectorAll('[data-scene-occurrence="occurrence:e.'+key+'"]')].find(el=>el.getClientRects().length);
  function offset(key){
    const box = visible(key)?.getBoundingClientRect();
    return box ? box.left + box.width / 2 - pan.getBoundingClientRect().left - pan.clientWidth / 2 : Infinity;
  }
  function jump(){
    if(a.classList.contains("read") && !a.classList.contains("closed")) pan.scrollLeft += offset(menu.value);
  }
  menu.onchange = jump;
  pan.onscroll = () => {
    if(!a.classList.contains("read") || a.classList.contains("closed")) return;
    const distance = entry => Math.abs(offset(entry.value));
    menu.value = [...menu.options].sort((a,b)=>distance(a)-distance(b))[0].value;
  };
  function resize(read) {
    a.classList.toggle("read",read);
    zoom.setAttribute("aria-pressed",String(read));
    zoom.textContent = read ? "Vue entière" : "Taille de lecture";
    pan.scrollLeft=0;
    jump();
  }
  resize(phone);
  zoom.onclick=()=>resize(!a.classList.contains("read"));
  fold.onclick=()=>{
    const folded = a.classList.toggle("closed");
    fold.setAttribute("aria-pressed",String(folded));
    jump();
    fold.textContent = folded ? "Déplier" : "Replier";
  };
  for(const item of a.querySelectorAll('[data-scene-occurrence^="occurrence:e.notify."]')){
    item.setAttribute("role","button");
    item.setAttribute("tabindex","0");
    item.setAttribute("aria-label","Repérer les deux notifications");
    item.onclick=()=>a.classList.toggle("highlight");
    item.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();item.onclick()}};
  }
}
</script></html>`;
const file = join(dir, "index.html");
await writeFile(file, page);
await offline(dir, descriptions);
const browser = await chromium.launch();
try {
  for (const width of [1440,390,360,412]) for (const colorScheme of ["light","dark"]) {
    const page = await browser.newPage({ viewport: { width, height: 940 }, colorScheme });
    await page.goto(pathToFileURL(file).href);
    for (const { id, number } of views) {
      const article = page.locator("#" + id);
      if (width === 1440 || width === 390) await article.screenshot({style: ".jump{position:static!important}", path: join(dir, id+"-"+width+"-"+colorScheme+".png")});
      const pan = article.locator(".pan");
      if (width === 1440 || width === 390) {
        // Compare the painted roles to r7 at fit in CSS pixels, after SVG scaling.
        await pan.locator(".expanded:visible [data-archimate-card]").evaluateAll(cards => {
          if (!cards.length) throw Error("Missing expanded cards");
          for (const card of cards) {
            const size = t => Number(t.getAttribute("font-size"));
            const kicker = card.querySelector('[data-archimate-role="kicker"]');
            const titles = [...card.querySelectorAll('[data-archimate-role="title"]')];
            const scale = card.getScreenCTM().a;
            const center = Number(card.dataset.archimateCard.split("x")[1]) / 2;
            const middle = titles.reduce((sum, t) => sum + Number(t.getAttribute("y")) - .35 * size(t), 0) / titles.length;
            if (size(kicker) * scale < 12.06 || size(titles[0]) * scale < 17.54 || Math.abs(middle - center) > .1 ||
                kicker.getBoundingClientRect().right > card.querySelector("[data-archimate-icon]").getBoundingClientRect().left + .5) {
              throw Error("Check card text for " + card.parentElement.dataset.sceneOccurrence);
            }
          }
        });
      }
      if (number === 23) {
        const active = article.locator("svg:visible");
        if (await active.count() !== 1 || await active.locator('[data-archimate-type="capability"]').count() !== 25) {
          throw Error("VP-23 must show one sheet with 25 capabilities");
        }
      }
      const toggle = article.locator(".labels");
      if (await toggle.count()) {
        const labels = pan.locator("[data-scene-label]:visible");
        const count = await labels.count();
        await toggle.click();
        if (!count || await labels.count()) throw Error(id+" label toggle");
        await toggle.click();
        if (await labels.count() !== count) throw Error(id+" missing labels");
      }
      if (width < 900 && !await pan.evaluate(p => p.scrollWidth > p.clientWidth)) throw Error(id+" missing local scroll");
      if (width < 900) {
        const menu = article.locator("select");
        const options = columns[number];
        for (const [index, key] of options.entries()) {
          await menu.selectOption(key);
          const card = article.locator('[data-scene-occurrence="occurrence:e.' + key + '"]:visible');
          const [frame, box] = await Promise.all([pan.boundingBox(), card.boundingBox()]);
          if (!box || box.x < frame.x - 1 || box.x + box.width > frame.x + frame.width + 1) throw Error(id+" hidden column "+key);
          if (width === 390) await article.screenshot({ style: ".jump{position:static!important}", path: join(dir, id+"-390-c"+(index+1)+"-"+colorScheme+".png") });
        }
        if (!await pan.evaluate(p => p.scrollLeft > 0)) throw Error(id+" column navigation");
        if (width === 390) {
          // Capture the entire local scroll surface at the phone's reading scale.
          await pan.evaluate(p => { p.scrollLeft = 0; p.style.maxWidth = "none"; p.style.width = p.scrollWidth+"px"; });
          await pan.screenshot({ style: ".jump{visibility:hidden!important}", path: join(dir, id+"-390-all-"+colorScheme+".png") });
          await pan.evaluate(p => { p.style.cssText = ""; });
        }
      }
      const text = article.locator("details").first();
      await text.locator("summary").click();
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error(id+" overflow");
      await text.locator("summary").click();
      if (number === 39) {
        await article.locator('[data-scene-occurrence="occurrence:e.notify.before"]:visible').press("Enter");
        if (await page.locator('.highlight [data-scene-occurrence*="notify."]:visible').count() !== 2) throw Error("notification");
      }
      await article.locator(".zoom").click();
      await article.locator(".fold").click();
      if (await article.locator(".folded svg:visible").count() !== 1) throw Error(id+" fold");
    }
    console.log(width, colorScheme, "OK");
    await page.close();
  }
  for (const width of [1440,390]) {
    const page = await browser.newPage({ viewport: { width, height: 940 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(pathToFileURL(join(dir, "focus.html")).href);
    const live = page.locator("[data-st-diagram-live]");
    const concept = live.locator('[data-archimate-concept="notify"]');
    await concept.first().waitFor({ state: "attached" });
    for (const index of [0,1]) {
      await concept.nth(index).press("Enter");
      if (await live.locator('[data-archimate-concept="notify"][aria-pressed="true"]').count() !== 2) throw Error("Focus identity");
      await concept.nth(index).press("Space");
    }
    const total = views.reduce((n,v) => n + Object.keys(v.scene.entities).length, 0);
    const cards = await live.locator("[data-archimate-type]").count();
    if (cards !== total || errors.length) throw Error("Focus replay "+cards+"/"+total+" "+errors.join());
    console.log("Focus",width,cards,"OK");
    await page.close();
  }
} finally { await browser.close(); }
