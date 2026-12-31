import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { serve } from "./serve.mjs";

const json = file => JSON.parse(readFileSync(file, "utf8"));
const action = id => '[data-action="' + id + '"] button';
const field = id => '[data-field="' + id + '"] :is(input,select)';
const card = id => '[data-card="' + id + '"]';
const edit = ".st-diagramView-edit button";
const panel = ".st-diagramView-panel";
const stage = ".st-diagramView-stage";
const idle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const fixture = json("packages/diagram-canvas/tests/editor/trace-input.json");

async function reference() {
  const { outputFiles } = await build({ entryPoints: ["packages/diagram-canvas/tests/editor/trace.ts"], bundle: true, write: false,
    platform: "node", format: "cjs", target: "node22" });
  const mod = { exports: {} };
  new Function("module", "exports", "require", outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
  const { trace, playTrace } = mod.exports;
  const frames = {};
  for (const lang of ["fr", "en"]) {
    frames[lang] = [];
    for await (const frame of playTrace(fixture, lang)) frames[lang].push(frame);
  }
  return { trace, frames };
}

async function captureState(page) {
  return page.evaluate(() => {
    const svg = document.querySelector(".st-diagramView-stage > svg"), stage = svg.parentElement;
    const state = window.editorTest?.state;
    const cards = [...svg.querySelectorAll("[data-card]")];
    const rect = svg.getBoundingClientRect(), origin = stage.getBoundingClientRect();
    const number = value => Math.round(value * 1000) / 1000;
    // Ignore framework hydration markers and attribute order. Compare the
    // geometry, text, accessible names and every painted shape in DOM order.
    const drawing = [...svg.querySelectorAll("*")].map(node => [
      node.localName, node.children.length ? null : node.textContent,
      [...node.attributes].filter(a => !a.name.startsWith("_ng") && a.name !== "style" && a.name !== "aria-current")
        .map(a => [a.name, a.value]).sort(), node.style.cssText,
    ]);
    const active = document.activeElement;
    return { names: cards.map(c => c.getAttribute("aria-label")), ids: cards.map(c => c.dataset.card),
      camera: [svg.getAttribute("viewBox"), ...[rect.left - origin.left, rect.top - origin.top, rect.width,
        rect.height, stage.scrollLeft, stage.scrollTop, svg.getScreenCTM().a].map(number)],
      focus: active.closest("[data-card]")?.dataset.card ?? active.closest("[data-action]")?.dataset.action ??
        active.closest("[data-field]")?.dataset.field ?? active.localName,
      selection: svg.querySelector('[aria-current="true"]')?.dataset.card, drawing,
      snapshot: state?.controller?.snapshot(), writes: state?.writes, journal: window.editorTest?.journal(),
      events: state?.snapshots.map(s => [s.sequence, s.head.projectDigest, s.dirty]),
      controls: [...document.querySelectorAll("main button, main .st-field__label, main [role=status], main [role=alert]")]
        .map(el => [el.getAttribute("aria-label") ?? el.innerText.trim(), !!el.disabled,
          el.getAttribute("aria-pressed"), el.getAttribute("aria-expanded"),
          el.closest(".st-tooltip")?.querySelector('[role="tooltip"]')?.textContent,
          [...el.querySelectorAll("svg > *")].map(n => [n.localName, ...n.getAttributeNames()
            .filter(a => !a.startsWith("_ng")).sort().map(a => [a, n.getAttribute(a)])])]),
      fields: [...document.querySelectorAll("main input, main select")]
        .map(el => [el.value, Array.from(el.options ?? [], o => [o.label, o.disabled])]),
    };
  });
}

async function reachable(page) {
  const issue = await page.evaluate(() => {
    if (document.documentElement.scrollWidth > innerWidth) return "horizontal page overflow";
    const touch = matchMedia("(pointer: coarse), (max-width: 600px)").matches;
    for (const control of document.querySelectorAll("button, select, input")) {
      const b = control.getBoundingClientRect();
      const size = touch || control.hasAttribute("data-handle") ? 44 : 36;
      if (b.width && (Math.min(b.width, b.height) < size - .01 || b.left < -.01 || b.right > innerWidth + .01))
        return [control.outerHTML.slice(0, 200), b.toJSON()];
      if (!b.width || !control.classList.contains("st-iconButton")) continue;
      const label = control.getAttribute("aria-label");
      if (b.width !== size || b.height !== size || !label || control.textContent.trim() ||
          control.closest(".st-tooltip")?.querySelector('[role="tooltip"]')?.textContent !== label ||
          !control.querySelector('svg[aria-hidden="true"] > *') || !parseFloat(getComputedStyle(control).borderWidth))
        return ["icon", label, size, b.toJSON(), control.closest(".st-tooltip")?.outerHTML.slice(0, 950)];
    }
    return document.querySelector("main").innerText.match(/(occurrence|relation|entity|view):|business-actor|generic@|archimate@/)?.[0] ?? null;
  });
  assert.equal(issue, null, JSON.stringify(issue));
}

async function worldDrag(page, start, end, touch) {
  const [a, b] = await page.locator(stage).evaluate((el, points) => {
    const svg = el.querySelector("svg");
    const m = svg.getScreenCTM();
    return points.map(p => {
      const {x,y} = new DOMPoint(p.x, p.y).matrixTransform(m);
      return { x, y };
    });
  }, [start, end]);
  if (touch) {
    const cd = await page.context().newCDPSession(page);
    const send = (type, points) => cd.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await send("touchStart", [a]);
    await send("touchMove", [b]);
    await send("touchEnd", []);
    await cd.detach();
  } else {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 3 });
    await page.mouse.up();
  }
}

async function screenDrag(page, grip, destination, touch, dragging = async () => {}) {
  await grip.scrollIntoViewIfNeeded();
  const bounds = await grip.boundingBox();
  const a = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const b = await destination(a);
  if (touch) {
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] });
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [b] });
      await dragging();
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } finally { await session.detach(); }
  } else {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 3 });
    await dragging();
    await page.mouse.up();
  }
  await idle(page);
}

