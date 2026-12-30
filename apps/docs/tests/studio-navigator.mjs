import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { openBrowser } from "./studio/browser.mjs";

const url = new URL("/components/studio-navigator", process.env.STUDIO_URL ?? "http://127.0.0.1:4173");
const directory = process.env.STUDIO_NAVIGATOR_CAPTURES;
assert(directory, "Set STUDIO_NAVIGATOR_CAPTURES to the screenshot directory");
await mkdir(directory, { recursive: true });

const { browser, page } = await openBrowser();
const errors = [];
const outside = [];
page.on("pageerror", error => errors.push(error.message));
await page.route("**/*", route => {
  const request = route.request();
  const target = new URL(request.url());
  if (target.origin === url.origin) return route.continue();
  // The docs shell links its own font stylesheet before the demo mounts.
  if (target.hostname === "fonts.googleapis.com" && request.resourceType() === "stylesheet") return route.abort();
  outside.push(request.url());
  return route.abort();
});
await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: url.origin });
await page.addInitScript(() => localStorage.removeItem("st-docs-color-mode"));
page.setDefaultTimeout(15000);

const navigator = page.locator(".st-navigator");
const title = name => navigator.getByRole("heading", { name, exact: true }).first();
const button = (name, root = navigator) => root.getByRole("button", { name, exact: typeof name === "string" }).first();
const groups = navigator.locator(".st-navigator__group");
const detail = navigator.locator(".st-navigator__detail");
const search = () => navigator.getByRole("searchbox", { name: "Rechercher un objet" });
const source = value => page.getByRole("combobox", { name: "Source", exact: true }).selectOption(value);
const audience = value => page.getByRole("combobox", { name: "Public", exact: true }).selectOption(value);
const openHub = async () => {
  const start = Date.now();
  await search().fill("V-12");
  await button("Vanne V-12").click();
  await title("Vanne V-12").waitFor();
  console.log("V-12 open with search", Date.now() - start, "ms");
};

async function capture(name, width, mode) {
  await navigator.evaluate(element => {
    const scrollport = element.querySelector(".st-navigator__scroll");
    scrollport.scrollTop = 0;
    if (element.scrollWidth > element.clientWidth + 1) throw new Error("Navigator overflows its container");
    if (scrollport.scrollWidth > scrollport.clientWidth + 1) throw new Error("Navigator scrollport overflows horizontally");
    for (const control of element.querySelectorAll("button")) {
      if (!control.getClientRects().length) continue;
      if (Array.from(control.textContent.trim()).length > 15) throw new Error("Long button: " + control.textContent);
      if (parseFloat(getComputedStyle(control).fontSize) < 13) throw new Error("Button text below 13 px");
    }
  });
  assert.doesNotMatch(await navigator.innerText(), /attente/iu);
  await navigator.screenshot({ path: join(directory, `${width}-${mode}-${name}.png`), animations: "disabled" });
}

