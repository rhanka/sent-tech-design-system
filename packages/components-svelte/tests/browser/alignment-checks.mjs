import assert from "node:assert/strict";
import { join } from "node:path";

async function assertActions(page, selector, labels, width, alignment = "center") {
  const { buttons, groupWidth, availableWidth, centerOffset, startOffset } = await page.$eval(selector, group => {
    const { width, left } = group.getBoundingClientRect();
    const buttons = [...group.querySelectorAll("button")].map(button => {
      const { width, height, x, y } = button.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(button);
      const bounds = text.getBoundingClientRect();
      const fits = bounds.left >= x && bounds.right <= x + width &&
        bounds.top >= y && bounds.bottom <= y + height;
      return { width, height, x, y, fits, label: button.textContent.trim() };
    });
    const first = buttons[0];
    const last = buttons.at(-1);
    const container = group.parentElement;
    const { paddingLeft, paddingRight } = getComputedStyle(container);
    return {
      buttons, groupWidth: width,
      availableWidth: container.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight),
      centerOffset: (first.x + last.x + last.width) / 2 - (left + width / 2),
      startOffset: first.x - left,
    };
  });
  assert.deepEqual(buttons.map(button => button.label), labels, selector);
  assert.ok(buttons.every(button => button.fits), selector);
  if (width < 600) {
    assert.ok(Math.abs(groupWidth - availableWidth) < 1, selector);
    assert.ok(buttons.every(({ height }) => height >= 44 && height <= 48), selector);
    if (buttons.length === 1) assert.ok(Math.abs(buttons[0].width - groupWidth) < 1, selector);
    if (buttons.length === 2) {
      const [left, right] = buttons;
      assert.equal(left.y, right.y, selector);
      assert.ok(left.x + left.width <= right.x, selector);
      assert.ok(Math.abs(left.width - right.width) < 1, selector);
    }
  }
  assert.ok(Math.abs(alignment === "start" ? startOffset : centerOffset) < 1, selector);
}

async function assertTextAlign(page, selector, expected) {
  const alignments = await page.$$eval(selector, nodes => nodes.map(node => getComputedStyle(node).textAlign));
  assert.ok(alignments.length > 0, selector);
  assert.ok(alignments.every(align => align === expected || (expected === "start" && align === "left")), selector);
}

async function assertRtlActions(page, framework) {
  const metrics = await page.$eval(".st-alert__actions", group => {
    group.dir = "rtl";
    const [positive, negative] = group.querySelectorAll("button");
    const before = parseFloat(getComputedStyle(positive).fontSize);
    const words = ["Synchronisationsberechtigungen", "Synchronisationsberechtigungen", "Réinitialisation", "المزامنة"];
    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "✓";
    const label = document.createElement("span");
    for (const word of words) {
      if (label.childNodes.length) label.append(" ");
      const segment = document.createElement("span");
      segment.textContent = word;
      label.append(segment);
    }
    positive.replaceChildren(icon, label);

    const action = positive.getBoundingClientRect();
    const secondary = negative.getBoundingClientRect();
    const allWordsFit = [...label.children].every(word => {
      const [rect] = word.getClientRects();
      return word.getClientRects().length === 1 && rect.left >= action.left - 1 &&
        rect.right <= action.right + 1 && rect.top >= action.top && rect.bottom <= action.bottom;
    });
    const direction = getComputedStyle(positive).direction;
    const iconOnRight = icon.getBoundingClientRect().left >= label.getBoundingClientRect().right;
    const sameFontSize = parseFloat(getComputedStyle(positive).fontSize) === before;

    // A slot may include a custom wrapper or non-action content. Only the
    // explicitly marked row and controls should get the phone action layout.
    const wrapper = document.createElement("div");
    wrapper.className = "st-phone-actions";
    wrapper.dir = "rtl";
    const button = document.createElement("button");
    button.className = "st-phone-action";
    button.textContent = "متابعة";
    wrapper.append(button);
    group.after(wrapper);
    const explicit = Math.abs(button.getBoundingClientRect().width - wrapper.clientWidth) < 1;
    const info = document.createElement("span");
    info.textContent = "Status";
    wrapper.append(info);
    const mixed = getComputedStyle(button).minHeight !== "48px";
    wrapper.remove();

    return {
      direction, allWordsFit, iconOnRight, sameFontSize, explicit, mixed,
      positiveOnLeft: action.right <= secondary.left + 1 && Math.abs(action.top - secondary.top) < 1,
      grew: action.height > 48,
      shortHeight: secondary.height,
    };
  });
  assert.deepEqual(metrics, {
    direction: "rtl",
    allWordsFit: true,
    iconOnRight: true,
    sameFontSize: true,
    explicit: true,
    mixed: true,
    positiveOnLeft: true,
    grew: true,
    shortHeight: 48,
  }, `${framework} RTL phone actions`);
}