async function linkGestures(page, shot, width, lang, notation) {
  const handles = kind => page.locator(`[data-handle][data-kind="${kind}"]`);
  const snapshot = () => page.evaluate(() => editorTest.state.controller.snapshot());
  const sequence = async () => (await snapshot()).sequence;
  let initial = await sequence();
  const frames = [];
  const capture = async step => {
    await idle(page);
    const { project, sequence } = await snapshot();
    frames.push([step, sequence, project]);
    await shot(step);
  };
  const link = page.locator(`${stage} [data-link][tabindex]`).first();
  const drawingId = await link.getAttribute("data-link");
  await link.press("Enter");
  assert.equal(await page.locator("[data-handle-guide]").count(), 0, "handles have no guide lines");
  const end = await handles("source").evaluate(el => {
    const dot = getComputedStyle(el, "::before");
    return [dot.width, dot.height, dot.borderRadius];
  });
  assert.equal(end[0], end[1]);
  assert.equal(end[2], "50%");
  const endBox = await handles("source").boundingBox();
  assert.equal(endBox.width, 44);
  assert.equal(endBox.height, 44);
  const shaft = link.locator("[data-link-hit]");
  await shaft.scrollIntoViewIfNeeded();
  const exposedShaft = () => shaft.evaluate(el => {
    const svg = el.ownerSVGElement, matrix = svg.getScreenCTM();
    const points = [...Array(el.points.numberOfItems)].map((_, i) => el.points.getItem(i));
    const center = point => new DOMPoint(point.x, point.y).matrixTransform(matrix);
    const controls = Array.from(svg.parentElement.querySelectorAll("[data-handle]"), button => {
      const b = button.getBoundingClientRect(), style = getComputedStyle(button);
      return { x: b.x + 22 + (parseFloat(style.getPropertyValue("--st-link-handle-x")) || 0),
        y: b.y + 22 + (parseFloat(style.getPropertyValue("--st-link-handle-y")) || 0), kind: button.dataset.kind };
    });
    const candidates = points.slice(1).flatMap((b, i) => {
      const a = points[i];
      const midpoint = center({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      return [.5, .4, .6, .3, .7, .26, .74, .22, .78, .15, .85].map(t => ({
        point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, midpoint,
      }));
    });
    const at = candidates.find(({ point, midpoint }) => {
      const p = center(point);
      const midDistance = Math.abs(midpoint.x - p.x) <= 22 && Math.abs(midpoint.y - p.y) <= 22
        ? Math.hypot(midpoint.x - p.x, midpoint.y - p.y) : Infinity;
      return document.elementFromPoint(p.x, p.y)?.closest("[data-link]") === el.parentElement &&
        controls.every(c => c.kind === "segment" || Math.abs(c.x - p.x) > 22 || Math.abs(c.y - p.y) > 22 ||
          Math.hypot(c.x - p.x, c.y - p.y) > midDistance);
    })?.point;
    return at && [at, { x: at.x, y: at.y + 24 / matrix.a }];
  });
  let routeDrag = await exposedShaft();
  if (!routeDrag && width < 600 && notation === "archimate") {
    // At phone fit the name can fill the gap between the two cards.
    await screenDrag(page, handles("name"), at => ({ ...at, y: at.y + 44 }), true);
    assert.equal(await sequence(), initial + 1, "move the name to expose the shaft");
    initial++;
    routeDrag = await exposedShaft();
  }
  assert(routeDrag, "fixture has an exposed shaft to drag");
  const [onShaft, bendAt] = routeDrag;
  await worldDrag(page, onShaft, bendAt, width < 600);
  await idle(page);
  assert.equal(await page.locator(stage).evaluate(el => getComputedStyle(el).outlineStyle), "none",
    "a pointer drag does not ring the drawing");
  assert.equal(await sequence(), initial + 1, "insert bend is one edit");
  await capture("bend");
  await handles("bend").first().press("ArrowRight");
  await handles("name").press("F2");
  const editing = page.locator(`${stage} textarea`);
  await editing.fill("AB");
  await editing.press("End");
  await editing.press("Backspace");
  assert.equal(await editing.inputValue(), "A", "Backspace edits the field while it has focus");
  assert.equal(await sequence(), initial + 2, "Backspace in a field leaves the bend alone");
  await editing.press("Escape");
  await handles("bend").first().press("Backspace");
  assert.equal(await sequence(), initial + 3, "move and delete are separate edits");

  const role = notation === "bpmn" ? "target" : "source";
  const replacement = await page.evaluate(({ id, role }) => {
    const controller = editorTest.state.controller;
    const project = controller.snapshot().project;
    const view = project.views[editorTest.props.editing.binding.activeViewId];
    const old = view.relationOccurrences[id].endpoints.find(e => e.role === role).occurrence;
    return controller.reconnectTargets(id, role).find(o => o.legal && o.occurrence !== old)?.occurrence;
  }, { id: drawingId, role });
  assert(replacement, "fixture has a different legal end");
  const allowed = page.locator(card(replacement));
  await screenDrag(page, handles(role), async () => {
    const box = await allowed.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, width < 600, async () => {
    await allowed.and(page.locator('[data-reconnect-target="allowed"]')).waitFor();
    const preview = page.locator("[data-gesture-preview]");
    assert.equal(await preview.count(), 1);
    assert.equal((await preview.getAttribute("points")).trim().split(/\s+/).length, 2);
    assert.match(await preview.getAttribute("mask"), /^url\(#.+\)$/);
    assert.equal(await page.locator("[data-replaced-link]").count(), 1);
    assert.equal(await page.locator(`[data-label="${drawingId}"]`).evaluate(el => getComputedStyle(el).visibility), "hidden");
    const targetBorders = await page.locator('[data-reconnect-target="allowed"]').evaluateAll(cards => cards.map(card => {
      const outline = card.querySelector("[data-reconnect-outline]");
      const border = [...card.querySelectorAll("rect, circle, ellipse, polygon, path")].find(el =>
        el !== outline && el.getAttribute("stroke") && el.getAttribute("stroke") !== "none");
      const geometry = el => {
        const { x, y, width, height } = el.getBBox();
        return [x, y, width, height, el.getAttribute("rx")];
      };
      return [getComputedStyle(outline).stroke, geometry(outline), geometry(border)];
    }));
    const previewInk = await preview.evaluate(el => getComputedStyle(el).stroke);
    assert.notEqual(previewInk, "none");
    assert.deepEqual([...new Set(targetBorders.map(([stroke]) => stroke))], [previewInk]);
    for (const [, outline, border] of targetBorders) assert.deepEqual(outline, border);
    assert.equal(await page.locator(stage).evaluate(el => getComputedStyle(el).outlineStyle), "none",
      "reconnecting with a pointer does not ring the drawing");
    await capture("reconnect-allowed");
  });
  assert.equal(await sequence(), initial + 4, "reconnection is one edit");
  const afterReconnect = await snapshot();
  const activeViewId = await page.evaluate(() => editorTest.props.editing.binding.activeViewId);
  const edge = afterReconnect.project.views[activeViewId].relationOccurrences[drawingId];
  if (notation === "atlas") assert.equal(edge.waypoints?.length ?? 0, 0, "reconnection preserves automatic routing");
  await handles(role).press("Enter");
  await page.locator(card(replacement)).press("Enter");
  assert.deepEqual(await snapshot(), afterReconnect);
  assert.equal(await page.locator(stage + " [role=alert]").innerText(), "");
  await handles(role).press("Enter");
  const noOp = card(replacement);
  const refused = page.locator(`${stage} [data-reconnect-target="refused"]:not(${noOp})`).first();
  const beforeRefusal = await snapshot();
  const refusedId = await refused.getAttribute("data-card");
  const expectedRefusal = await page.evaluate(({ drawingId, role, refusedId }) =>
    editorTest.state.controller.reconnectTargets(drawingId, role).find(o => o.occurrence === refusedId)?.reasons[0]?.message,
  { drawingId, role, refusedId });
  await refused.press("Enter");
  assert.deepEqual(await snapshot(), beforeRefusal, "refusing an end leaves the journal unchanged");
  const notice = page.locator(stage + " [role=alert]");
  await notice.filter({ hasText: expectedRefusal }).waitFor({ timeout: 3000 });
  const refusal = await notice.innerText();
  assert.equal(await page.locator(".st-diagramView-panel [role=alert]").count(), 0);
  assert.equal(refusal, expectedRefusal);
  assert.match(refusal, /^[^.!?]{1,120}[.!?]$/u);
  await capture("reconnect-refused");
  if (process.env.EDITOR_CHECK_NOTICE) {
    await page.waitForTimeout(3000);
    assert.equal(await notice.innerText(), expectedRefusal);
    await page.waitForFunction(() => document.querySelector(".st-diagramView-reconnectNotice").textContent === "",
      undefined, { timeout: 1800 });
  }

  if (width < 600) await screenDrag(page, handles("name"), a => ({ ...a, y: a.y + 16 }), true);
  else await handles("name").press("ArrowDown");
  await capture("name-moved");
  const name = page.locator(`${stage} textarea`);
  const pill = page.locator(`${stage} [data-label="${drawingId}"] > rect`);
  const drawn = await pill.boundingBox();
  await handles("name").press("F2");
  const editorBox = await name.boundingBox();
  for (const side of ["x", "y", "width", "height"]) {
    assert(Math.abs(editorBox[side] - drawn[side]) < 1, "the field starts at the painted pill " + side + " " + JSON.stringify({ drawn, editorBox }));
  }
  await name.fill("A much longer drawing name");
  assert((await name.boundingBox()).width > editorBox.width, "growing the text grows the pill");
  await name.fill("Discard this");
  await name.press("Escape");
  await idle(page);
  assert.equal(await sequence(), initial + 5);
  await handles("name").press("F2");
  await name.fill(lang === "fr" ? "Vérifier" : "Review");
  const font = await name.evaluate((field, id) => {
    const text = [...field.parentElement.querySelectorAll("[data-label]")].find(label => label.dataset.label === id)?.querySelector("text");
    return [parseFloat(field.style.fontSize), parseFloat(getComputedStyle(text).fontSize) * text.getScreenCTM().a];
  }, drawingId);
  assert(Math.abs(font[0] - font[1]) < .2, "the field matches the drawn font size");
  await name.press("End");
  await name.press("Shift+Enter");
  await name.press("1");
  assert.equal(await name.inputValue(), lang === "fr" ? "Vérifier\n1" : "Review\n1");
  const fieldBox = await name.boundingBox();
  assert(fieldBox.x >= 0 && fieldBox.x + fieldBox.width <= width, "name field fits the screen");
  await capture("name-edited");
  await name.press("Enter");
  assert.equal(await sequence(), initial + 6);
  const saved = await snapshot();
  await page.press(stage, "Control+z");
  assert.deepEqual((await snapshot()).project, frames.at(-1)[2]);
  await page.press(stage, "Control+Shift+z");
  assert.deepEqual((await snapshot()).project, saved.project);
  await idle(page);
  const painted = page.locator(`${stage} [data-label="${drawingId}"] text`)
    .filter({ hasText: lang === "fr" ? "Vérifier" : "Review" }).first();
  await painted.scrollIntoViewIfNeeded();
  const paintedBox = await painted.boundingBox();
  await page.mouse.dblclick(paintedBox.x + paintedBox.width / 2, paintedBox.y + paintedBox.height / 2);
  await name.fill(lang === "fr" ? "Vérifié" : "Reviewed");
  await page.focus(edit);
  await idle(page);
  assert.equal(await sequence(), initial + 9, "leaving the field commits one edit");
  if (notation === "bpmn") {
    const task = page.locator(`${stage} [data-card][tabindex]`).first();
    await task.press("Space");
    await task.press("Enter");
    await name.fill(lang === "fr" ? "Préparer la demande" : "Prepare the request");
    await name.press("Enter");
    assert.equal(await sequence(), initial + 10, "Enter opens and commits a BPMN task name");
    await handles("name").press("ArrowDown");
    assert.equal(await sequence(), initial + 11, "moving the task name is one edit");
  }
  await reachable(page);
  if (width === 390 && notation === "atlas") await atlasCardsFit(page);
  return frames;
}

async function atlasCardsFit(page) {
  const geometry = await page.locator(stage).evaluate(el => {
    const frame = el.getBoundingClientRect();
    const right = Math.max(...Array.from(el.querySelectorAll("[data-card]"), c => c.getBoundingClientRect().right));
    return { left: frame.left, right: frame.right, cardRight: right, scroll: el.scrollLeft };
  });
  assert(geometry.cardRight <= geometry.right + 1 && geometry.scroll === 0,
    "the Atlas cards fit the drawing at 390 px " + JSON.stringify(geometry));
}

async function twoFingersOnLink(page) {
  const surface = page.locator(stage);
  const link = surface.locator("[data-link][tabindex]").first();
  await link.press("Enter");
  const grip = surface.locator('[data-handle][data-kind="name"]');
  await grip.waitFor();
  await idle(page);
  const first = await grip.evaluate(handle => {
    const { x, y, width, height } = handle.getBoundingClientRect();
    const css = getComputedStyle(handle);
    return { x: x + width / 2 + (parseFloat(css.getPropertyValue("--st-link-handle-x")) || 0),
      y: y + height / 2 + (parseFloat(css.getPropertyValue("--st-link-handle-y")) || 0), id: 1 };
  });
  const drawing = await surface.boundingBox();
  // Keep the second finger on the scroll surface when the pill is near
  // its bottom edge, as it is on the phone-sized Atlas drawing.
  const vertical = first.y + 65 < drawing.y + drawing.height ? 1 : -1;
  const second = { x: first.x + 45, y: first.y + 55 * vertical, id: 2 };
  const snapshot = () => page.evaluate(() => editorTest.state.controller.snapshot());
  const camera = () => surface.evaluate(el => ({
    width: el.querySelector("svg").getBoundingClientRect().width, x: el.scrollLeft, y: el.scrollTop,
  }));
  const before = await snapshot();
  const initial = await camera();
  const session = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const moved = { ...first, y: first.y + 8 * vertical };
  try {
    await send("touchStart", [first]);
    await send("touchMove", [moved]);
    await send("touchStart", [moved, second]);
    await send("touchMove", [{ ...moved, x: moved.x - 38 }, { ...second, x: second.x + 8 }]);
    await idle(page);
    const zoomed = await camera();
    assert(zoomed.width > initial.width, "a second finger zooms even when the first started a link drag");
    await send("touchMove", [{ ...moved, x: moved.x - 56 }, { ...second, x: second.x - 10 }]);
    await idle(page);
    const panned = await camera();
    assert(panned.x > zoomed.x || panned.y !== zoomed.y,
      "two fingers can pan the zoomed drawing " + JSON.stringify({ initial, zoomed, panned }));
  } finally {
    await send("touchEnd", []);
    await session.detach();
  }
  assert.deepEqual(await snapshot(), before, "the original link gesture leaves no edit");
}

async function inlineNameBeforeLeaving(page) {
  const link = page.locator(`${stage} [data-link][tabindex]`).first();
  const name = page.locator(`${stage} textarea`);
  const handle = page.locator('[data-handle][data-kind="name"]');
  const snapshot = () => page.evaluate(() => editorTest.state.controller.snapshot());
  const open = async value => {
    if (!await handle.count()) await link.press("Enter");
    await handle.press("F2");
    await name.fill(value);
    await idle(page);
    assert(await name.evaluate(el => el === document.activeElement));
  };
  const before = await snapshot();
  await open("Saved directly");
  assert(await page.locator(action("save")).isEnabled(), "Save is available with uncommitted inline text");
  await page.locator(action("save")).evaluate(button => button.click());
  await page.waitForFunction(() => editorTest.state.writes === 1, undefined, { timeout: 1800 });
  const saved = await snapshot();
  assert.equal(saved.sequence, before.sequence + 1);
  assert.match(await page.evaluate(() => editorTest.journal()), /Saved directly/);
  await page.press(stage, "Control+z");
  assert.deepEqual((await snapshot()).project, before.project);
  await page.press(stage, "Control+Shift+z");
  assert.deepEqual((await snapshot()).project, saved.project);

  await open("Kept in the dialog");
  const beforeDialog = await snapshot();
  await page.locator(edit).evaluate(button => button.click());
  await page.locator(action("cancel")).waitFor({ timeout: 1800 });
  assert.equal((await snapshot()).sequence, beforeDialog.sequence + 1);
  await page.locator(action("cancel")).click();
  assert.match(await link.getAttribute("aria-label"), /Kept in the dialog/);

  await open("Kept after refresh");
  const beforeRefresh = await snapshot();
  await page.evaluate(async () => {
    const { editing } = editorTest.props;
    await editorTest.change({ editing: { ...editing, binding: {
      ...editing.binding, allowedActions: [...editing.binding.allowedActions].reverse(),
    } } });
  });
  if (await name.count()) await page.focus(edit);
  assert.equal((await snapshot()).sequence, beforeRefresh.sequence + 1);
  assert.match(await link.getAttribute("aria-label"), /Kept after refresh/);
  await page.press(stage, "Control+z");
  assert.deepEqual((await snapshot()).project, beforeRefresh.project);
}

async function inlineLinkWidth(page, _width, shot) {
  await page.locator(stage + " [data-link][tabindex]").first().press("Enter");
  await page.locator('[data-handle][data-kind="name"]').press("F2");
  const field = page.locator("[data-inline-name]");
  const initial = await field.boundingBox();
  await field.fill("Review 1");
  const lines = await field.evaluate(el => {
    const height = el.style.height;
    el.style.height = "0px";
    const style = getComputedStyle(el);
    const lines = (el.scrollHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) /
      parseFloat(style.lineHeight);
    el.style.height = height;
    return Math.round(lines);
  });
  assert.equal(lines, 1, "Review 1 fits on one line");
  await shot("inline-link-width");
  await field.fill("Review the completed application before sending the record to the publisher");
  assert((await field.boundingBox()).width > initial.width);
  assert(await field.evaluate(el => {
    const style = getComputedStyle(el);
    return el.clientWidth < 16 * parseFloat(style.fontSize) &&
      el.scrollHeight > 1.5 * parseFloat(style.lineHeight);
  }), "long names wrap within the drawing's maximum label width");
}

async function reconnectOutline(page, _width, shot) {
  await page.locator(stage + " [data-link][tabindex]").first().press("Enter");
  const end = page.locator('[data-handle][data-kind="source"]');
  const start = await end.boundingBox();
  const p = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
  const library = page.locator(card("occurrence:library"));
  await library.focus();
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 24, p.y + 12);
  assert.equal(await library.getAttribute("data-reconnect-target"), "refused");
  assert.equal(await library.evaluate(el => getComputedStyle(el).outlineStyle), "none", "departing card has no outline");
  assert(await page.locator("[data-reconnect-outline]").count());
  await shot("reconnect-outline");
  await page.mouse.up();
}

async function arrowUndo(page) {
  await page.locator(stage + " [data-link][tabindex]").first().press("Enter");
  const grip = page.locator('[data-handle][data-kind="name"]');
  const project = () => page.evaluate(() => editorTest.state.controller.snapshot().project);
  const before = await project();
  for (const key of ["ArrowRight", "ArrowRight", "ArrowUp", "ArrowRight"]) await grip.press(key);
  const moved = await project();
  assert.notDeepEqual(moved, before);
  await page.press(stage, "Control+z");
  assert.deepEqual(await project(), before, "one undo restores the start of the arrow series");
  await page.press(stage, "Control+Shift+z");
  assert.deepEqual(await project(), moved);
  await grip.press("ArrowRight");
  const first = await project();
  await page.waitForTimeout(580);
  await grip.press("ArrowRight");
  await page.press(stage, "Control+z");
  assert.deepEqual(await project(), first, "releasing the key ends a series after the pause");
  await grip.press("ArrowRight");
  const second = await project();
  await grip.press("a");
  await grip.press("ArrowLeft");
  assert.notDeepEqual(await project(), second, "the press after another key changes the label");
  await page.press(stage, "Control+z");
  assert.deepEqual(await project(), second, "another key ends a series");
  await grip.press("ArrowRight");
  const third = await project();
  await page.locator(action("undo")).focus();
  await grip.press("ArrowLeft");
  await page.press(stage, "Control+z");
  assert.deepEqual(await project(), third, "blur ends a series");
}

async function resizeSelection(page, width, shot, notation) {
  const project = () => page.evaluate(() => editorTest.state.controller.snapshot().project);
  const view = async () => Object.values((await project()).views)[0];
  const grips = page.locator('[data-handle][data-kind="resize"]');
  const stageCards = page.locator(stage + " [data-card]");
  const shapes = notation === "bpmn" ? [] : [page.locator(card("occurrence:library"))];
  for (const shape of shapes) {
    await shape.press("Enter");
    await idle(page);
    assert.equal(await grips.count(), 0, "a component-sized card has no resize handles");
    if (notation === "atlas") {
      await page.locator(":focus").evaluate(el => el.blur());
      await shot("card-selected");
    }
  }
  const item = notation === "bpmn"
    ? stageCards.filter({ has: page.locator('[data-slot="title"]') }).first()
    : page.locator(card("occurrence:desk"));
  const id = await item.getAttribute("data-card");
  await item.focus();
  await idle(page);
  await item.press("Enter");
  await idle(page);
  assert.equal(await grips.count(), 8, "an editable shape or open frame has eight handles");
  assert.equal(await item.evaluate(el => getComputedStyle(el).outlineStyle), "none",
    "the resize dots mark the painted frame without a second outline");
  const blocked = await page.locator("[data-handle]").evaluateAll(handles => {
    const move = handles.find(handle => handle.dataset.kind === "handle")?.getBoundingClientRect();
    if (!move) return [];
    return handles.filter(handle => {
      if (handle.dataset.kind !== "resize") return false;
      const rect = handle.getBoundingClientRect(), css = getComputedStyle(handle);
      const x = rect.x + 22 + (parseFloat(css.getPropertyValue("--st-link-handle-x")) || 0);
      const y = rect.y + 22 + (parseFloat(css.getPropertyValue("--st-link-handle-y")) || 0);
      return x >= move.left && x <= move.right && y >= move.top && y <= move.bottom;
    }).map(handle => handle.dataset.handle);
  });
  assert.deepEqual(blocked, [], "the move grip leaves every resize dot reachable");
  if (notation === "atlas" && width === 1440) {
    const move = await page.locator('[data-handle][data-kind="handle"]').boundingBox();
    const frame = await item.locator("rect").first().boundingBox();
    const library = await page.locator(card("occurrence:library")).boundingBox();
    const overlaps = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x &&
      a.y < b.y + b.height && a.y + a.height > b.y;
    assert(move && frame && library, "the selected frame, move grip and Library are visible");
    assert(!overlaps(move, library), "the frame move grip leaves Library uncovered");
    const x = move.x + move.width / 2, y = move.y + move.height / 2;
    assert(x <= frame.x + 1 || x >= frame.x + frame.width - 1 ||
      y <= frame.y + 1 || y >= frame.y + frame.height - 1, "the grip sits outside or on the frame border");
    const titles = await page.locator(stage + " [data-card] [data-slot=title]").evaluateAll(elements =>
      elements.map(element => element.getBoundingClientRect().toJSON()));
    assert(titles.every(title => !overlaps(move, title)), "the move grip leaves card titles uncovered");
  }
  await page.locator(":focus").evaluate(el => el.blur());
  await shot("resize-selected");
  const before = await view();
  const painted = () => item.evaluate(el => {
    const border = el.querySelector("rect");
    const { width, height } = border.getBBox();
    return { width, height };
  });
  const beforePaint = await painted();
  const titleSize = () => item.locator('[data-slot="title"]').first()
    .evaluate(el => parseFloat(getComputedStyle(el).fontSize) * el.getScreenCTM().a);
  const initialSize = await titleSize();
  const geometry = before.entityOccurrences[id].geometry;
  const grip = grips.and(page.locator('[data-handle$=":se"]'));
  const angle = grips.and(page.locator('[data-handle$=":s"]'));
  await angle.focus();
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").getAttribute("data-handle"), id + ":resize:sw");
  await grip.press("Shift+ArrowDown");
  const enlarged = (await view()).entityOccurrences[id].geometry;
  assert(enlarged.height > geometry.height && enlarged.width > geometry.width);
  const afterPaint = await painted();
  assert(Math.abs(afterPaint.width / afterPaint.height - beforePaint.width / beforePaint.height) < .07,
    "Shift keeps the painted ratio " + JSON.stringify({ beforePaint, afterPaint, geometry, enlarged }));
  await page.press(stage, "Control+z");
  assert.deepEqual(await view(), before);
  const position = await grip.evaluate(el => {
    const box = el.getBoundingClientRect(), css = getComputedStyle(el);
    return { x: box.x + 22 + Number.parseFloat(css.getPropertyValue("--st-link-handle-x") || "0"),
      y: box.y + 22 + Number.parseFloat(css.getPropertyValue("--st-link-handle-y") || "0") };
  });
  const preview = async () => {
    const outline = page.locator('[data-gesture-preview="resize"]');
    await outline.waitFor();
    if (notation === "bpmn") {
      assert(Number(await outline.getAttribute("height")) >= 52, "the preview stops at the readable size");
    } else {
      const frame = await outline.boundingBox();
      const child = await page.locator(card("occurrence:publisher")).boundingBox();
      assert(frame.x + frame.width >= child.x + child.width - 1, "the preview still encloses Publisher");
    }
  };
  if (width < 600) {
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [position] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: position.x - 90, y: position.y - 55 }] });
      await preview();
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } finally { await cdp.detach(); }
  } else {
    await page.mouse.move(position.x, position.y);
    await page.mouse.down();
    await page.mouse.move(position.x - 140, position.y - 80, { steps: 4 });
    await preview();
    await page.mouse.up();
  }
  const smaller = await view();
  assert(smaller.entityOccurrences[id].geometry.width >= (notation === "bpmn" ? 32 : 500), "the minimum limits a small drop");
  if (notation === "bpmn") {
    const [oldEdge] = Object.values(before.relationOccurrences);
    const [newEdge] = Object.values(smaller.relationOccurrences);
    assert.notDeepEqual(newEdge.waypoints, oldEdge.waypoints, "the connector end follows its shape");
    assert(await titleSize() >= initialSize - .5, "the minimum preserves the on-screen title size");
    await shot("resize-minimum");
  } else {
    const frame = smaller.entityOccurrences[id].geometry;
    const child = smaller.entityOccurrences["occurrence:publisher"].geometry;
    assert(child.x + child.width <= frame.x + frame.width, "the frame still encloses Publisher");
  }
  return [before, enlarged, smaller];
}

