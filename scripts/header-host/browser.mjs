// Run through the repository lane's browser lock. Set CHROME or FIREFOX to use an installed binary.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, firefox, webkit } from "playwright-core";
import { buildFixture } from "./build.mjs";
import { fixtureServers } from "./server.mjs";

const names = (process.env.HEADER_FRAMEWORKS ?? "svelte,react,preact,vue,angular").split(",");
const engine = process.env.HEADER_BROWSER ?? "chromium";
const captureDir = process.env.HEADER_CAPTURES;
const profileDir = process.env.HEADER_BROWSER_TMP;
if (profileDir) process.env.TMPDIR = profileDir;
const lifecycleOnly = Boolean(process.env.HEADER_LIFECYCLE_ONLY);
const compatibilityOnly = engine !== "chromium" || Boolean(process.env.HEADER_COMPAT_ONLY);
const browser = await { chromium, firefox, webkit }[engine].launch({
  executablePath: { chromium: process.env.CHROME, firefox: process.env.FIREFOX, webkit: process.env.WEBKIT }[engine],
});
const screenshots = captureDir && engine === "chromium";
if (screenshots) await mkdir(captureDir, { recursive: true });

const sizes = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
];
const button = ".st-header__page-button";
const header = "#header-mount header.st-header";
const modeLabel = "Page navigation and actions";
const stateMessage = { ns: "sentropic.host.v2", type: "host.state", pinned: true };
const failures = [];

function optionsURL(origin, options) {
  return `${origin}/?${new URLSearchParams(options)}`;
}

async function hosted(page, servers, options = {}) {
  await page.goto(optionsURL(servers.host.origin, options));
  const frame = page.frames().find((f) => f.url().startsWith(servers.child.origin) && !f.url().endsWith("/third"));
  assert.ok(frame, "Cross-origin page iframe loaded");
  return frame;
}

async function ready(frame) {
  await frame.waitForFunction(() => window.firstFrame);
}

async function state(frame, next) {
  await frame.waitForFunction(([selector, value]) =>
    document.querySelector(selector)?.getAttribute("data-st-header-view") === value, [header, next]);
}

async function height(frame) {
  return frame.locator(header).evaluate((node) => node.getBoundingClientRect().height);
}

async function capture(page, name, key, size, mode) {
  if (screenshots && size.width !== 768)
    await page.screenshot({ path: resolve(captureDir, `${name}-${size.width}-${mode}-${key}.png`) });
}

async function check(name, item, run) {
  try {
    await run();
    console.log(`PASS      ${name} #${item}`);
  } catch (error) {
    failures.push([name, item, error]);
    console.error(`FAIL      ${name} #${item}: ${error.stack}`);
  }
}

async function standalonePrint(name, page, servers) {
  await check(name, "standalone print", async () => {
    await page.goto(optionsURL(servers.child.origin, { short: 1 }));
    await ready(page.mainFrame());
    await page.emulateMedia({ media: "print" });
    try {
      const traits = await page.locator(header).evaluate((node) => {
        const styles = () => [node, ...node.children].map((element) => {
          const css = getComputedStyle(element);
          return Object.fromEntries([...css].map((property) => [property, css.getPropertyValue(property)]));
        });
        const withHostPrint = styles();
        for (const sheet of document.styleSheets) {
          for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
            if (sheet.cssRules[i].name === "st-header-print") sheet.deleteRule(i);
          }
        }
        return { withHostPrint, withoutHostPrint: styles() };
      });
      assert.deepEqual(traits.withHostPrint, traits.withoutHostPrint);
      assert.ok(await page.getByRole("link", { name: "Overview" }).isVisible());
      assert.ok(await page.getByRole("button", { name: "Settings" }).isVisible());
      if (screenshots) {
        const path = resolve(captureDir, `${name}-print-standalone.pdf`);
        assert.ok((await page.pdf({ path })).length > 500);
      }
    } finally {
      await page.emulateMedia({ media: "screen" });
    }
  });
}

