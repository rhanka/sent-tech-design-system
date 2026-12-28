// Run against the bundled gallery. An optional prototype supplies the reference SVG for pixel checks.
import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import { inspect } from "./inspect.mjs";
const [folder, pattern = ".", reference] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const open = async path => {
  const page = await browser.newPage();
  page.on("pageerror", error => { console.error(error); process.exitCode = 1; });
  page.on("console", msg => { if (msg.type() === "error") { console.error(msg.text()); process.exitCode = 1; } });
  await page.route(/^https?:/, route => { process.exitCode = 1; return route.abort(); });
  await page.goto(pathToFileURL(resolve(path)).href);
  await page.evaluate(async () => { await document.fonts.load("16px Inter"); await globalThis.gallery?.ready; });
  return page;
};
const diff = (a,b) => {
  const x = PNG.sync.read(a), y = PNG.sync.read(b);
  if (x.width !== y.width || x.height !== y.height) return "size";
  let n = 0;
  for(let i=0; i<x.data.length; i+=4) if (x.data.readUInt32LE(i) !== y.data.readUInt32LE(i)) n++;
  return n;
};
try {
  const page = await open(resolve(folder, "index.html"));
  const proto = reference && await open(reference);
  await page.evaluate(inspect);
  // Drive the delegated DOM handlers with trusted browser input. Re-query the
  // control after every replan, including the focus restoration on keydown.
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const before = await page.evaluate(async () => {
      await gallery.show("workflow", "bpmn");
      const group = document.querySelector("#example optgroup:last-child");
      if (group?.label !== "Cas de notation BPMN" || [...group.children].some(o => !o.text || o.value === "feature-" + o.text))
        throw Error("BPMN example names");
      return document.querySelector("main svg").outerHTML;
    });
    const toggle = page.locator('[data-card="runtime"] [data-toggle]');
    const hit = toggle.locator("rect.hit");
    const box = await hit.boundingBox();
    if (!box || Math.min(box.width, box.height) < 43.99) throw Error("Undersized fold target");
    await hit.click({ timeout: 3000 });
    await page.locator('[data-card="planner"]').waitFor({ state: "detached", timeout: 3000 });
    if (await toggle.getAttribute("aria-expanded") !== "false") throw Error("Click to collapse");
    await toggle.focus();
    for (const key of ["Space", "Enter", "Space"]) {
      await page.keyboard.press(key);
      const expanded = key === "Space";
      await page.locator(`[data-card="runtime"] [data-toggle][aria-expanded="${expanded}"]:focus`).waitFor({ timeout: 3000 });
      if (await page.locator('[data-card="planner"]').count() !== Number(expanded)) throw Error("Fold visibility");
    }
    if (await page.locator("main svg").evaluate(svg => svg.outerHTML) !== before) throw Error("DOM fold round trip");
  }
  const pairs = await page.evaluate(() => gallery.names.flatMap(id => (["commande","relance"].includes(id) ? ["bpmn"] : gallery.modes).map(mode => [id, mode])));
  const results = [];
  for(const [id, mode] of pairs.filter(p => new RegExp(pattern).test(p.join("/")))) {
    if (id === "commande" && mode === "bpmn") {
      const replay = await page.evaluate(async () => {
        const stage = document.querySelector("main");
        const features = [...document.querySelectorAll("#example optgroup option")];
        for (const { value } of features) {
          const { facts, containers } = await gallery.show(value, "bpmn");
          const faults = INSPECT.drawing(stage, facts, containers);
          if (faults.length) throw Error(value + " " + faults.join(", "));
        }
        await gallery.show("feature-open-call", "bpmn");
        const call = stage.querySelector("[data-call]");
        call.focus();
        call.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        if (!document.querySelector("output").textContent.includes("payment")) throw Error("Call action");
        await gallery.show("commande", "bpmn");
        const button = document.querySelector("#arrange");
        const tree = stage.querySelector("svg").outerHTML;
        if (button.hidden || button.textContent !== "Ranger") throw Error("Missing Arrange");
        await button.onclick();
        if (tree === stage.querySelector("svg").outerHTML) throw Error("Arrange");
        await button.onclick();
        if (tree !== stage.querySelector("svg").outerHTML) throw Error("Restore positions");
        return features.length;
      });
      console.log(replay, "BPMN features, call action, arrange and restore");
    }
    const svg = proto && await proto.evaluate(([id, notation]) => {
      const stage = DOSSIER.stages.find(s => s.host.dataset.content === id.replace(/-arranged$/, ''));
      if (!stage) return;
      stage.set({ notation: id === "erd" && notation === "archimate" ? "atlas" : notation, layout: id === "order" || id.endsWith("-arranged") ? "workflow" : ["commande", "relance"].includes(id) ? "file" : id });
      return stage.markup();
    }, [id, mode]);
    for (const width of [1440,390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light","dark"]) {
        const key = [id, mode, width, theme].join("-");
        const { faults, count } = await page.evaluate(async ([id, mode, theme]) => {
          document.documentElement.dataset.colorMode = theme;
          const root = document.querySelector("main"), faults = [];
          let count = 0;
          const run = async (folds, stress) => {
            const { facts, markup, containers, closed } = await gallery.show(id.replace(/-arranged$/, ''), mode, folds, stress, id.endsWith('-arranged') ? 'workflow' : undefined);
            count++;
            for (const fault of new Set([...INSPECT.geometry(facts, markup, mode), ...INSPECT.drawing(root, facts, containers)]))
              faults.push([closed, stress, fault]);
            if (document.documentElement.scrollWidth > innerWidth) faults.push("horizontal scroll");
            return { markup, containers, closed };
          };
          const initial = await run();
          if (theme === "light") {
            for (const container of initial.containers) {
              const folded = await run(initial.closed.includes(container) ? initial.closed.filter(k => k !== container) : [...initial.closed, container]);
              if (folded.markup === initial.markup) faults.push("fold " + container);
            }
            if (initial.closed.length) await run([]);
            if (initial.containers.length > 1) await run(initial.containers);
            if (["workflow", "dataflow", "architecture", "lifecycle", "tree", "timeline"].includes(id))
              for (const closed of [[], ["accounts","prepare"]]) for (const long of [true, false]) await run(closed, long);
            if ((await run()).markup !== initial.markup) faults.push("restore");
          }
          return { faults, count };
        }, [id,mode,theme]);
        if (faults.length) { process.exitCode = 1; console.error(key,JSON.stringify(faults).slice(0,1800)); }
        const shot = () => page.locator("main").screenshot({ timeout: 6000 });
        const actual = await shot();
        writeFileSync(resolve(folder,key+".png"),actual);
        let pixels;
        if (svg) {
          await page.evaluate(svg => {
            const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
            if (doc.querySelector("parsererror")) throw Error("Invalid reference");
            document.querySelector("main").replaceChildren(document.importNode(doc.documentElement, true));
          },svg);
          const expected = await shot();
          pixels = diff(actual,expected);
          if (pixels !== 0) writeFileSync(resolve(folder,key+"-reference.png"),expected);
        }
        results.push({ key, count, faults, pixels });
      }
    }
    console.log(id,mode,results.slice(-4).map(r=>r.pixels),results.slice(-4).reduce((n,r)=>n+r.count,0),"checks");
    writeFileSync(resolve(folder,id+"-"+mode+".json"),JSON.stringify(results.slice(-4),null,2));
  }
  if (!results.length) throw Error("No fixtures selected");
} finally { await browser.close(); }