async function deleteSelection(page, _width, shot, notation, lang) {
  const project = () => page.evaluate(() => editorTest.state.controller.snapshot().project);
  const view = p => Object.values(p.views)[0];
  const fr = lang === "fr", bpmn = notation === "bpmn";
  const item = bpmn ? page.locator(stage + " [data-card]").first() : page.locator(card("occurrence:desk"));
  const id = await item.getAttribute("data-card");
  await item.press("Enter");
  const before = await project();
  const entity = view(before).entityOccurrences[id].entity;
  const dialog = page.getByRole("dialog");
  const accept = dialog.getByRole("button", { name: fr ? "Valider" : "Confirm", exact: true });
  const cancel = dialog.getByRole("button", { name: fr ? "Annuler" : "Cancel", exact: true });
  const keepContent = fr ? "Garder le contenu" : "Keep the content";
  const deleteContent = fr ? "Supprimer le contenu" : "Delete the content";
  const question = async () => {
    await dialog.waitFor({ timeout: 1600 });
    await idle(page);
    assert(await cancel.evaluate(el => el === document.activeElement), "the first focus is on Cancel");
    assert((await accept.boundingBox()).x < (await cancel.boundingBox()).x, "Confirm is on the left");
    assert.deepEqual(await project(), before, "asking does not edit the project");
  };
  await shot("delete-before");
  await item.press("Delete");
  await question();
  if (bpmn) {
    const notice = dialog.getByRole("note").locator("p");
    assert.equal(await notice.innerText(), fr ? "Sa documentation sera supprimée aussi." : "Its documentation will be deleted too.");
    assert.equal(await dialog.locator("li").count(), 0);
    assert.doesNotMatch(await dialog.innerText(), /\bprepare\b/);
    assert(await notice.evaluate(el => getComputedStyle(el).color === getComputedStyle(el.parentElement.parentElement).color),
      "the documentation notice inherits the dialog body color");
  } else {
    assert.match(await dialog.innerText(), fr ? /Supprimer aussi le contenu \?/ : /Delete the contents too\?/);
    assert.deepEqual(await dialog.locator("fieldset label").allTextContents(), [keepContent, deleteContent]);
    assert(await dialog.getByRole("radio", { name: keepContent, exact: true }).isChecked());
  }
  await shot("delete-question");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await project(), before);
  await page.locator(action("remove")).click();
  await question();
  await accept.click();
  await dialog.waitFor({ state: "hidden" });
  const kept = await project();
  assert(!kept.document.entities[entity], "the selected entity was deleted from the model");
  assert(!view(kept).entityOccurrences[id]);
  if (bpmn) assert(!Object.values(kept.document.relations).some(relation => relation.type === "SequenceFlow"));
  else {
    assert(view(kept).entityOccurrences["occurrence:library"]);
    assert(view(kept).relationOccurrences["occurrence:library-publisher"]);
  }
  await shot("delete-after");
  await page.press(stage, "Control+z");
  assert.deepEqual(await project(), before, "Undo restores the model, links, and geometry");
  if (bpmn) return [before, kept];
  await item.press("Backspace");
  await question();
  await dialog.getByRole("radio", { name: deleteContent, exact: true }).check();
  await accept.click();
  const cascaded = await project();
  assert(!view(cascaded).entityOccurrences["occurrence:library"]);
  assert(!view(cascaded).relationOccurrences["occurrence:library-publisher"]);
  await page.press(stage, "Control+z");
  const empty = page.locator(card("occurrence:archive"));
  await empty.press("Enter");
  await empty.press("Backspace");
  assert.equal(await dialog.count(), 0);
  const removed = await project();
  assert(!view(removed).entityOccurrences["occurrence:archive"]);
  assert(!view(removed).relationOccurrences["occurrence:publisher-archive"]);
  await page.press(stage, "Control+z");
  assert.deepEqual(await project(), before);
  return [before, kept, cascaded, removed];
}

