import assert from "node:assert/strict";

// The native process and sequence renderers start with smaller CSS-sized
// type. A lower theme ceiling catches any unconditional "zoom = 1" override.
export async function sceneSizes(browser, url) {
  const page = await browser.newPage();
  // The first-paint CI job builds Svelte and Vue. With all five dists built,
  // --compiled-ports also exercises the other readers on their two profiles.
  const hosts = ["svelte", "vue"];
  if (process.argv.includes("--compiled-ports")) hosts.push("preact", "react", "angular");
  try {
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    page.on("requestfailed", request => errors.push(request.url() + " " + request.failure()?.errorText));
    await page.setViewport({ width: 1440, height: 810 });
    for (const host of hosts) for (const mode of ["", "&presentation", "&token=0.6"]) {
      const native = host === "svelte" || host === "vue";
      await page.goto(url + "?sizes&host=" + host + mode);
      await page.waitForSelector(native ? "#sequence figure svg.st-diagramSequence" : "#archimate figure [data-scene-occurrence]", { timeout: 20000 }).catch(async e => {
        throw Error([host, mode, e.message, await page.evaluate(() => document.body.innerText.slice(0, 600)), ...errors].join(" "));
      });
      for (const width of [1440, 1920]) {
        await page.setViewport({ width, height: width * 9 / 16 });
        const profiles = native ? ["generic", "archimate", "process", "sequence"] : ["generic", "archimate"];
        for (const profile of profiles) {
          const section = "#" + profile;
          for (const fullscreen of [false, true]) {
            const button = section + " button.st-diagramSceneFigure-fullscreen";
            if (fullscreen) await page.click(button);
            await page.waitForFunction((selector, active) =>
              !!document.querySelector(selector + " figure[data-fullscreen]") === active, {}, section, fullscreen);
            const report = await page.$eval(section, async root => {
              await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
              const read = target => {
                const heading = [...target.querySelectorAll("text, .st-diagramCard-title")].find(t =>
                  ["Portail", "Client"].includes(t.textContent.trim()));
                if (!heading) throw Error(root.id + " no title in " + target.outerHTML.slice(0, 500));
                const header = heading.parentElement.querySelector("[data-sequence-header]");
                const card = header ?? heading.closest("[data-scene-occurrence]");
                const { width, height } = card.getBoundingClientRect();
                const scale = heading instanceof SVGElement ? heading.getScreenCTM().a : width / card.offsetWidth;
                return { width, height, title: parseFloat(getComputedStyle(heading).fontSize) * scale };
              };
              const figure = root.querySelector("figure");
              return { live: read(figure), svg: read(root.querySelector(".static")), percent: figure.dataset.zoomReadout };
            });
            const context = [host, mode, width, profile, fullscreen, JSON.stringify(report)].join(" ");
            assert.equal(report.percent, "100", context);
            for (const m of [report.live, report.svg]) {
              assert.ok(m.width > 0 && m.width <= 285.25 && m.height > 0 && m.height <= 124.05, context);
              assert.ok(m.title > 0 && m.title <= 20.01, context);
              if (mode.includes("token") && ["process", "sequence"].includes(profile)) assert.ok(m.title < 14, context);
            }
            assert.ok(Math.abs(report.live.title - report.svg.title) < .05, context);
            if (fullscreen) {
              await page.click(button);
              await page.waitForFunction(() => !document.querySelector("figure[data-fullscreen]"));
            }
          }
        }
        console.log("DiagramSceneFigure and SVG", host, width, mode || "inline", "and fullscreen passed");
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