export async function checkAlignment(page, width, theme, framework, artifactDir) {
  const capture = async (name, selector) => {
    if (!artifactDir) return;
    if (selector) await page.$eval(selector, element => element.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: join(artifactDir, `${framework}-${width}-${theme}-${name}.png`) });
  };
  await page.waitForSelector(".st-empty-state");
  await assertTextAlign(page, ".st-empty-state h2, .st-empty-state p, .st-alert h2, .st-alert p", "center");
  await assertActions(page, ".st-empty-state__action", ["Create a page"], width);
  await assertActions(page, ".st-alert__actions", ["Review page settings", "Go back"], width);
  await capture("empty-state", ".st-empty-state");
  await capture("refusal", ".st-alert");

  await page.click("nav button:nth-child(1)");
  await page.waitForSelector(".st-modal");
  await assertTextAlign(page, ".st-modal h2, .st-modal p", "center");
  await assertActions(page, ".st-modal__footer", ["Make it public"], width);
  await capture("message");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".st-modal", { hidden: true });

  await page.click("nav button:nth-child(2)");
  await page.waitForSelector(".st-modal.st-confirm-dialog .st-confirm-dialog__actions button");
  await assertTextAlign(page, ".st-confirm-dialog__title, .st-confirm-dialog__message", "center");
  await assertActions(page, ".st-confirm-dialog__actions", ["Confirm", "Cancel"], width);
  await capture("confirmation");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".st-modal", { hidden: true });

  await page.click("nav button:nth-child(3)");
  await page.waitForSelector(".st-modal");
  await assertTextAlign(page, ".st-modal h2, .st-modal p, .st-modal label", "start");
  await assertActions(page, ".st-modal__footer", ["Continue"], width, "start");
  await capture("form");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".st-modal", { hidden: true });

  const log = '[role="log"]';
  const hasRing = node => getComputedStyle(node).outlineStyle !== "none" && parseFloat(getComputedStyle(node).outlineWidth) > 0;
  // Start in keyboard mode so the browser would ordinarily paint the inherited ring.
  const update = ':is(button[data-case="session-update"], st-button[data-case="session-update"] button)';
  const reply = ':is(button[data-case="reply"], st-button[data-case="reply"] button)';
  await page.$eval(update, button => button.focus());
  await page.keyboard.press("Tab");
  assert.equal(await page.$eval(log, node => document.activeElement === node), true);
  assert.equal(await page.$eval(log, hasRing), true);
  await page.keyboard.down("Shift");
  await page.keyboard.press("Tab");
  await page.keyboard.up("Shift");
  await page.keyboard.press("Enter");
  await page.waitForFunction(selector => document.activeElement === document.querySelector(selector), {}, log);
  assert.equal(await page.$eval(log, hasRing), false);
  await capture("chat-program-update");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.$eval(log, hasRing), true);

  await page.$eval(update, button => button.click());
  await page.waitForFunction(selector => {
    const thread = document.querySelector(selector);
    return document.activeElement === thread && thread.querySelectorAll("article").length === 3;
  }, {}, log);
  await page.keyboard.press("Tab");
  assert.equal(await page.$eval(reply, node => document.activeElement === node), true);
  assert.equal(await page.$eval(reply, hasRing), true);
  await capture("chat-after-tab");

  const ratios = await page.$$eval(".st-badge", badges => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const luminance = color => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map(byte => {
        const s = byte / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return badges.map(badge => {
      const { color, backgroundColor } = getComputedStyle(badge);
      const [lighter, darker] = [luminance(color), luminance(backgroundColor)].sort((a, b) => b - a);
      return { tone: badge.textContent.trim(), ratio: (lighter + 0.05) / (darker + 0.05) };
    });
  });
  assert.equal(ratios.length, 6);
  for (const { tone, ratio } of ratios) assert.ok(ratio >= 4.5, `${theme} ${tone}: ${ratio.toFixed(2)}:1`);
  await capture("badges", '[aria-label="Badge tones"]');

  if (width === 320) {
    await assertRtlActions(page, framework);
    await capture("rtl-actions", ".st-alert");
  }
}