async function clickReconnect(page, width) {
  const link = page.locator(`${stage} [data-link][tabindex]`).first();
  await link.press("Enter");
  const id = await link.getAttribute("data-link");
  const grip = page.locator('[data-handle][data-kind="target"]');
  const candidate = await page.evaluate(id => {
    const controller = editorTest.state.controller;
    const view = controller.snapshot().project.views[editorTest.props.editing.binding.activeViewId];
    const old = view.relationOccurrences[id].endpoints.find(e => e.role === "target").occurrence;
    return controller.reconnectTargets(id, "target").find(end => end.legal && end.occurrence !== old)?.occurrence;
  }, id);
  assert(candidate, "fixture has another legal target");
  const target = page.locator(card(candidate));
  const snapshot = () => page.evaluate(() => editorTest.state.controller.snapshot());
  const click = locator => width < 600 ? locator.tap() : locator.click();
  const clickGrip = async () => {
    const dot = await grip.evaluate(el => {
      const box = el.getBoundingClientRect(), style = getComputedStyle(el);
      return { x: box.x + 22 + (parseFloat(style.getPropertyValue("--st-link-handle-x")) || 0),
        y: box.y + 22 + (parseFloat(style.getPropertyValue("--st-link-handle-y")) || 0) };
    });
    if (width < 600) await page.touchscreen.tap(dot.x, dot.y);
    else await page.mouse.click(dot.x, dot.y);
  };
  const before = await snapshot();
  await clickGrip();
  await target.and(page.locator('[data-reconnect-target="allowed"]')).waitFor();
  await page.press(stage, "Escape");
  await idle(page);
  assert.equal(await page.locator("[data-reconnect-target]").count(), 0);
  assert.deepEqual(await snapshot(), before);

  const verify = async () => {
    await idle(page);
    const after = await snapshot();
    const viewId = await page.evaluate(() => editorTest.props.editing.binding.activeViewId);
    assert.equal(after.project.views[viewId].relationOccurrences[id].endpoints.find(e => e.role === "target").occurrence,
      candidate, "activate an endpoint followed by a target to reconnect");
    assert.equal(after.sequence, before.sequence + 1);
  };
  await clickGrip();
  await click(target);
  await verify();
  await page.press(stage, "Control+z");
  const reset = await snapshot();
  assert.deepEqual(reset.project, before.project);
  await grip.press("Enter");
  await target.press("Enter");
  await idle(page);
  assert.equal((await snapshot()).sequence, reset.sequence + 1);
  assert.equal(await page.locator("[data-reconnect-target]").count(), 0);
}