async function basics(name, page, servers, size, mode) {
  const label = `${name} ${size.width} ${mode}`;
  await check(label, 1, async () => {
    await page.goto(optionsURL(servers.child.origin, { mode }));
    await ready(page.mainFrame());
    assert.ok(await height(page.mainFrame()) > 0);
    assert.equal(await page.locator(button).count(), 0);
    assert.equal(await page.evaluate(() => window.hellos), 0);
    assert.equal(await page.locator(header).evaluate((node) => node.classList.contains("st-header--hosted")), false);
    await capture(page, name, "standalone", size, mode);
  });

  await check(label, 2, async () => {
    for (const content of ["bare", "empty"]) {
      const frame = await hosted(page, servers, { mode, content });
      await ready(frame);
      await state(frame, "collapsed");
      assert.equal(await height(frame), 0);
      assert.equal(await frame.locator(button).count(), 0);
      assert.equal(await frame.locator("html").evaluate((node) => node.style.getPropertyValue("--st-header-offset")), "0px");
    }
  });

  let frame;
  await check(label, 3, async () => {
    frame = await hosted(page, servers, { mode });
    await ready(frame);
    await state(frame, "collapsed");
    assert.equal(await height(frame), 0);
    const trigger = frame.getByRole("button", { name: modeLabel, exact: true });
    assert.equal(await trigger.count(), 1);
    assert.equal(await trigger.getAttribute("aria-controls"), await frame.locator(header).getAttribute("id"));
    assert.equal(await frame.locator("#page-header").count(), 1);
    const bounds = await trigger.boundingBox();
    assert.equal(bounds.width, 44);
    assert.equal(bounds.height, 44);
    assert.ok(bounds.x > size.width - 70 && bounds.y > size.height - 70);
    await capture(page, name, "pinned", size, mode);
    if (size.width === 390) await trigger.tap();
    else await trigger.click();
    await state(frame, "sheet");
    assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    assert.equal(await frame.locator(header).evaluate((el) => el.contains(document.activeElement)), true);
    const field = frame.getByRole("textbox", { name: "Page field" });
    await field.fill("Keep this value");
    await field.evaluate((el) => { el.dataset.sameNode = "true"; });
    await page.keyboard.press("Escape");
    await state(frame, "collapsed");
    assert.equal(await trigger.evaluate((el) => el === document.activeElement), true);
    await trigger.click();
    assert.equal(await field.inputValue(), "Keep this value");
    assert.equal(await field.getAttribute("data-same-node"), "true");
    await field.fill("");
    await page.keyboard.press("Escape");
    await trigger.click();
    await capture(page, name, "sheet", size, mode);
  });

  await check(label, 4, async () => {
    if (!frame) frame = await hosted(page, servers, { mode });
    await page.evaluate(() => window.setPinned(false));
    await state(frame, null);
    assert.ok(await height(frame) > 0);
    assert.equal(await frame.locator(button).count(), 0);
    assert.ok(await frame.getByRole("textbox", { name: "Page field" }).isVisible());
    assert.equal(await frame.locator("html").evaluate((node) => parseFloat(node.style.getPropertyValue("--st-header-offset"))), await height(frame));
    await capture(page, name, "detached", size, mode);
  });

  if (size.width === 1440 && mode === "light") {
    await check(name, 5, async () => {
      for (const hostState of ["pinned", "detached"]) {
        for (let i = 0; i < 10; i++) {
          const slow = await hosted(page, servers, { state: hostState, slow: i });
          await ready(slow);
          const first = await slow.evaluate(() => window.firstFrame);
          assert.equal(first.height === 0, hostState === "pinned", `${hostState} slow start ${i + 1}`);
          assert.equal(first.buttons, hostState === "pinned" ? 1 : 0);
        }
      }
    });
    await check(name, 6, async () => {
      for (const two of name === "svelte" ? ["instances", "copies"] : ["instances"]) {
        const pair = await hosted(page, servers, { two });
        await ready(pair);
        assert.equal(await pair.locator(button).count(), 1);
        assert.equal(await height(pair), 0);
        assert.ok(await pair.locator("#second-mount header.st-header").evaluate((node) => node.getBoundingClientRect().height) > 0);
        await pair.evaluate(() => window.demo.remove());
        await pair.waitForFunction(() => document.querySelector("#second-mount header")?.dataset.stHeaderView === "collapsed");
        assert.equal(await pair.locator(`#second-mount ${button}`).count(), 1);
        await pair.evaluate(() => window.demo.removeOther());
        await pair.waitForFunction((selector) => !document.querySelector(selector), button);
        await pair.evaluate(() => window.demo.extra());
        await pair.locator(button).waitFor();
        assert.equal(await pair.locator(button).count(), 1);
      }
    });
    await check(name, "live mode and supplied content", async () => {
      const live = await hosted(page, servers, { lang: "fr", preserve: "yes" });
      await ready(live);
      assert.ok(await height(live) > 0);
      await live.evaluate(() => window.demo.update({ hostMode: "auto" }));
      const french = live.getByRole("button", { name: "Actions et navigation de la page" });
      await french.waitFor();
      await live.evaluate(() => window.demo.update({ hostMode: "preserve" }));
      await french.waitFor({ state: "detached" });
      assert.ok(await height(live) > 0);

      const only = name === "svelte" ? "signin" : "children";
      for (const content of ["account", only, ...(name === "angular" ? [] : ["empty-action"])]) {
        const supplied = await hosted(page, servers, { content });
        await ready(supplied);
        assert.equal(await supplied.locator(button).count(), 1, content);
      }
    });
  }
}

