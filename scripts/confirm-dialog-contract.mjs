import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeAccessibleName } from "dom-accessibility-api";

/**
 * Exercise the same controlled-dialog behavior in each framework's DOM test.
 * The driver accepts the shared state and translates callbacks and body content
 * to the framework's public API.
 */
export async function assertConfirmDialog(render, framework) {
  const stylePath = framework === "svelte" ? "lib/ConfirmDialog.svelte" : "styles.css";
  const sourcePath = resolve(dirname(fileURLToPath(import.meta.url)), `../packages/components-${framework}/src`, stylePath);
  const source = readFileSync(sourcePath, "utf8");
  // Load the title rule explicitly because the test runners can stub stylesheet imports.
  const titleRule = source.match(/\.st-confirm-dialog\s*>\s*\.st-modal__header\s+\.st-modal__title\)?\s*\{([^}]+)\}/);
  assert.ok(titleRule, "The ConfirmDialog title rule exists");
  const stylesheet = document.createElement("style");
  stylesheet.textContent = `.st-confirm-dialog > .st-modal__header .st-modal__title {${titleRule[1]}}`;
  let confirmed = 0;
  let cancelled = 0;
  const controls = {
    onConfirm: () => confirmed++,
    onCancel: () => cancelled++,
  };
  const base = { title: "Archive contact", open: true, ...controls };
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  const dialog = () => document.querySelector(".st-modal.st-confirm-dialog");
  const buttons = () => [...dialog().querySelectorAll(".st-confirm-dialog__actions button")];
  const assertName = expected => {
    assert.equal(computeAccessibleName(dialog()), expected);
    const title = dialog().querySelector(".st-modal__title");
    assert.equal(title?.textContent.trim(), expected);
    assert.notEqual(getComputedStyle(title).display, "none");
  };
  const clickConfirm = detail => buttons()[0].dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
  const escape = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  const backdrop = () => dialog().parentElement.click();
  const close = () => dialog().querySelector(".st-modal__close");
  const tab = () => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  const overflow = document.body.style.overflow;

  try {
    document.head.append(stylesheet);
    assert.equal(stylesheet.sheet?.cssRules.length, 1);
    await render({ ...base, locale: "fr-CA" });
    assertName(base.title);
    assert.equal(dialog().querySelector(".st-confirm-dialog__message").textContent.trim(), "The contact moves to the archive.");
    assert.deepEqual(buttons().map(button => button.textContent.trim()), ["Valider", "Annuler"]);
    assert.ok(buttons().every(button => button.type === "button" && !button.firstElementChild));
    assert.ok(document.activeElement === buttons()[1], "Default dialogs initially focus Cancel");
    assert.equal(document.body.style.overflow, "hidden");
    await render({ ...base, title: "" });
    assertName("Modal");
    await render({ ...base, locale: "fr-CA" });
    buttons()[0].click();
    buttons()[0].click();
    assert.equal(confirmed, 1);
    assert.ok(dialog());

    await render({ ...base, locale: "fr-CA", error: "Try again." });
    buttons()[0].click();
    buttons()[0].click();
    assert.equal(confirmed, 2);

    // The host refuses again without changing any controlled props.
    await Promise.resolve();
    clickConfirm(1);
    await Promise.resolve();
    clickConfirm(2);
    assert.equal(confirmed, 3);
    await Promise.resolve();
    clickConfirm(1);
    assert.equal(confirmed, 4);
    assert.equal(dialog().querySelector('[role="alert"]').textContent.trim(), "Try again.");
    assert.equal(dialog().querySelectorAll('h2:not([aria-hidden="true"])').length, 1);

    await render({ ...base, open: false, error: "Try again." });
    assert.ok(dialog() === null, "Closing removes the dialog");
    assert.ok(document.activeElement === opener, "Closing restores focus to the opener");
    assert.equal(document.body.style.overflow, overflow);

    await render({ ...base, error: "Try again." });
    assert.ok(document.activeElement === buttons()[1], "Dialogs opened with an error initially focus Cancel");
    await render({ ...base, open: false });
    assert.ok(document.activeElement === opener, "Closing restores focus to the opener");

    const danger = { ...base, locale: "en-CA", tone: "danger", error: "Try again." };
    await render(danger);
    assert.deepEqual(buttons().map(button => button.textContent.trim()), ["Confirm", "Cancel"]);
    assert.ok(document.activeElement === buttons()[1], "Danger dialogs initially focus Cancel");
    assert.ok(buttons()[0].classList.contains("st-button--danger"));

    const [confirm, cancel] = buttons();
    confirm.focus();
    confirm.click();
    assert.equal(confirmed, 5);

    await render({ ...danger, busy: true });
    assert.equal(dialog().querySelector('[role="status"]').textContent.trim(), "Confirming…");
    assert.ok(document.activeElement === confirm, "Confirm retains focus across the state change");
    assert.ok([...buttons(), close()].every(button => !button.disabled && button.getAttribute("aria-disabled") === "true"));

    await render({ ...danger, busy: true, error: "Network failed." });
    assertName(base.title);
    assert.equal(dialog().querySelector('[role="alert"]').textContent.trim(), "Network failed.");
    assert.ok(document.activeElement === confirm, "Confirm retains focus across the state change");
    [...buttons(), close()].forEach(button => button.click());
    escape();
    backdrop();
    assert.equal(confirmed, 5);
    assert.equal(cancelled, 0);
    cancel.focus();
    tab();
    assert.ok(document.activeElement === close(), "Tab moves focus from Cancel to Close");

    await render({ ...danger, error: "Network failed." });
    assert.ok(document.activeElement === confirm, "Confirm retains focus across the state change");
    assert.ok([...buttons(), close()].every(button => button.getAttribute("aria-disabled") !== "true"));
    confirm.click();
    confirm.click();
    assert.equal(confirmed, 6);

    const closeButton = close();
    closeButton.focus();
    await render({ ...danger, busy: true, error: "Network failed." });
    assert.ok(document.activeElement === closeButton, "Close has focus after the busy state changes");
    cancel.focus();
    await render({ ...danger, error: "Network failed." });
    assert.ok(document.activeElement === closeButton, "Close has focus after the busy state changes");
    confirm.click();
    assert.equal(confirmed, 7);

    confirm.focus();
    for (const key of ["Enter", " "]) {
      const before = confirmed;
      const dispatchKey = (type, repeat = false) => confirm.dispatchEvent(
        new KeyboardEvent(type, { key, repeat, bubbles: true, cancelable: true }),
      );
      // jsdom dispatches the events but does not perform native button activation.
      const press = async () => {
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.ok(dispatchKey("keydown"));
        if (key === "Enter") clickConfirm(0);
      };
      const release = () => {
        assert.ok(dispatchKey("keyup"));
        if (key === " ") clickConfirm(0);
      };
      await press();
      const repeated = [];
      for (let i = 0; i < 2; i++) {
        await new Promise(resolve => setTimeout(resolve, 0));
        const allowed = dispatchKey("keydown", true);
        if (key === "Enter" && allowed) clickConfirm(0);
        repeated.push(allowed);
      }
      release();
      assert.equal(confirmed, before + 1, `Holding ${JSON.stringify(key)} confirms once`);
      assert.deepEqual(repeated, [false, false], `Repeated ${JSON.stringify(key)} keydowns are cancelled`);

      await press();
      release();
      assert.equal(confirmed, before + 2, `A fresh ${JSON.stringify(key)} press confirms again`);
    }

    for (const dismiss of [escape, backdrop, () => dialog().querySelector(".st-modal__close").click(), () => buttons()[1].click()]) {
      const before = cancelled;
      dismiss();
      assert.equal(cancelled, before + 1);
    }
  } finally {
    stylesheet.remove();
    await render({ ...base, open: false });
    opener.remove();
  }
}