async function dragWhileCameraChanges(page) {
  const link = page.locator(`${stage} [data-link][tabindex]`).first();
  await link.press("Enter");
  await page.locator('[data-handle][data-kind="name"]').waitFor();
  await idle(page);
  const id = await link.getAttribute("data-link");
  const pill = page.locator(`[data-label="${id}"] > rect`);
  const { x, y, width, height } = await pill.boundingBox();
  const start = { x: x + width / 2, y: y + height / 2 };
  const end = { x: start.x - 12, y: start.y + 26 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.getByRole("button", { name: "Zoom in", exact: true }).evaluate(button => button.click());
  await page.locator(stage).evaluate(surface => { surface.scrollLeft += 23; });
  await idle(page);
  const expected = await page.locator(`${stage} > svg`).evaluate((svg, point) => {
    const { x, y } = new DOMPoint(point.x, point.y).matrixTransform(svg.getScreenCTM().inverse());
    return { x, y };
  }, end);
  await page.mouse.up();
  await idle(page);
  const box = await page.evaluate(id => {
    const view = editorTest.state.controller.snapshot().project.views[editorTest.props.editing.binding.activeViewId];
    return view.relationOccurrences[id].labelBounds;
  }, id);
  assert(box, "dropping commits the label position");
  // This BPMN fixture's file geometry is painted at 2.2 world units per file unit.
  assert(Math.hypot(2.2 * (box.x + box.width / 2) - expected.x, 2.2 * (box.y + box.height / 2) - expected.y) < 2,
    "the label centre drops under the pointer in the changed camera");
}

async function captureLinkShapes(page, base, width, shot, notation) {
  const open = async suffix => {
    await page.goto(base.replace("-en.html", suffix + "-en.html"));
    await page.waitForSelector("main[data-ready]");
    if (width < 600) await page.tap(edit);
    else await page.click(edit);
    await page.waitForSelector(panel);
    const link = page.locator(stage + " [data-link][tabindex]").first();
    await link.press("Enter");
    await link.evaluate(el => el.blur());
    await idle(page);
    return link;
  };
  await open("-short");
  assert.equal(await page.locator('[data-handle][data-kind="name"]').count(), 1);
  assert.equal(await page.locator('[data-handle][data-kind="segment"]').count(), 0, "the short named link has no midpoint dot");
  if (notation === "atlas") assert.equal(await page.locator('[data-handle][data-kind="bend"]').count(), 0);
  await shot("short-named-selected");

  await open("-close");
  const selected = page.locator(stage + ' [data-link][data-chosen-link="true"]');
  const others = page.locator(stage + ' [data-link][tabindex]:not([data-chosen-link="true"])');
  const otherId = (await others.evaluateAll(links => links.map(link => link.dataset.link)))
    .find(id => notation === "bpmn" || id !== "occurrence:publisher-archive");
  const pair = [await selected.getAttribute("data-link"), otherId];
  for (const id of pair) {
    const onLine = await page.locator(`[data-label="${id}"]`).evaluate((label, id) => {
      const rect = label.querySelector("rect");
      const box = rect.getBBox();
      const p = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(label.getScreenCTM());
      const shaft = label.ownerSVGElement.querySelector(`[data-link="${id}"] [data-link-hit]`);
      const points = Array.from(shaft.points, q => new DOMPoint(q.x, q.y).matrixTransform(shaft.getScreenCTM()));
      return points.slice(1).some((b, i) => {
        const a = points[i], dx = b.x - a.x, dy = b.y - a.y;
        const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
        return t >= 0 && t <= 1 && Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) < 1;
      });
    }, id);
    assert(onLine, "the automatic label sits on its own connector: " + id);
  }
  const [firstLabel, secondLabel] = await Promise.all(pair.map(id =>
    page.locator(`[data-label="${id}"] > rect`).boundingBox()));
  const overlapX = Math.min(firstLabel.x + firstLabel.width, secondLabel.x + secondLabel.width) - Math.max(firstLabel.x, secondLabel.x);
  const overlapY = Math.min(firstLabel.y + firstLabel.height, secondLabel.y + secondLabel.height) - Math.max(firstLabel.y, secondLabel.y);
  assert(overlapX <= 2 || overlapY <= 2, `close-link labels overlap by ${overlapX} × ${overlapY} pixels`);
  if (notation === "atlas") {
    const title = await page.locator(`${card("occurrence:library")} [data-slot="title"]`).boundingBox();
    assert(firstLabel.x >= title.x + title.width - 1, "selection leaves the Library title readable");
  }
  await shot("close-links-selected");
  const otherName = page.locator(stage + ' [data-label="' + otherId + '"]');
  if (width < 600) await otherName.tap();
  else await otherName.click();
  assert.equal(await selected.getAttribute("data-link"), otherId, "pressing the neighboring name selects its link");

  const link = await open("");
  const id = await link.getAttribute("data-link");
  const [first, last] = await link.locator("[data-link-hit]").evaluate(el => {
    const point = p => ({ x: p.x, y: p.y });
    return [point(el.points.getItem(0)), point(el.points.getItem(el.points.numberOfItems - 1))];
  });
  const decision = await page.evaluate(({ id, first, last, notation }) => {
    const controller = editorTest.state.controller;
    const viewId = editorTest.props.editing.binding.activeViewId;
    const route = controller.snapshot().project.views[viewId].relationOccurrences[id].waypoints;
    const file = notation === "bpmn";
    const span = Math.abs(last.x - first.x);
    const bends = [.19, .5, .81].map((t, i) => ({
      x: first.x + (last.x - first.x) * t,
      y: first.y + (last.y - first.y) * t + span * (i === 1 ? .65 : .4),
    }));
    return controller.perform({ kind: "route", id, points: file
      ? [route[0], ...bends.map(p => ({ x: p.x * (route.at(-1).x - route[0].x) / (last.x - first.x),
        y: p.y * (route.at(-1).x - route[0].x) / (last.x - first.x) })), route.at(-1)] : bends }).status;
  }, { id, first, last, notation });
  assert.equal(decision, "accepted");
  await page.locator(stage).press("Escape");
  await idle(page);
  await page.locator(stage).evaluate(el => el.blur());
  const handles = page.locator("[data-handle]");
  const bends = handles.and(page.locator('[data-kind="bend"]'));
  assert.equal(await bends.count(), 3);
  const aligned = await bends.evaluateAll(buttons => {
    const shaft = buttons[0].parentElement.querySelector('[data-chosen-link="true"] [data-link-hit]');
    const matrix = shaft.getScreenCTM();
    const vertices = Array.from({ length: shaft.points.numberOfItems }, (_, index) => {
      const { x, y } = shaft.points.getItem(index);
      return new DOMPoint(x, y).matrixTransform(matrix);
    });
    return buttons.every(button => {
      const bounds = button.getBoundingClientRect(), style = getComputedStyle(button);
      const x = bounds.x + 22 + (parseFloat(style.getPropertyValue("--st-link-handle-x")) || 0);
      const y = bounds.y + 22 + (parseFloat(style.getPropertyValue("--st-link-handle-y")) || 0);
      return vertices.slice(1, -1).some(p => Math.hypot(p.x - x, p.y - y) < 1);
    });
  });
  assert(aligned, "all three bend dots sit on the displayed vertices");
  if (notation === "atlas" && width === 390) await atlasCardsFit(page);
  await shot("three-bends-selected");
  const order = await handles.evaluateAll(buttons => buttons.map(button => button.dataset.handle));
  await handles.first().focus();
  for (const next of order.slice(1)) {
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("data-handle"), next, "Tab follows the route");
    if (next === await bends.first().getAttribute("data-handle")) {
      assert.equal(await page.locator(":focus").evaluate(el => el.matches(":focus-visible")), true);
      assert.equal(await page.locator(":focus").evaluate(el => getComputedStyle(el, "::before").outlineStyle), "solid");
      await shot("keyboard-bend-focus");
    }
  }
}