async function lifecycle(name, page, servers) {
  for (const change of ["toggle", "key"]) {
    await check(name, `folded Header ${change}`, async () => {
      const frame = await hosted(page, servers);
      await ready(frame);
      const bar = frame.locator(header);
      const trigger = frame.locator(button);
      await trigger.waitFor();
      if (change === "toggle") {
        await frame.evaluate(() => window.demo.update({ hidden: true }));
        await bar.waitFor({ state: "detached" });
        await trigger.waitFor({ state: "detached" });
        await frame.evaluate(() => window.demo.update({ hidden: false }));
        await trigger.waitFor();
      } else {
        await bar.evaluate((node) => { node.dataset.replaced = "false"; });
        await frame.evaluate(() => window.demo.update({ key: 1 }));
        await frame.waitForFunction((selector) => {
          const bar = document.querySelector(selector);
          return bar?.dataset.stHeaderView === "collapsed" && !bar.hasAttribute("data-replaced");
        }, header);
      }
      assert.equal(await trigger.count(), 1);
    });
  }
}

async function scrollWitness(name, page, servers) {
  await check(name, 8, async () => {
    for (const sticky of [true, false]) {
      const frame = await hosted(page, servers, { state: "detached", sticky });
      await ready(frame);
      await frame.evaluate(() => window.scrollTo(0, 600));
      await frame.waitForFunction(() => scrollY === 600);
      const bar = await height(frame);
      const position = () => frame.locator("#line-4").evaluate((node) => ({ y: scrollY, top: node.getBoundingClientRect().top }));
      const before = await position();
      await page.evaluate(() => window.setPinned(true));
      await state(frame, "collapsed");
      await frame.evaluate(() => new Promise(requestAnimationFrame));
      const folded = await position();
      assert.equal(folded.y, 600, `folded sticky=${sticky}`);
      assert.ok(Math.abs(before.top - folded.top - bar) <= 1);
      await page.evaluate(() => window.setPinned(false));
      await state(frame, null);
      await frame.evaluate(() => new Promise(requestAnimationFrame));
      assert.deepEqual(await position(), before, `returned sticky=${sticky}`);
      await frame.waitForFunction(() => document.documentElement.style.getPropertyValue("overflow-anchor") === "");
    }
  });
}

