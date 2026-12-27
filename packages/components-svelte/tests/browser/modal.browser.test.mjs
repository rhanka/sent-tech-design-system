// Run after the Svelte package build, with CHROME_BIN pointing at Chromium.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import puppeteer from "puppeteer-core";

const source = await readFile(new URL("../../dist/browser/modal-dom.js", import.meta.url), "utf8");
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setContent(`
    <header><button id="account">Account</button></header>
    <main><button id="launch">Review</button><div id="host"></div></main>
    <aside inert="prior"><button>Disabled</button></aside><div id="next" inert="sleeping"></div>
  `);
  await page.evaluate(async code => {
    const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    const { mountModal } = await import(url);
    URL.revokeObjectURL(url);
    const action = document.createElement("button");
    action.id = "confirm";
    action.textContent = "Confirm";
    window.clicks = 0;
    document.querySelector("#account").onclick = () => window.clicks++;
    window.first = mountModal(document.querySelector("#host"), {
      title: "Stop", open: false, body: "Review changes", footer: action, dismissible: false
    });
    document.querySelector("#launch").onclick = () => window.first.open();
    action.onclick = () => {
      window.second = mountModal(document.querySelector("#next"), {
        title: "Sure?", closeLabel: "Cancel", body: "Last check", zIndex: 100
      });
    };
  }, source);
  const client = await page.createCDPSession();
  async function buttons(expected) {
    const { nodes } = await client.send("Accessibility.getFullAXTree");
    const names = nodes.filter(node => !node.ignored && node.role.value === "button").map(node => node.name.value);
    assert.deepEqual(names.sort(), expected.sort());
    console.log("Accessible buttons", names);
  }
  const focused = () => page.evaluate(() => document.activeElement.id || document.activeElement.getAttribute("aria-label"));
  const restored = async () => {
    assert.deepEqual(await page.$$eval("[inert]", nodes => nodes.map(n => n.getAttribute("inert"))), ["prior", "sleeping"]);
    assert.equal(await focused(), "launch");
    await buttons(["Review", "Account"]);
  };
  await page.click("#launch");
  assert.equal(await focused(), "Close");
  assert.equal(await page.$eval(".st-modal__backdrop", node => getComputedStyle(node).position), "fixed");
  await page.evaluate(() => {
    const late = document.createElement("button");
    late.textContent = "Late";
    document.body.append(late);
  });
  await buttons(["Close", "Confirm"]);
  assert.equal(await page.$eval("body > button", node => node.inert), true);
  await page.$eval("body > button", node => node.remove());
  await page.click("#account");
  assert.equal(await page.evaluate(() => window.clicks), 0);
  await page.evaluate(() => document.querySelector("#account").focus());
  assert.equal(await focused(), "Close");
  for (const id of ["confirm", "Close", "confirm"]) {
    await page.keyboard.press("Tab");
    assert.equal(await focused(), id);
  }
  await page.evaluate(() => window.first.update({ title: "Updated", dismissible: true }));
  assert.equal(await focused(), "confirm");
  await page.click("#confirm");
  await buttons(["Cancel"]);
  await page.keyboard.down("Shift");
  await page.keyboard.press("Tab");
  await page.keyboard.up("Shift");
  assert.equal(await focused(), "Cancel");
  await page.keyboard.press("Escape");
  assert.equal(await focused(), "confirm");
  await buttons(["Close", "Confirm"]);
  await page.keyboard.press("Escape");
  await restored();

  await page.click("#launch");
  await page.click("#confirm");
  await page.evaluate(() => window.first.unmount());
  await buttons(["Cancel"]);
  await page.evaluate(() => window.second.unmount());
  await restored();
  assert.deepEqual(errors, []);
  console.log("Modal click, Tab, Shift+Tab, Escape, update, stacked unmount and AX checks passed");
} finally {
  await browser.close();
}