export async function editorGestureParity(hosts, out, widths = [1440, 390]) {
  const { server, url } = await serve(out);
  const captures = process.env.EDITOR_CAPTURES;
  const languages = process.env.EDITOR_LOCALE ? [process.env.EDITOR_LOCALE] : ["en", "fr"];
  const themes = process.env.EDITOR_THEME ? [process.env.EDITOR_THEME] : ["light", "dark"];
  const notations = process.env.EDITOR_NOTATION ? process.env.EDITOR_NOTATION.split(",") : ["atlas", "simple", "archimate", "bpmn"];
  if (captures) mkdirSync(captures, { recursive: true });
  let browser, lowSince, memoryError;
  const memoryGuard = process.platform === "linux" && setInterval(() => {
    const available = Number(readFileSync("/proc/meminfo", "utf8").match(/^MemAvailable:\s+(\d+)/m)?.[1]);
    if (available >= 11_500 * 1024) {
      lowSince = undefined;
      return;
    }
    lowSince ??= Date.now();
    if (!memoryError && Date.now() - lowSince >= 60_000) {
      memoryError = Error("Available memory stayed below 11,500 MiB for one minute");
      void browser?.close();
    }
  }, 1000);
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--renderer-process-limit=2"] });
    for (const width of widths) for (const lang of languages) for (const theme of themes) {
      for (const notation of notations) {
        const kind = notation === "simple" ? "atlas" : notation === "archimate" ? "archimate-links" :
          notation === "bpmn" && process.env.EDITOR_GESTURE_CASE === "delete" ? "bpmn-delete" : notation;
        let reference;
        for (const host of hosts) {
          if (memoryError) throw memoryError;
          const page = await browser.newPage({ hasTouch: width < 600, viewport: { width, height: width < 600 ? 844 : 900 } });
          page.setDefaultTimeout(6000);
          const errors = [];
          page.on("pageerror", error => errors.push(error.message));
          try {
            const address = `${url}/${host}/${kind}-${lang}.html?theme=${theme}&gestures`;
            await page.goto(address);
            await page.waitForSelector("main[data-ready]");
            assert.equal(await page.locator("[data-handle]").count(), 0);
            if (width < 600) await page.tap(edit);
            else await page.click(edit);
            await page.waitForSelector(panel);
            assert.equal(await page.locator(stage).evaluate(el => getComputedStyle(el).outlineStyle), "none",
              "a pointer opening the editor does not ring the drawing");
            if (notation === "simple") await page.selectOption(field("notation"), notation);
            await idle(page);
            const captureLanguage = process.env.EDITOR_GESTURE_CASE === "delete" ? "fr" : "en";
            const takeCaptures = captures && host === hosts[0] && lang === captureLanguage && (notation === "atlas" || notation === "bpmn");
            const shot = async step => {
              if (takeCaptures && step !== "bend" && step !== "name-moved")
                await page.screenshot({ path: resolve(captures, [notation, width, theme, step].join("-") + ".png"),
                  animations: "disabled", fullPage: true });
            };
            const review = { "two-fingers": twoFingersOnLink, "inline-name": inlineNameBeforeLeaving,
              "click-reconnect": clickReconnect, "drag-camera": dragWhileCameraChanges,
              "inline-link-width": inlineLinkWidth, "reconnect-outline": reconnectOutline, "arrow-undo": arrowUndo,
              resize: resizeSelection, delete: deleteSelection };
            const check = review[process.env.EDITOR_GESTURE_CASE];
            let frames = [];
            if (check) frames = await check(page, width, shot, notation, lang) ?? [];
            else frames = await linkGestures(page, shot, width, lang, notation);
            if (reference) assert.deepEqual(frames, reference, [host, notation, lang, theme, width].join(" "));
            else reference = frames;
            if (takeCaptures && !check) await captureLinkShapes(page, address, width, shot, notation);
            assert.deepEqual(errors, []);
            console.log(host, notation, width, lang, theme, frames.length, "gesture states");
          } catch (error) {
            if (memoryError) throw memoryError;
            console.error(host, notation, width, lang, theme, errors, await page.locator("body").innerText().then(t => t.slice(0, 600)));
            await page.screenshot({ path: resolve(out, host + "-gesture-failure.png"), fullPage: true });
            throw error;
          } finally { await page.close(); }
        }
      }
    }
  } finally {
    if (memoryGuard) clearInterval(memoryGuard);
    await browser?.close();
    server.close();
  }
}

async function replay(page, ctx, lang, theme, width, expected) {
  const { url, trace, name, out, chunks, requests, shot } = ctx;
  const start = requests.length;
  const path = url + "/" + name + "/trace-" + lang + ".html?theme=" + theme;
  await page.goto(path);
  await page.waitForSelector("main[data-ready]");
  assert.equal(await page.evaluate(() => editorTest.state.loads + editorTest.state.reads), 0);
  assert(!requests.slice(start).some(f => chunks.editor.includes(f)), "editor fetched before Edit");
  const frames = [];
  const click = async selector => width < 600 ? page.tap(selector) : page.click(selector);
  for (const [i, step] of trace.entries()) {
    const ref = expected[i];
    switch (step.step) {
      case "open": break;
      case "edit":
        await click(edit);
        await page.waitForSelector(panel);
        assert(chunks.editor.every(f => requests.includes(f)), "missing lazy chunks");
        break;
      case "disabled-layout": {
        const option = page.locator(field("layout") + ' option[value="' + step.layout + '"]');
        assert(await option.evaluate(el => el.disabled), "unavailable layout is disabled");
        assert.match(await option.textContent(), lang === "fr" ? /Dates requises/ : /Dates required/);
        break;
      }
      case "notation":
        await page.selectOption(field("notation"), step.action.notation);
        break;
      case "layout":
        await page.selectOption(field("layout"), step.action.layout);
        break;
      case "nudge":
        await page.press(card(step.id), "Shift+" + step.key);
        break;
      case "add":
        await click(action("add"));
        await page.fill(field("search"), lang === "fr" ? "carte" : "card");
        await page.fill(field("name"), step.action.name);
        await click(action("create"));
        break;
      case "connect":
        await click(action("connect"));
        await page.selectOption(field("kind"), step.type);
        await click('[data-handle="' + step.from + ':port"]');
        // A connection in progress must survive folding the inspector.
        if (width >= 1024) await click(action("collapse"));
        await click(card(step.to));
        break;
      case "rename":
        await page.selectOption(field("selection"), step.action.id);
        await page.fill(field("name"), step.action.name);
        await page.press(field("name"), "Enter");
        break;
      case "change-type":
        await page.selectOption(field("type"), step.action.type);
        await click(action("retype"));
        break;
      case "fold":
        await click(card(step.ids[0]) + " [data-toggle] rect.hit");
        break;
      case "move-group":
        await page.focus(card(step.ids[0]));
        await page.press(stage, "1");
        await page.locator(stage).evaluate(el => { el.scrollLeft = el.scrollTop = 0; el.scrollIntoView({block:"center"}); });
        await idle(page);
        await worldDrag(page, step.start, step.end, false);
        // Let the drop restore focus before targeting the stage for Fit.
        await idle(page);
        await page.press(stage, "0");
        break;
      case "undo": await page.press(stage, "Control+z"); break;
      case "redo": await page.press(stage, "Control+Shift+z"); break;
      case "save": await click(action("save")); break;
      case "reopen":
        await click(edit);
        await page.waitForSelector(panel, { state: "detached" });
        assert(await page.locator(edit).evaluate(el => el === document.activeElement), "focus after Done");
        await page.reload();
        await page.waitForSelector("main[data-ready]");
        assert.equal(await page.evaluate(() => editorTest.state.loads), 0);
        await click(edit);
        await page.waitForSelector(panel);
        break;
    }
    await idle(page);
    const frame = await captureState(page);
    const key = [name, width, lang, step.step].join(" ");
    assert.equal(frame.snapshot?.sequence ?? 0, ref.sequence, key + " " + frame.controls.join(" / "));
    if (frame.snapshot) {
      assert.deepEqual(frame.snapshot.project, ref.project, key + " project");
      assert.deepEqual(frame.snapshot.head, ref.head, key + " head");
      assert.deepEqual(frame.snapshot.change, ref.change, key + " receipt");
      assert.equal(frame.snapshot.dirty, ref.dirty, key + " dirty");
      const emitted = step.step === "reopen" ? [] : expected.slice(0, i + 1)
        .filter(f => f.change).map(f => [f.sequence, f.head.projectDigest, f.dirty]);
      assert.deepEqual(frame.events, emitted, key + " snapshot events");
    }
    assert.deepEqual(frame.names, ref.names, key + " names");
    assert.deepEqual(frame.ids.slice().sort(), ref.visible.slice().sort(), key + " visible");
    if (step.step === "connect") assert.equal(frame.focus, step.to, key + " target focus");
    if (step.step === "layout" || step.step === "notation") assert.equal(frame.focus, step.step, key + " selector focus");
    if (step.step !== "reopen") assert.equal(frame.writes, ref.writes, key + " writes");
    if (step.step === "edit" || step.step === "reopen") {
      const previous = frames.at(-1);
      assert.equal(frame.camera[0], previous.camera[0], key + " stable world bounds");
      if (width < 1024) {
        assert.deepEqual(frame.drawing, previous.drawing, key + " stable drawing");
        assert.deepEqual(frame.camera, previous.camera, key + " stable camera");
      }
    }
    if (step.step === "save" || step.step === "reopen") {
      const journal = JSON.parse(frame.journal);
      assert.deepEqual(journal.audit, expected.filter(f => f.change && !["save", "reopen"].includes(f.step)).map(f => f.change));
    }
    if (ref.focus) assert(frame.ids.includes(ref.focus), key + " visible output owner");
    frames.push(frame);
    await reachable(page);
    if (["open", "edit", "fold", "undo", "reopen"].includes(step.step)) await shot(page, "trace", step.step);
    if (step.step === "disabled-layout") await shot(page, "trace", "disabled-" + step.layout);
    if (step.step === "notation") await shot(page, "trace", step.action.notation);
  }
  writeFileSync(resolve(out, name, [width, lang, theme, "frames.json"].join("-")), JSON.stringify(frames));
  console.log(name, lang, theme, width, frames.length, "states, journal, drawing, camera and focus");
}

