// Run against the built docs, one Chromium page at a time.
// node scripts/ontology-graph.mjs <origin> <evidence-directory>
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { chromium } from "playwright-core";

const [, , origin, folder] = process.argv;
await mkdir(folder, { recursive:true });
const browser = await chromium.launch();
const errors = [];
const palettes = {};
const path = name => join(folder, name + ".png");

async function palette(page) {
  // Resolve color-mix and OKLCH through the browser before checking sRGB contrast.
  return page.evaluate(() => {
    const style = getComputedStyle(document.querySelector(".st-ontologyGraph"));
    const ctx = document.createElement("canvas").getContext("2d");
    return Object.fromEntries(["text","shaft","outline","defaultFill","objectPlate","dataPlate",
      "classFill","datatypeFill","datatypeText","datatypeStroke","selected","focus","qualifier"].map(name => {
      ctx.fillStyle = style.getPropertyValue("--st-component-ontologyGraph-" + name);
      ctx.fillRect(0,0,1,1);
      return [name, Array.from(ctx.getImageData(0,0,1,1).data)];
    }));
  });
}

function contrast(p) {
  const luminance = rgb => rgb.slice(0,3).reduce((total,n,i) => {
    const c = n/255;
    return total + [0.2126,0.7152,0.0722][i]*(c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4);
  },.05);
  for (const [fg,bgs] of Object.entries({
    text:["defaultFill","classFill","objectPlate","dataPlate"], datatypeText:["datatypeFill"],
    qualifier:["defaultFill"], outline:["defaultFill","classFill"], datatypeStroke:["defaultFill","datatypeFill"],
    shaft:["defaultFill"], selected:["defaultFill"], focus:["defaultFill"]
  })) for (const bg of bgs) {
    const r = luminance(p[fg]) / luminance(p[bg]);
    assert.ok(Math.max(r,1/r) >= (["text","datatypeText","qualifier"].includes(fg) ? 4.5 : 3), fg + "/" + bg);
  }
}