async function extended(page, servers) {
  await check("svelte", 7, async () => {
    const frame = await hosted(page, servers, { state: "silent", early: 1 });
    await ready(frame);
    await state(frame, null);
    await frame.evaluate(() => window.scrollTo(0, 600));
    await page.waitForFunction(() => window.hellos === 4);
    assert.ok(await height(frame) > 0);
    const position = () => frame.locator("#line-4").evaluate((node) => node.getBoundingClientRect().top);
    const before = await position();
    await page.waitForTimeout(5000 - 1200);
    await page.evaluate((data) => window.send(data), stateMessage);
    await state(frame, "collapsed");
    await frame.evaluate(() => new Promise(requestAnimationFrame));
    assert.ok(Math.abs(await position() - before) <= 1);
  });

  await scrollWitness("svelte", page, servers);

  await check("svelte", 9, async () => {
    const frame = await hosted(page, servers, { state: "silent" });
    await ready(frame);
    await page.evaluate((data) => {
      window.send({ ...data, extra: true });
      const port = new MessageChannel().port1;
      window.send(data, [port]);
    }, stateMessage);
    const sibling = page.frames().find((f) => f.url().endsWith("/third"));
    await sibling.evaluate((data) => parent.frames[0].postMessage(data, "*"), stateMessage);
    await frame.evaluate((data) => {
      window.dispatchEvent(new MessageEvent("message", { data, source: parent }));
    }, stateMessage);
    await frame.evaluate(() => new Promise(requestAnimationFrame));
    assert.ok(await height(frame) > 0);
    await page.evaluate((data) => window.send(data), stateMessage);
    await state(frame, "collapsed");
  });

  await check("svelte", 10, async () => {
    const frame = await hosted(page, servers);
    await ready(frame);
    await frame.locator(button).click();
    const opener = frame.locator("[data-open-dialog]");
    for (const dismiss of ["escape", "backdrop"]) {
      await opener.click();
      await frame.locator("#modal-field").fill("Preference");
      if (dismiss === "escape") await page.keyboard.press("Escape");
      else await page.mouse.click(15, 100);
      await frame.locator("dialog").waitFor({ state: "hidden" });
      await state(frame, "sheet");
      await frame.waitForFunction(() => document.activeElement.matches("[data-open-dialog]"));
    }
  });

  await check("svelte", 11, async () => {
    const frame = await hosted(page, servers);
    await ready(frame);
    for (const [outside, expected] of [["#outside-heading", button], ["#outside-field", "#outside-field"]]) {
      await frame.locator(button).click();
      await frame.locator(outside).click();
      await state(frame, "collapsed");
      await frame.waitForFunction((selector) => document.activeElement.matches(selector), expected);
    }
  });

  await check("svelte", "followed links", async () => {
    const frame = await hosted(page, servers);
    await ready(frame);
    await frame.locator(button).click();
    const link = frame.getByRole("link", { name: "Overview" });
    await frame.evaluate(() => {
      document.addEventListener("click", (event) => {
        if (event.target.matches("nav a")) event.preventDefault();
      }, { once: true });
    });
    await link.click();
    await frame.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await frame.locator(header).getAttribute("data-st-header-view"), "sheet");
    await link.click();
    await state(frame, "collapsed");
    assert.equal(await frame.evaluate(() => location.hash), "#section-1");
    assert.equal(await frame.locator(button).evaluate((node) => node === document.activeElement), false);
  });

  await check("svelte", 12, async () => {
    await page.setViewportSize(sizes[2]);
    try {
      for (const printState of ["full", "pending", "collapsed", "sheet"]) {
        const frame = await hosted(page, servers, {
          state: printState === "full" ? "detached" : printState === "pending" ? "silent" : "pinned",
          "print-rules": 1,
          ...(printState === "pending" ? { early: 1, "hold-reveal": 1 } : {}),
        });
        await ready(frame);
        if (printState === "sheet") await frame.locator(button).click();
        await state(frame, printState === "full" ? null : printState);
        await page.emulateMedia({ media: "print" });
        const traits = await frame.locator(header).evaluate((node, buttonSelector) => {
          const css = getComputedStyle(node);
          const shown = [...node.children].filter((child) => getComputedStyle(child).display !== "none");
          const toggle = document.querySelector(buttonSelector);
          return {
            position: css.position, shadow: css.boxShadow, direction: css.flexDirection, wrap: css.flexWrap,
            border: css.borderTopWidth, padding: css.paddingTop, visibility: css.visibility,
            leading: shown.map((child) => child.classList.contains("st-header__leading")),
            trigger: toggle ? getComputedStyle(toggle).display : "none",
            rootPadding: getComputedStyle(document.documentElement).paddingBlockEnd,
          };
        }, button);
        assert.deepEqual(traits, { position: "static", shadow: "none", direction: "row", wrap: "nowrap",
          border: "0px", padding: "0px", visibility: "visible", leading: [true], trigger: "none", rootPadding: "0px" }, printState);
        const pdf = await page.pdf(screenshots ? { path: resolve(captureDir, `svelte-print-${printState}.pdf`) } : {});
        assert.ok(pdf.length > 500);
        await page.emulateMedia({ media: "screen" });
      }
    } finally {
      await page.emulateMedia({ media: "screen" });
      await page.setViewportSize(sizes[0]);
    }
  });

  await check("svelte", 13, async () => {
    const frame = await hosted(page, servers, { state: "silent", served: 1 });
    assert.equal(await height(frame), 0);
    await frame.waitForFunction(() => !document.documentElement.hasAttribute("data-st-host-pending"));
    assert.ok(await height(frame) > 0);
    const preserved = await hosted(page, servers, { state: "silent", served: 1, preserve: 1 });
    assert.ok(await height(preserved) > 0);
  });

  await check("svelte", 14, async () => {
    await page.setViewportSize(sizes[1]);
    try {
      const frame = await hosted(page, servers, { state: "detached" });
      await ready(frame);
      const details = await frame.locator(".st-header__navigation").evaluate((nav) => {
        const css = getComputedStyle(nav);
        return { wrap: css.flexWrap, overflow: css.overflowX, whiteSpace: css.whiteSpace,
          rows: new Set([...nav.children].map((link) => link.getBoundingClientRect().top)).size };
      });
      assert.deepEqual(details, { wrap: "nowrap", overflow: "auto", whiteSpace: "nowrap", rows: 1 });
    } finally { await page.setViewportSize(sizes[0]); }
  });

  await check("svelte", 15, async () => {
    const frame = await hosted(page, servers);
    await ready(frame);
    await frame.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = await frame.locator("#last").boundingBox();
    const toggle = await frame.locator(button).boundingBox();
    assert.ok(last.y + last.height < toggle.y);
    const short = await hosted(page, servers, { short: 1 });
    await ready(short);
    const clearance = await short.evaluate(() => ({
      extra: document.documentElement.hasAttribute("data-st-header-clearance"),
      scrolls: document.scrollingElement.scrollHeight > document.scrollingElement.clientHeight,
    }));
    assert.deepEqual(clearance, { extra: false, scrolls: false });
  });
}