export async function editorBrowser(name, out, filter = "") {
  const { frames, trace } = await reference();
  const { server, url } = process.env.EDITOR_URL ? { url: process.env.EDITOR_URL } : await serve(out);
  const chunks = json(resolve(out, name, "chunks.json"));
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--renderer-process-limit=2"] });
  const captures = resolve(process.env.EDITOR_CAPTURES ?? resolve(out, "captures"));
  mkdirSync(captures, { recursive: true });
  try {
    const widths = process.env.EDITOR_WIDTH ? [Number(process.env.EDITOR_WIDTH)] : [1440, 1024, 390, 320];
    const cases = filter === "editor-smoke" ? [[1440, "en", "light"]] : widths.flatMap(width =>
      ["en", "fr"].flatMap(lang => ["light", "dark"].map(theme => [width, lang, theme])));
    for (const [width, lang, theme] of cases) {
      const page = await browser.newPage({ hasTouch: width < 600, viewport: { width, height: width === 1440 ? 900 : 844 } });
      page.setDefaultTimeout(6000);
      const errors = [], requests = [];
      page.on("pageerror", e => { errors.push(e.message); console.error(String(e).slice(0, 500)); });
      page.on("console", m => { if (m.type() === "error" || /hydration.*mismatch/i.test(m.text())) {
        errors.push(m.text()); console.error(m.text().slice(0, 500)); } });
      page.on("request", r => requests.push(new URL(r.url()).pathname.split("/").at(-1)));
      const shot = async (page, example, step) => {
        if (process.env.EDITOR_NO_SCREENSHOTS) return;
        await page.mouse.move(0, 0);
        await idle(page);
        await page.screenshot({ path: resolve(captures, [name, width, lang, theme, example, step].join("-") + ".png"),
          animations: "disabled", fullPage: true });
      };
      const context = { name, out, chunks, trace, url, requests, shot };
      try {
        await replay(page, context, lang, theme, width, frames[lang]);
        if (filter !== "editor-trace") {
          await examples(page, context, lang, theme, width);
          if (width === 1440 && theme === "light") await lifecycle(page, context, lang);
          if (width === 390 && theme === "dark") await touch(page, context, lang);
        }
        assert.deepEqual(errors, []);
      } catch (error) {
        console.error(name, width, lang, await page.locator("body").innerText().then(t => t.slice(0, 420)));
        await page.screenshot({ path: resolve(out, name + "-failure.png"), fullPage: true });
        throw error;
      }
      await page.close();
    }
  } finally { await browser.close(); server?.close(); }
}

async function examples(page, { url, name, shot }, lang, theme, width) {
  for (const kind of ["atlas", "archimate"]) {
    await page.goto(url + "/" + name + "/" + kind + "-" + lang + ".html?theme=" + theme);
    await page.waitForSelector("main[data-ready]");
    const before = await captureState(page);
    const reader = await page.locator(stage).boundingBox();
    if (width >= 1024) {
      const figure = await page.locator(".st-diagramView").boundingBox();
      assert(Math.abs(reader.width - figure.width) < 2, "the reader has the full figure width");
    }
    const library = page.locator(card("occurrence:library"));
    const box = await library.boundingBox();
    await page.click(edit);
    await page.waitForSelector(panel);
    await idle(page);
    const opened = await captureState(page);
    if (width >= 1024) {
      const sidebar = await page.locator(".st-diagramView-controls").boundingBox();
      const archives = await page.locator(card("occurrence:archive")).boundingBox();
      assert(archives.x + archives.width <= sidebar.x, "Archives stays visible beside the editor");
      assert((await page.locator(stage).boundingBox()).width < reader.width, "the camera fits beside the editor");
      assert.equal(opened.camera[0], before.camera[0], "the editor keeps the world bounds");
    } else {
      assert.deepEqual(opened.drawing, before.drawing);
      assert.deepEqual(opened.camera, before.camera);
      assert.deepEqual(await library.boundingBox(), box, "the phone camera keeps the card in place");
    }
    await layout(page, width);
    await reachable(page);
    await shot(page, kind, "edit");
    const selection = page.locator(field("selection"));
    await page.focus(action("collapse"));
    await page.keyboard.press("Tab");
    assert(await selection.evaluate(el => el === document.activeElement && el.clientWidth > 140), "list revealed on Tab");
    await selection.selectOption("occurrence:library");
    await idle(page);
    await reachable(page);
    await shot(page, kind, "card");
    if (width < 600 || width >= 1024) {
      const editingBox = await library.boundingBox();
      if (width < 600) await page.tap(action("collapse"));
      else await page.click(action("collapse"));
      await page.waitForSelector(field("name"), { state: "hidden" });
      assert.deepEqual(await library.boundingBox(), editingBox);
      await page.press(action("expand"), "Enter");
      await page.waitForSelector(field("name"));
      assert(await page.locator(action("collapse")).evaluate(el => el === document.activeElement), "focus after expansion");
    }
    await page.click(action("add"));
    await page.waitForSelector(field("type"));
    // Opening the palette focuses search after the panel commits. Let
    // that focus move finish before entering the new card's name.
    await page.waitForSelector(field("search") + ":focus");
    const count = await page.locator(field("type") + " option").count();
    assert.equal(count, kind === "atlas" ? 2 : 61);
    await page.fill(field("name"), lang === "fr" ? "Catalogue" : "Catalog");
    assert.equal(await page.inputValue(field("search")), "");
    if (kind === "archimate") await page.selectOption(field("type"), "application-component");
    await reachable(page);
    await page.click(action("create"));
    const created = card("occurrence:edit-1");
    await page.waitForSelector(created);
    await page.press(created, "Shift+ArrowRight");
    await page.press(created, "Control+z");
    await page.press(created, "Control+Shift+z");
    await page.press(created, "Delete");
    await page.waitForSelector(created, { state: "detached" });
    await page.click(action("undo"));
    await page.waitForSelector(created);
    await page.click(action("save"));
    await page.waitForSelector(action("save") + ":disabled");
    await page.click(edit);
    await page.click(edit);
    await page.waitForSelector(panel);
    assert(await page.locator(created).isVisible());
    await page.press(stage, "1");
    const small = page.locator(card("occurrence:library"));
    await small.scrollIntoViewIfNeeded();
    if (width < 600) await small.tap();
    else await small.click();
    await page.waitForSelector('[data-handle="occurrence:library:handle"]');
    const scale = await small.evaluate(el => el.getScreenCTM().a);
    const natural = kind === "atlas" ? 352 : 276;
    const title = kind === "atlas" ? 32 : 26;
    assert(Math.abs(natural * (scale - 32 * .62 / title)) < .1, kind + " scale at 100%: " + scale);
    await reachable(page);
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("[data-handle]:visible, svg [data-handle], .st-diagramView-panel:visible").count(), 0);
    await page.emulateMedia({ media: "screen" });
  }
  await page.goto(url + "/" + name + "/tall-" + lang + ".html?theme=" + theme);
  await page.waitForSelector("main[data-ready]");
  const drawing = page.locator(stage + " > svg");
  const before = await drawing.boundingBox();
  await page.click(edit);
  await page.waitForSelector(panel);
  await idle(page);
  if (width < 1024) assert.deepEqual(await drawing.boundingBox(), before);
  await layout(page, width);
  await page.click(card("occurrence:shelf-7"));
  await page.waitForSelector(field("name"));
  await reachable(page);
  if (width >= 1024) {
    const tools = await page.locator(".st-diagramView-controls").boundingBox();
    assert(tools.y >= 0 && tools.y + tools.height <= page.viewportSize().height, "sticky rail");
    assert(await page.evaluate(() => scrollY > 0), "page scrolled");
  }
  await shot(page, "tall", "last");
  // Exercise the language picker itself with an unsubmitted rename on a
  // tall drawing. Done must show the choices without scrolling to the end.
  await page.fill(field("name"), "November");
  if (width < 600) await page.click("header summary");
  const other = lang === "en" ? "fr" : "en";
  await page.selectOption("header select[name=language]", other);
  await idle(page);
  assert.equal(await page.inputValue(field("name")), "November");
  assert.equal(await page.locator(action("save")).getAttribute("aria-label"), other === "fr" ? "Enregistrer" : "Save");
  if (width < 600) await page.click("header summary");
  await page.click(edit);
  await page.waitForSelector(action("cancel") + ":focus");
  for (const id of ["save", "cancel", "discard"]) {
    const rect = await page.locator(action(id)).boundingBox();
    assert(rect.y >= 0 && rect.y + rect.height <= page.viewportSize().height, "visible closing choice " + id);
  }
  await reachable(page);
  await page.press(stage, "Delete");
  await page.click(action("cancel"));
  assert.equal(await page.inputValue(field("name")), "November");
  await page.click(edit);
  await page.click(action("save"));
  await page.waitForSelector(panel, { state: "detached" });
  await page.reload();
  await page.waitForSelector("main[data-ready]");
  assert.equal(await page.locator(card("occurrence:shelf-7")).getAttribute("aria-label"), "November");
}

async function layout(page, width) {
  const positions = await page.evaluate(() => {
    const bounds = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
    return {
      svg: bounds(".st-diagramView-stage > svg"), stage: bounds(".st-diagramView-stage"),
      rail: bounds(".st-diagramView-controls"), tools: bounds(".st-diagramView-tools"),
      inspector: bounds(".st-diagramView-inspector"), save: bounds('[data-action="save"] button'),
      done: bounds(".st-diagramView-edit button"),
      empty: getComputedStyle(document.querySelector('[data-field="selection"]')).clipPath,
    };
  });
  const { svg, stage, rail, tools, inspector, save, done, empty } = positions;
  assert(svg.left >= stage.left - .1 && svg.right <= stage.right + .1 &&
    svg.top >= stage.top - .1 && svg.bottom <= stage.bottom + .1, "the entire fitted SVG is reachable");
  assert.equal(tools.height, width < 600 ? 44 : 36, "one row");
  assert(Math.abs(save.y - done.y) < 1 && done.x - save.right <= 12, "Save next to Done");
  assert.notEqual(empty, "none");
  if (width >= 1024) assert(rail.left > stage.right && rail.width === 320 &&
    rail.bottom > stage.top && rail.top < stage.bottom, "the inspector sits beside the fitted drawing");
  else assert(tools.bottom <= stage.top && inspector.top >= stage.bottom);
}

