import assert from "node:assert/strict";
import { computeAccessibleName } from "dom-accessibility-api";

/**
 * Exercise the same controlled-dialog behavior in each framework's DOM test.
 * The driver accepts the shared state and translates callbacks and body content
 * to the framework's public API.
 */
export async function assertConfirmDialog(render) {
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
  const escape = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  const backdrop = () => dialog().parentElement.click();
  const close = () => dialog().querySelector(".st-modal__close");
  const tab = () => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  const overflow = document.body.style.overflow;

  try {
    await render({ ...base, locale: "fr-CA" });
    const duplicateTitle = dialog().querySelector(".st-modal__title");
    duplicateTitle.style.display = "none";
    assert.equal(computeAccessibleName(dialog()), base.title);
    duplicateTitle.style.removeProperty("display");
    assert.equal(dialog().querySelector(".st-confirm-dialog__message").textContent.trim(), "The contact moves to the archive.");
    assert.deepEqual(buttons().map(button => button.textContent.trim()), ["Valider", "Annuler"]);
    assert.ok(buttons().every(button => button.type === "button" && !button.firstElementChild));
    assert.equal(document.activeElement, buttons()[0]);
    assert.equal(document.body.style.overflow, "hidden");
    await render({ ...base, title: "" });
    assert.equal(computeAccessibleName(dialog()), "Modal");
    await render({ ...base, locale: "fr-CA" });
    buttons()[0].click();
    buttons()[0].click();
    assert.equal(confirmed, 1);
    assert.ok(dialog());

    await render({ ...base, locale: "fr-CA", error: "Try again." });
    buttons()[0].click();
    buttons()[0].click();
    assert.equal(confirmed, 2);

    await render({ ...base, open: false, error: "Try again." });
    assert.equal(dialog(), null);
    assert.equal(document.activeElement, opener);
    assert.equal(document.body.style.overflow, overflow);

    const danger = { ...base, locale: "en-CA", tone: "danger", error: "Try again." };
    await render(danger);
    assert.deepEqual(buttons().map(button => button.textContent.trim()), ["Confirm", "Cancel"]);
    assert.equal(document.activeElement, buttons()[1]);
    assert.ok(buttons()[0].classList.contains("st-button--danger"));

    const [confirm, cancel] = buttons();
    confirm.focus();
    confirm.click();
    assert.equal(confirmed, 3);

    await render({ ...danger, busy: true });
    assert.equal(dialog().querySelector('[role="status"]').textContent.trim(), "Confirming…");
    assert.equal(document.activeElement, confirm);
    assert.ok([...buttons(), close()].every(button => !button.disabled && button.getAttribute("aria-disabled") === "true"));

    await render({ ...danger, busy: true, error: "Network failed." });
    assert.equal(computeAccessibleName(dialog()), base.title);
    assert.equal(dialog().querySelector('[role="alert"]').textContent.trim(), "Network failed.");
    assert.equal(document.activeElement, confirm);
    [...buttons(), close()].forEach(button => button.click());
    escape();
    backdrop();
    assert.equal(confirmed, 3);
    assert.equal(cancelled, 0);
    cancel.focus();
    tab();
    assert.equal(document.activeElement, close());

    await render({ ...danger, error: "Network failed." });
    assert.equal(document.activeElement, confirm);
    assert.ok([...buttons(), close()].every(button => button.getAttribute("aria-disabled") !== "true"));
    confirm.click();
    confirm.click();
    assert.equal(confirmed, 4);

    const closeButton = close();
    closeButton.focus();
    await render({ ...danger, busy: true, error: "Network failed." });
    assert.equal(document.activeElement, closeButton);
    cancel.focus();
    await render({ ...danger, error: "Network failed." });
    assert.equal(document.activeElement, closeButton);
    confirm.click();
    assert.equal(confirmed, 5);

    for (const dismiss of [escape, backdrop, () => dialog().querySelector(".st-modal__close").click(), () => buttons()[1].click()]) {
      const before = cancelled;
      dismiss();
      assert.equal(cancelled, before + 1);
    }
  } finally {
    await render({ ...base, open: false });
    opener.remove();
  }
}