async function check(width, mode) {
  const phone = width <= 390;
  const page = await browser.newPage({
    viewport: {width, height: phone ? 844 : 900}, colorScheme:mode, hasTouch:phone, reducedMotion:"reduce"
  });
  page.setDefaultTimeout(7000);
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(origin + "/components/ontology-graph", {waitUntil:"networkidle"});
  const shot = name => page.screenshot({path:path(width+"-"+mode+"-"+name), animations:"disabled"});
  const hits = page.locator("[data-hit]");
  const cardTitle = page.locator("[data-entity-card-title]");
  const title = async () => {
    return await page.locator("[data-entity-card-kind]").count()
      ? cardTitle.innerText() : page.locator(".st-entityInspector__title").innerText();
  };
  const control = name => page.locator(".controls").getByRole("button",{name,exact:true});
  const counts = async (symbols, paths) => {
    assert.equal(await page.locator(".drawing .shaft").count(),paths);
    assert.equal(await hits.count(),symbols+paths);
  };
  const activate = el => phone ? el.tap() : el.click();
  const readCard = async name => {
    await cardTitle.waitFor({state:"visible"});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    if (!phone) await page.locator('[data-explorer-pane="right"][data-collapsed="false"]').waitFor();
    assert.equal(await title(),name);
    const clipped = await page.locator(".card").evaluate(card =>
      [...card.querySelectorAll("*")].filter(el => el.clientWidth &&
        (el.scrollWidth > el.clientWidth+1 || el.scrollHeight > el.clientHeight+1))
        .map(el => [el.className,el.scrollWidth,el.clientWidth,el.innerText]));
    assert.deepEqual(clipped,[],name+" card clips "+clipped);
  };
  const action = label => page.getByRole("button",{name:"Explore " + label,exact:true});
  const positions = () => page.locator('[data-kind="class"]').evaluateAll(els => els.map(e => e.getAttribute("transform")));
  const initial = await positions();
  assert.equal(initial.length,5);
  assert.equal(await page.locator(".drawing .hollow").count(),2);
  assert.equal(await page.locator(".drawing .inner").count(),3);
  await counts(7,7);
  assert.equal(await page.locator(".drawing [tabindex='0']").count(),1);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const checkInk = async () => {
    const failures = await page.locator(".drawing").evaluate(svg => {
      const errors = [];
      for (const text of svg.querySelectorAll("text:not(.mono)")) {
        const b = text.getBBox();
        const parent = text.parentElement;
        const rect = parent.querySelector(".plate,.terminal");
        const circle = parent.querySelector("circle.inner,circle.class");
        if (rect) {
          const box = rect.getBBox();
          if (b.x < box.x + 4 || b.x + b.width > box.x + box.width - 4 ||
              b.y < box.y + 4 || b.y + b.height > box.y + box.height - 4) errors.push(text.textContent);
        } else {
          const radius = Number(circle.getAttribute("r"));
          if (Math.hypot(b.width/2, Math.max(-b.y,b.y+b.height)) + 4 > radius) errors.push(text.textContent);
        }
      }
      return errors;
    });
    assert.deepEqual(failures,[]);
  };
  await checkInk();
  const fit = await page.locator(".percent").textContent();
  await shot("en");
  await activate(control("Read"));
  assert.equal(await page.locator(".percent").textContent(),"100%");
  await shot("read");
  await activate(control("Zoom in"));
  assert.equal(await page.locator(".percent").textContent(),"125%");
  await activate(control("Fit"));
  assert.equal(await page.locator(".percent").textContent(),fit);
  await activate(control("Reset"));
  if (!phone) {
    palettes[mode] = await palette(page);
    contrast(palettes[mode]);
    if (mode === "dark") assert.notDeepEqual(palettes.light.defaultFill,palettes.dark.defaultFill);
    assert.equal(await page.locator("html").getAttribute("data-st-theme"), "sent-tech");
    await page.getByRole("button",{name:"Docs theme"}).click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({state:"hidden"});
    await readCard("Book");
    await action("Volume").focus();
    await page.keyboard.press("Enter");
    await readCard("Volume");
    await page.locator(".toolbar button").last().click();
    await readCard("Book");
    assert.ok(await action("Volume").evaluate(el => el === document.activeElement));
    await page.locator('[data-explorer-collapse="right"]').click();
  }
  const holds = page.locator('[data-kind="object"]').filter({hasText:"holds"});
  await activate(holds.locator(".plate"));
  await readCard("holds");
  assert.deepEqual(await page.locator("[data-entity-card-name]").allInnerTexts(),["Domain · Library","Range · Book"]);
  await shot("holds");
  await activate(action("Library"));
  await readCard("Library");
  await activate(page.locator(".back button").first());
  await readCard("holds");
  if (phone) await activate(page.locator(".back button").last());
  const uses = [];
  for (const end of await page.locator('[data-kind="terminal"]').all()) {
    await activate(end);
    await readCard("xsd:string");
    uses.push(await page.locator(".actions button").first().getAttribute("aria-label"));
    if (phone) await activate(page.locator(".back button").last());
  }
  assert.equal(new Set(uses).size,2);
  const filters = page.locator(".filters input");
  await activate(filters.first());
  await counts(5,5);
  assert.equal(await page.locator(".details").getByText("Datatypes hidden").count(),1);
  await activate(filters.last());
  await counts(5,4);
  await activate(filters.first());
  await counts(7,6);
  await activate(filters.last());
  await counts(7,7);
  assert.deepEqual(await positions(),initial);
  await activate(control("Reset"));
  await page.getByRole("button",{name:"FR",exact:true}).click();
  await page.evaluate(() => scrollTo(0,0));
  await checkInk();
  await shot("fr");
  assert.deepEqual(await positions(),initial);
  if (!phone) {
    await readCard("Livre");
    await control("Lire").click();
    assert.equal(await page.locator(".percent").textContent(),"100%");
    const active = page.locator('.drawing [tabindex="0"]');
    await active.focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await readCard("Œuvre");
    await page.keyboard.press("ArrowRight");
    assert.notEqual(await active.getAttribute("aria-label"),"Classe · Œuvre");
    await page.keyboard.press("Control+k");
    await page.keyboard.type("Volume");
    await page.locator("[data-explorer-result]").first().click();
    await readCard("Volume");
    await page.locator('[data-explorer-collapse="left"]').click();
    for (const hit of await hits.all()) {
      await hit.focus();
      await page.keyboard.press("Space");
      await readCard(await title());
    }
    await control("Réinitialiser").click();
    await page.emulateMedia({forcedColors:"active"});
    await shot("forced");
  }
  await page.close();
  console.log(width,mode,"passed");
}

try {
  for (const mode of ["light","dark"]) for (const width of [1440,390]) await check(width,mode);
  await check(320,"light");
  assert.deepEqual(errors,[]);
  const digest = createHash("sha256").update(JSON.stringify(palettes)).digest("hex");
  assert.equal(digest,"83e6158391a6b1a755c6ba72e2febe47e87e9ceb1e6dc0a60089c7648a5805fd",
    "Compiled Sent Tech palette changed. Review the resolved Chromium 148 colours and contrast.");
  await writeFile(join(folder,"palette.json"), JSON.stringify({chromium:browser.version(),digest,palettes},null,2));
  console.log("Palette",digest);
} finally { await browser.close(); }