async function lifecycle(page, { url, name }, lang) {
  const path = url + "/" + name + "/trace-" + lang + ".html";
  const open = async () => {
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(path);
    await page.waitForSelector("main[data-ready]");
  };
  const change = code => page.evaluate(async code => {
    const test = editorTest;
    if (code === "off") await test.change({ editing: undefined });
    if (code === "denied") await test.change({ editing: { ...test.props.editing, enabled: false } });
    if (code === "bpmn") await test.change({ scene: '<definitions><task id="review" name="Review"/></definitions>' });
    if (code === "restore") await test.change({});
  }, code);
  await open();
  const owner = card("occurrence:second-card"), parent = card("occurrence:occ-zone-a");
  const sequence = () => page.evaluate(() => editorTest.state.controller.snapshot().sequence);
  // Use just the keyboard, including when focus has to follow a hidden child.
  await page.press(stage, "+");
  const before = await captureState(page);
  await page.press(edit, "Enter");
  await page.waitForSelector(panel);
  await idle(page);
  const opened = await captureState(page);
  assert.equal(opened.camera[0], before.camera[0]);
  assert(opened.camera.at(-1) <= before.camera.at(-1), "Edit fits the camera into the stage beside the inspector");
  const list = lang === "fr" ? "Sélection" : "Selection";
  assert((await page.locator("main").ariaSnapshot()).includes('combobox "' + list + '"'),
    "the selection list stays in the accessibility tree before focus");
  await page.press(owner, "Enter");
  await page.waitForSelector(field("name") + ":focus");
  await page.keyboard.type("s");
  await page.keyboard.press("Control+z");
  assert.equal(await sequence(), 0, "a text undo stays in the field");
  await page.press(owner, "c");
  await page.press(owner, "Enter");
  await page.press(card("occurrence:occ-card-d"), "Enter");
  await idle(page);
  assert.equal(await sequence(), 1);
  await page.press(owner, "Enter");
  await page.fill(field("name"), "Still here");
  await page.locator(field("name")).evaluate(el => el.setSelectionRange(2, 7));
  const other = lang === "fr" ? "en" : "FR-ca";
  await page.evaluate(locale => editorTest.change({ locale }), other);
  assert.equal(await page.inputValue(field("name")), "Still here");
  assert.deepEqual(await page.locator(field("name")).evaluate(el =>
    [el === document.activeElement, el.selectionStart, el.selectionEnd]), [true, 2, 7]);
  assert.equal(await page.locator(action("undo")).getAttribute("aria-label"), lang === "fr" ? "Undo" : "Annuler");
  assert.equal(await page.evaluate(() => editorTest.state.reads), 1);
  assert.equal(await sequence(), 1);
  await change("restore");
  await page.click(edit);
  await page.click(action("cancel"));
  assert.equal(await page.inputValue(field("name")), "Still here");
  await page.press(owner, "Space");
  await idle(page);
  await page.press(parent, "Space");
  await page.waitForSelector(parent + ":focus");
  assert.equal(await page.locator(owner).count(), 0);
  assert.equal(await sequence(), 2);
  await page.press(edit, "Enter");
  await page.press(action("discard"), "Enter");
  await page.waitForSelector(panel, { state: "detached" });
  assert.equal(await page.evaluate(() => editorTest.journal()), null);
  assert.deepEqual((await captureState(page)).drawing, before.drawing);
  await open();
  await page.click(edit);
  await page.waitForSelector(panel);
  await page.press(owner, "Enter");
  await page.waitForSelector(owner + '[aria-current="true"]');
  await page.waitForSelector(field("name") + ":focus");
  await page.fill(field("name"), "Pending first name");
  const second = card("occurrence:occ-card-d");
  await page.press(second, "Enter");
  await page.waitForSelector(second + '[aria-current="true"]');
  await page.waitForSelector(field("name") + ":focus");
  await page.fill(field("name"), "Pending second name");
  await page.click(action("add"));
  const search = lang === "fr" ? "carte" : "card";
  await page.fill(field("search"), search);
  await page.click(action("connect"));
  await page.click(action("add"));
  assert.equal(await page.inputValue(field("search")), search);
  await page.fill(field("name"), "Unconfirmed new card");
  await page.click(action("connect"));
  await page.click(action("add"));
  assert.equal(await page.inputValue(field("name")), "Unconfirmed new card");
  await page.click(action("save"));
  await page.waitForFunction(() => editorTest.state.writes === 1);
  await idle(page);
  assert.equal(await page.inputValue(field("name")), "Unconfirmed new card");
  const saved = await captureState(page);
  assert(saved.names.includes("Pending first name"));
  assert(saved.names.includes("Pending second name"));
  assert(!saved.names.includes("Unconfirmed new card"));
  await page.click(action("create"));
  await page.waitForSelector('[data-card][aria-label="Unconfirmed new card"]');
  assert((await captureState(page)).names.includes("Unconfirmed new card"));
  await open();
  for (const code of ["off", "denied", "bpmn"]) {
    await change(code);
    assert.equal(await page.locator(edit).count(), 0);
    if (code !== "off") assert(await page.locator("[role=status]").isVisible());
    assert.equal(await page.evaluate(() => editorTest.state.loads), 0);
    await page.press(stage, "+");
    await page.press(stage, "0");
  }
  await change("restore");
  await page.evaluate(() => editorTest.state.deny = true);
  await page.click(edit);
  await page.waitForSelector("[role=status]");
  assert((await page.innerText("[role=status]")).includes(lang === "fr" ? "Impossible" : "Could not"));
  await page.evaluate(() => { editorTest.state.deny = false; editorTest.state.slow = true; });
  await page.click(edit);
  await page.waitForSelector("[role=status]");
  await page.click(edit);
  await page.evaluate(() => editorTest.resume());
  await idle(page);
  assert.equal(await page.evaluate(() => editorTest.state.reads), 0);
  await page.click(edit);
  await change("off");
  await page.evaluate(() => editorTest.resume());
  await idle(page);
  assert.equal(await page.evaluate(() => editorTest.state.reads), 0);
  await change("restore");
  await page.evaluate(() => { editorTest.state.slow = false; editorTest.state.slowStorage = true; });
  await page.click(edit);
  await page.waitForFunction(() => editorTest.state.reads === 1);
  await change("bpmn");
  await page.evaluate(() => editorTest.resume());
  await idle(page);
  assert.equal(await page.locator(panel).count(), 0);
  await open();
  for (let i = 0; i < 3; i++) {
    await page.click(edit);
    await page.waitForSelector(panel);
    await page.click(edit);
    await page.waitForSelector(panel, { state: "detached" });
  }
  await page.click(edit);
  await page.waitForSelector(panel);
  await page.press(card("occurrence:second-card"), "Shift+ArrowRight");
  await page.evaluate(() => editorTest.state.failSave = true);
  await page.click(action("save"));
  await page.waitForSelector("[role=alert]");
  assert((await page.innerText("[role=alert]")).includes(lang === "fr" ? "brouillon" : "draft"));
  assert.equal(await page.evaluate(() => editorTest.journal()), null);
  await change("denied");
  assert.equal(await page.locator(panel).count(), 0);
  assert.deepEqual(await page.evaluate(() => editorTest.state.exits), ["user", "user", "user", "revoked"]);
  await change("restore");
  await page.click(edit);
  await page.waitForSelector(panel);
  await page.evaluate(() => editorTest.update.destroy());
  assert.equal(await page.evaluate(() => editorTest.state.exits.at(-1)), "disposed");
  await open();
  await page.evaluate(() => editorTest.state.slow = true);
  await page.click(edit);
  await page.evaluate(async () => { await editorTest.update.destroy(); editorTest.resume(); });
  await idle(page);
  assert.equal(await page.evaluate(() => editorTest.state.reads), 0);
}

async function touch(page, { url, name }, lang) {
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(url + "/" + name + "/trace-" + lang + ".html");
  await page.waitForSelector("main[data-ready]");
  await page.tap(edit);
  await page.waitForSelector(panel);
  const output = '[data-handle="occurrence:output:port"]', input = '[data-handle="occurrence:input:port"]';
  await page.tap(action("connect"));
  await page.tap(input);
  await page.waitForSelector("[role=alert]");
  assert((await page.innerText("[role=alert]")).includes(lang === "fr" ? "sortie" : "output"));
  const centre = async locator => {
    const box = await locator.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const cd = await page.context().newCDPSession(page);
  const dispatch = (type, ...points) => cd.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  const sequence = () => page.evaluate(() => editorTest.state.controller.snapshot().sequence);
  await dispatch("touchStart", await centre(page.locator(output)));
  await dispatch("touchMove", await centre(page.locator(input)));
  await dispatch("touchEnd");
  await idle(page);
  assert.equal(await sequence(), 1);
  await page.tap(card("occurrence:second-card"));
  const handle = page.locator('[data-handle="occurrence:second-card:handle"]');
  await handle.waitFor();
  const a = await centre(handle);
  const b = { x: a.x - 20, y: a.y + 10 };
  await dispatch("touchStart", a);
  await dispatch("touchMove", b);
  await dispatch("touchCancel");
  await idle(page);
  assert.equal(await sequence(), 1);
  await dispatch("touchStart", a);
  await dispatch("touchMove", b);
  await dispatch("touchStart", b, { x: 80, y: b.y });
  await dispatch("touchMove", { x: b.x + 32, y: b.y }, { x: 36, y: b.y });
  await dispatch("touchEnd");
  await idle(page);
  assert.equal(await sequence(), 1);
  assert(await page.locator(stage).evaluate(el => el.scrollWidth > el.clientWidth));
  await page.press(stage, "0");
  await idle(page);
  const c = await centre(handle);
  await dispatch("touchStart", c);
  await dispatch("touchMove", { x: c.x + 24, y: c.y + 2 });
  await dispatch("touchEnd");
  await idle(page);
  assert.equal(await sequence(), 2);
  await cd.detach();
}