try {
  for (const width of [390, 1440]) {
    for (const mode of ["light", "dark"]) {
      await page.setViewportSize({ width, height: 960 });
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.goto(url.href, { waitUntil: "domcontentloaded" });
      await title("À regarder").waitFor();
      await button(/À arbitrer, 9 objets/u).waitFor();
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme.includes("dark")), mode === "dark");
      await capture("entry", width, mode);

      await button(/Vannes, 140 objets/u).click();
      await title("Vannes").waitFor();
      assert.equal(await navigator.getByRole("table").locator("tbody tr").count(), 50);
      await button("Suivante").click();
      await button("Précédente").waitFor();
      await button("Précédente").click();
      await button("Précédente").waitFor({ state: "detached" });
      await button("Accueil").click();
      await button(/À arbitrer, 9 objets/u).click();
      await title("À arbitrer").waitFor();
      assert.equal(await navigator.getByRole("table").locator("tbody tr").count(), 9);
      await capture("table", width, mode);
      await navigator.getByRole("combobox", { name: "Suite" }).selectOption({ label: "Arbitrée" });
      await navigator.getByText("31 objets", { exact: true }).waitFor();
      await title("Règles").waitFor();

      await search().fill("No matching garden object");
      await navigator.getByText("Aucun résultat", { exact: true }).waitFor();
      await search().fill("V-12");
      await button("Vanne V-12").waitFor();
      assert.equal(await navigator.getByRole("table").locator("tbody tr").count(), 1);
      await capture("search", width, mode);
      await button("Vanne V-12").click();
      await title("Vanne V-12").waitFor();
      const tablist = navigator.getByRole("tablist");
      if (width === 390) {
        await tablist.waitFor();
        assert.deepEqual(await tablist.getByRole("tab").allTextContents(), ["Fiche", "Voisins"]);
      } else {
        assert.equal(await tablist.count(), 0);
        await detail.getByRole("heading", { name: "Fiche" }).waitFor();
      }
      const total = new Intl.NumberFormat("fr").format(4300);
      await navigator.getByText(`${total} liens`, { exact: true }).first().waitFor();
      assert.equal(await groups.count(), 15);
      const groupCounts = await groups.locator(".st-navigator__group-summary strong").allTextContents();
      assert.equal(groupCounts.reduce((sum, count) => sum + Number(count.replace(/\D/gu, "")), 0), 4300);
      await button(/Voir rejetés, 2 liens rejetés/u).waitFor();
      await capture("object-v12", width, mode);

      const group = groups.filter({ has: page.getByRole("heading", { name: "pression relevée par", exact: true }) });
      await button(/^pression relevée par,/u, group).click();
      const lines = group.locator(".st-navigator__line");
      assert.equal(await lines.count(), 10);
      await button("Voir 50 de plus", group).click();
      await lines.nth(59).waitFor();
      assert.equal(await lines.count(), 60);
      const deduced = lines.filter({ has: page.locator(".st-navigator__state[data-line=dashed]") }).first();
      await button("Pourquoi ?", deduced).click();
      await deduced.getByText("The wording suggests this link with ambiguous grounding.").waitFor();
      await button("Copier", deduced).click();
      await page.waitForFunction(async () => (await window.navigator.clipboard.readText()).includes("Déduit"));
      await button(/Voir rejetés/u).click();
      const checked = groups.filter({ has: page.getByRole("heading", { name: "vérifiée par", exact: true }) });
      await button(/^vérifiée par,/u, checked).click();
      await checked.locator("[data-rejected]").nth(1).waitFor();
      assert.equal(await checked.locator("[data-rejected]").count(), 2);

      if (width === 390) await tablist.getByRole("tab", { name: "Fiche" }).click();
      await detail.getByText("4 bar", { exact: true }).waitFor();
      await detail.getByText("5 bar", { exact: true }).waitFor();
      await detail.getByText(/When is the next inspection/u).waitFor();
      assert.equal(await detail.locator(".st-navigator__fields > div").filter({ hasText: "Description" })
        .getByRole("button", { name: /Passage/u }).count(), 0);
      await capture("record", width, mode);
      await button("Passage 1", detail).click();
      await detail.getByText("The northern valve feeds the second bed.", { exact: true }).waitFor();
      await detail.getByText(/Garden sketch, page 2, upper right.*Zone/u).waitFor();
      await capture("passage", width, mode);
      await button("Source", detail).click();
      await detail.getByText("Source manquante", { exact: true }).waitFor();
      const inspection = detail.locator(".st-navigator__fields > div").filter({ hasText: "Inspection" });
      await button("Passage", inspection).click();
      await inspection.getByText(/Emplacement non fourni/u).waitFor();

      await audience("partner");
      await title("À regarder").waitFor();
      await openHub();
      const partnerTotal = new Intl.NumberFormat("fr").format(4257);
      await navigator.getByText(`${partnerTotal} liens`, { exact: true }).first().waitFor();
      assert.equal(await groups.count(), 14);
      assert.doesNotMatch(await navigator.innerText(), /Privet|970.731|Priorité|contrôlée par/u);
      await capture("partner", width, mode);
      const partnerContent = await navigator.locator(".st-navigator__centre").innerText();

      await source("service");
      await title("À regarder").waitFor();
      await openHub();
      assert.equal(await navigator.locator(".st-navigator__centre").innerText(), partnerContent);
      assert.doesNotMatch(await navigator.innerText(), /Privet|970.731|Priorité|contrôlée par/u);
      await audience("garden");
      await title("À regarder").waitFor();
      await openHub();
      await navigator.getByText(`${total} liens`, { exact: true }).first().waitFor();
      assert.equal(await groups.count(), 15);
      if (width === 390 && mode === "light") {
        await tablist.getByRole("tab", { name: "Voisins" }).press("Home");
        await detail.getByRole("heading", { name: "Fiche" }).waitFor();
        await tablist.getByRole("tab", { name: "Fiche" }).press("End");
        await button(/^pression relevée par,/u, group).click();
        const filter = group.getByRole("searchbox", { name: "Filtrer par nom" });
        await filter.fill("0006");
        const first = button("Relevé 0006", group);
        await first.evaluate(element => element.scrollIntoView({ block: "center" }));
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
        const scrollport = navigator.locator(".st-navigator__scroll");
        const position = await scrollport.evaluate(element => element.scrollTop);
        assert(position > 0, "The link should be below the top of the scrollport");
        await first.click();
        await title("Relevé 0006").waitFor();
        await button("Câble 0134", navigator.locator(".st-navigator__line")).click();
        await title("Câble 0134").waitFor();
        await button("Document 0010", navigator.locator(".st-navigator__line")).click();
        await title("Document 0010").waitFor();
        for (const name of ["Câble 0134", "Relevé 0006", "Vanne V-12"]) {
          await button("Retour").click();
          await title(name).waitFor();
        }
        assert.equal(await filter.inputValue(), "0006");
        await scrollport.evaluate((element, expected) => new Promise((resolve, reject) => {
          const started = performance.now();
          function check() {
            if (Math.abs(element.scrollTop - expected) <= 3) resolve();
            else if (performance.now() - started >= 1500) reject(new Error("V-12 scroll was not restored"));
            else requestAnimationFrame(check);
          }
          check();
        }), position);
      }
      await source("error");
      await navigator.getByRole("status").getByText("Données indisponibles").waitFor();
      await button("Réessayer").waitFor();
      await capture("error", width, mode);
      await source("local");
      await title("À regarder").waitFor();
      await page.getByRole("combobox", { name: "Langue" }).selectOption("en");
      await title("To review").waitFor();
      await navigator.getByRole("searchbox", { name: "Find an object" }).waitFor();
    }
  }
  assert.deepEqual(outside, []);
  assert.deepEqual(errors, []);
} finally {
  await page.close();
  await browser.close();
}