async function compatibility(name, page, servers) {
  await check(`${name} ${engine}`, 2, async () => {
    const frame = await hosted(page, servers, { content: "bare" });
    await ready(frame);
    assert.equal(await height(frame), 0);
    assert.equal(await frame.locator(button).count(), 0);
  });
  await check(`${name} ${engine}`, 4, async () => {
    const frame = await hosted(page, servers);
    await ready(frame);
    await page.evaluate(() => window.setPinned(false));
    await state(frame, null);
    assert.ok(await height(frame) > 0);
    assert.equal(await frame.locator(button).count(), 0);
  });
  await scrollWitness(`${name} ${engine}`, page, servers);
}

try {
  for (const name of names) {
    const servers = await fixtureServers(name, await buildFixture(name));
    try {
      for (const size of (compatibilityOnly || lifecycleOnly) ? [sizes[0]] : sizes) {
        const page = await browser.newPage({ viewport: size, hasTouch: size.width === 390, isMobile: size.width === 390 });
        page.setDefaultTimeout(6000);
        page.on("pageerror", (error) => console.error(`${name}: ${error.stack}`));
        try {
          if (lifecycleOnly) await lifecycle(name, page, servers);
          else if (compatibilityOnly) await compatibility(name, page, servers);
          else {
            for (const mode of ["light", "dark"]) await basics(name, page, servers, size, mode);
            if (size.width === 1440) {
              await lifecycle(name, page, servers);
              await standalonePrint(name, page, servers);
            }
            if (name === "svelte" && size.width === 1440) await extended(page, servers);
          }
        } finally { await page.close(); }
      }
    } finally { servers.close(); }
  }
} finally {
  await browser.close();
}

if (failures.length) process.exitCode = 1;
