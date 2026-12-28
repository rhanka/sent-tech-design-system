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
    const original = document.createElement("div");
    original.id = "origin";
    original.append(action);
    document.body.append(original);
    window.action = action;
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
  async function escapeReachesHost() {
    await page.evaluate(() => {
      window.hostEscape = false;
      window.addEventListener("keydown", event => {
        if (event.key === "Escape") window.hostEscape = !event.defaultPrevented;
      }, { once: true });
    });
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => window.hostEscape), true);
  }
  await escapeReachesHost();
  assert.equal(await page.evaluate(() => window.action === document.querySelector("#host #confirm")), true);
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
  // A DOM consumer can handle Escape in its own popup before the modal sees it.
  await page.evaluate(() => {
    const item = document.createElement("button");
    item.textContent = "Option";
    window.action.after(item);
    item.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      item.remove();
      window.action.focus();
    });
    item.focus();
  });
  await page.keyboard.press("Escape");
  assert.equal(await focused(), "confirm");
  await page.$eval("#host .st-modal__body", body => {
    body.insertAdjacentHTML("beforeend", '<div role="status">Lower progress</div>');
  });
  async function lowerExposed() {
    const { nodes } = await client.send("Accessibility.getFullAXTree");
    return nodes.some(node => !node.ignored && node.name?.value === "Lower progress");
  }
  assert.equal(await lowerExposed(), true);
  await page.click("#confirm");
  await buttons(["Cancel"]);
  assert.equal(await lowerExposed(), false);
  assert.equal(await page.$eval("main", branch => branch.inert), true);
  await page.$eval("#host", host => host.setAttribute("data-st-modal-allow", ""));
  assert.equal(await page.$eval("#host [role=dialog]", dialog => dialog.inert), true);
  assert.equal(await lowerExposed(), false);
  await page.$eval("#host", host => host.removeAttribute("data-st-modal-allow"));
  await page.keyboard.down("Shift");
  await page.keyboard.press("Tab");
  await page.keyboard.up("Shift");
  assert.equal(await focused(), "Cancel");
  await page.keyboard.press("Escape");
  assert.equal(await focused(), "confirm");
  assert.equal(await lowerExposed(), true);
  await buttons(["Close", "Confirm"]);
  await page.keyboard.press("Escape");
  await restored();
  assert.equal(await page.evaluate(() => window.action.isConnected || document.querySelector("#origin").hasChildNodes()), false);

  await page.click("#launch");
  assert.equal(await page.$eval("body", node => node.style.overflow), "hidden");
  await page.evaluate(() => {
    const portal = document.createElement("div");
    portal.id = "toast";
    portal.setAttribute("data-st-modal-allow", "");
    portal.style.cssText = "position:fixed;top:0;right:0;z-index:200";
    portal.innerHTML = '<button onclick="window.toasted = true">Undo</button>';
    document.body.append(portal);
    document.querySelector("header").insertAdjacentHTML("beforeend", `
      <div id="announcers">
        <div role="alert">Offline</div><div role="status">Ready</div>
        <div role="log">Log</div><div aria-live="polite">Progress</div>
        <div aria-live="off"><button>Silent</button></div>
        <div data-st-modal-allow><button>Nested</button></div><button>Other</button>
      </div>`);
  });
  await page.click("#toast button");
  assert.equal(await page.evaluate(() => window.toasted), true);
  await buttons(["Undo", "Nested", "Close", "Confirm"]);
  const tree = await client.send("Accessibility.getFullAXTree");
  for (const message of ["Offline", "Ready", "Log", "Progress"]) {
    assert.ok(tree.nodes.some(n => !n.ignored && n.name?.value === message), message);
  }
  await page.$eval("#toast", node => node.removeAttribute("data-st-modal-allow"));
  await buttons(["Nested", "Close", "Confirm"]);
  await page.evaluate(() => {
    document.querySelector("#toast").remove();
    document.querySelector("#announcers").remove();
    window.first.update({ preventDismiss: true, lockScroll: false });
  });
  assert.equal(await page.$eval("body", node => node.style.overflow), "");
  await page.mouse.click(2, 2);
  await escapeReachesHost();
  await buttons(["Confirm"]);
  await page.evaluate(() => {
    // Exercise the visibility fallback on engines without checkVisibility.
    Element.prototype.checkVisibility = undefined;
    const host = document.createElement("div");
    host.id = "shadow";
    host.attachShadow({ mode: "open" }).innerHTML = '<button>Shadow</button>';
    const footer = document.createElement("div");
    footer.innerHTML = `<div id="edit" contenteditable="">Edit</div>
      <div style="display:none"><button>Hidden</button></div>
      <button style="opacity:0">Transparent</button>
      <div style="opacity:0"><button>Transparent parent</button></div>`;
    window.first.update({ body: host, footer });
    document.querySelector("#edit").focus();
  });
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.shadowRoot?.activeElement?.textContent), "Shadow");
  await page.keyboard.down("Shift");
  await page.keyboard.press("Tab");
  await page.keyboard.up("Shift");
  assert.equal(await focused(), "edit");
  await page.$eval("#edit", edit => {
    edit.insertAdjacentHTML("afterend", '<button id="last">Last</button>');
    edit.insertAdjacentHTML("afterend", '<div style="opacity:0"><button>Invisible</button></div>');
  });
  await page.keyboard.press("Tab");
  assert.equal(await focused(), "last");
  await page.keyboard.down("Shift");
  await page.keyboard.press("Tab");
  await page.keyboard.up("Shift");
  assert.equal(await focused(), "edit");
  await page.evaluate(() => {
    document.querySelector("aside").setAttribute("inert", "changed");
  });
  // A later mutation must not overwrite the new restoration value.
  await page.evaluate(() => {
    document.querySelector("header").setAttribute("inert", "host");
    document.querySelector("#next").removeAttribute("inert");
    window.first.close();
  });
  assert.equal(await page.$eval("aside", n => n.getAttribute("inert")), "changed");
  assert.equal(await page.$eval("header", n => n.getAttribute("inert")), "host");
  assert.equal(await page.$eval("#next", n => n.hasAttribute("inert")), false);
  await page.evaluate(() => {
    document.querySelector("header").removeAttribute("inert");
    document.querySelector("aside").setAttribute("inert", "prior");
    document.querySelector("#next").setAttribute("inert", "sleeping");
    document.querySelector("#launch").focus();
    window.first.open({
      preventDismiss: false, body: "Review", footer: window.action, lockScroll: true,
      onclose: () => document.querySelector("#account").focus()
    });
  });
  await page.mouse.click(2, 2);
  assert.equal(await focused(), "account");
  await page.evaluate(() => window.first.update({ onclose: undefined }));
  await page.click("#launch");
  await page.click("#confirm");
  assert.equal(await page.evaluate(async () => {
    const pending = window.first.unmount();
    window.first.open();
    window.first.update({ title: "Disposed" });
    window.first.close();
    const same = pending === window.first.unmount();
    await pending;
    window.first.open();
    await window.first.unmount();
    return same && !document.querySelector("#host [role=dialog]");
  }), true);
  await buttons(["Cancel"]);
  await page.evaluate(() => window.second.unmount());
  await restored();
  assert.deepEqual(errors, []);
  console.log("Modal click, Tab, Shift+Tab, Escape, update, stacked unmount and AX checks passed");
} finally {
  await browser.close();
}
