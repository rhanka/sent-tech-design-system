import assert from "node:assert/strict";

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

  try {
    await render({ ...base, locale: "fr-CA" });
    assert.equal(dialog().getAttribute("aria-label"), base.title);
    assert.equal(dialog().querySelector(".st-confirm-dialog__message").textContent.trim(), "The contact moves to the archive.");
    assert.deepEqual(buttons().map(button => button.textContent.trim()), ["Valider", "Annuler"]);
    assert.ok(buttons().every(button => button.type === "button" && !button.firstElementChild));
    assert.equal(document.activeElement, buttons()[0]);
    assert.equal(document.body.style.overflow, "hidden");
    buttons()[0].click();
    assert.equal(confirmed, 1);
    assert.ok(dialog());

    await render({ ...base, open: false });
    assert.equal(dialog(), null);
    assert.equal(document.activeElement, opener);

    await render({ ...base, locale: "en-CA", tone: "danger" });
    assert.deepEqual(buttons().map(button => button.textContent.trim()), ["Confirm", "Cancel"]);
    assert.equal(document.activeElement, buttons()[1]);
    assert.ok(buttons()[0].classList.contains("st-button--danger"));

    await render({ ...base, locale: "en-CA", tone: "danger", busy: true });
    assert.equal(dialog().querySelector('[role="status"]').textContent.trim(), "Confirming…");
    assert.ok(buttons().every(button => button.disabled));
    buttons().forEach(button => button.click());
    escape();
    backdrop();
    assert.equal(dialog().querySelector(".st-modal__close"), null);
    assert.equal(confirmed, 1);
    assert.equal(cancelled, 0);

    await render({ ...base, locale: "en-CA", tone: "danger", busy: true, error: "Try again." });
    assert.equal(dialog().querySelector('[role="alert"]').textContent.trim(), "Try again.");
    assert.ok(buttons().every(button => !button.disabled));
    buttons()[0].click();
    assert.equal(confirmed, 2);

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
