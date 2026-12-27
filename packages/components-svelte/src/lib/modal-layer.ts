// Canonical source for all four packages. Run node scripts/sync-modal-layer.mjs after edits.
type Layer = {
  dialog: HTMLElement;
  opener: HTMLElement | null;
  dismiss: () => void;
  lockScroll: boolean;
};

type Stack = {
  layers: Layer[];
  previous: Map<Element, string | null>;
  observer: MutationObserver;
  listener: (event: KeyboardEvent) => void;
  overflow?: string;
};

// Standalone mounts and different framework bundles can share one document.
const stackKey = Symbol.for("@sentropic/modal-stack/v1");
type ModalDocument = Document & { [stackKey]?: Stack };

function sync(doc: ModalDocument, stack: Stack) {
  const { layers, previous, observer } = stack;
  observer.disconnect();
  const state = new Map<Element, boolean>();
  // Inert only sibling subtrees, never an ancestor of the active backdrop.
  // Recompute when a host inserts a new sibling or opens into an inert branch.
  let branch = layers.at(-1)?.dialog.parentElement;
  while (branch && branch !== doc.body && branch.parentElement) {
    // A second host can itself have been inert before either dialog opened.
    if (branch.hasAttribute("inert") || previous.has(branch)) state.set(branch, false);
    const parent = branch.parentElement;
    observer.observe(parent, { childList: true });
    for (const sibling of Array.from(parent.children)) {
      if (sibling !== branch) state.set(sibling, true);
    }
    branch = parent;
  }
  for (const [element, value] of previous) {
    if (state.has(element)) continue;
    if (value === null) element.removeAttribute("inert");
    else element.setAttribute("inert", value);
    previous.delete(element);
  }
  for (const [element, inert] of state) {
    if (!previous.has(element)) previous.set(element, element.getAttribute("inert"));
    element.toggleAttribute("inert", inert);
  }
  if (layers.some(layer => layer.lockScroll)) {
    stack.overflow ??= doc.body.style.overflow;
    doc.body.style.overflow = "hidden";
  } else if (stack.overflow !== undefined) {
    doc.body.style.overflow = stack.overflow;
    delete stack.overflow;
  }
}

function onKey(event: KeyboardEvent) {
  const doc = (event.currentTarget as Window).document as ModalDocument;
  const top = doc[stackKey]?.layers.at(-1);
  if (!top || event.defaultPrevented) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    top.dismiss();
    return;
  }
  if (event.key !== "Tab") return;
  const { dialog } = top;
  const stops = Array.from(dialog.querySelectorAll<HTMLElement>(
    'a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]'
  )).filter(el => el.tabIndex >= 0 && !el.matches(":disabled,input[type=hidden]") &&
    !el.closest("[hidden],[inert]") && el.checkVisibility?.({ visibilityProperty: true }) !== false);
  const active = doc.activeElement;
  if (!stops.length || !dialog.contains(active) || active === dialog ||
      active === (event.shiftKey ? stops[0] : stops.at(-1))) {
    event.preventDefault();
    const target = event.shiftKey ? stops.at(-1) : stops[0];
    (target ?? dialog).focus();
  }
}

/** Install once per open interval. Dispose on actual close or unmount, even out of order. */
export function enterModal(dialog: HTMLElement, dismiss: () => void, lockScroll = true) {
  const doc: ModalDocument = dialog.ownerDocument;
  const view = doc.defaultView!;
  if (!doc[stackKey]) {
    const observer = new view.MutationObserver(() => {
      if (doc[stackKey]) sync(doc, doc[stackKey]);
    });
    doc[stackKey] = { layers: [], previous: new Map(), observer, listener: onKey };
    view.addEventListener("keydown", onKey, true);
  }
  const stack = doc[stackKey];
  const opener = doc.activeElement instanceof view.HTMLElement ? doc.activeElement : null;
  const layer = { dialog, opener, dismiss, lockScroll };
  const backdrop = dialog.parentElement!;
  // A click on a static backdrop must not move focus to the document body.
  function keepFocus(event: MouseEvent) {
    if (event.target === backdrop) event.preventDefault();
  }
  backdrop.addEventListener("mousedown", keepFocus);
  stack.layers.push(layer);
  sync(doc, stack);
  dialog.querySelector<HTMLElement>(".st-modal__close")?.focus({ preventScroll: true });

  return () => {
    backdrop.removeEventListener("mousedown", keepFocus);
    const index = stack.layers.indexOf(layer);
    if (index < 0) return;
    const next = stack.layers[index + 1];
    if (next && dialog.contains(next.opener)) next.opener = layer.opener;
    stack.layers.splice(index, 1);
    sync(doc, stack);
    if (!stack.layers.length) {
      view.removeEventListener("keydown", stack.listener, true);
      delete doc[stackKey];
    }
    if (next) return;
    const parent = stack.layers.at(-1)?.dialog;
    const target = layer.opener;
    if (target?.isConnected && (!parent || parent.contains(target))) target.focus({ preventScroll: true });
    else parent?.querySelector<HTMLElement>(".st-modal__close")?.focus({ preventScroll: true });
  };
}
