// Canonical source for all five packages. Run node scripts/sync-modal-layer.mjs after edits.
type Layer = {
  dialog: HTMLElement;
  opener: HTMLElement | null;
  dismiss: () => boolean;
  lockScroll: boolean;
};

type Stack = {
  layers: Layer[];
  previous: Map<Element, string | null>;
  observer: MutationObserver;
  listener: (event: KeyboardEvent) => void;
  documentListener: (event: KeyboardEvent) => void;
  trap: (event: KeyboardEvent) => void;
  overflow?: string;
};

// Standalone mounts and different framework bundles can share one document.
const stackKey = Symbol.for("@sentropic/modal-stack/v1");
type ModalDocument = Document & { [stackKey]?: Stack };
const modal = '[aria-modal="true"]';
const surfaces = '[data-st-modal-allow],[role="status"],[role="alert"],[role="log"],[aria-live]:not([aria-live="off"])';
// Exclude the entire lower dialog even when deciding whether to split an ancestor.
const allow = `:is(${surfaces}):not(${modal}, ${modal} *)`;

function sync(doc: ModalDocument, stack: Stack, records = stack.observer.takeRecords(), release = false) {
  const { layers, previous, observer } = stack;
  observer.disconnect();
  // We only observe host writes. Drain pending records even on synchronous teardown.
  for (const record of records) {
    const element = record.target as Element;
    if (record.attributeName === "inert" && previous.has(element)) {
      previous.set(element, element.getAttribute("inert"));
    }
  }
  const state = new Map<Element, boolean>();
  // Split branches containing announcers or host portals so their siblings stay inert.
  function isolate(element: Element) {
    if (element.matches(allow)) {
      // Even a marked portal may also contain a lower dialog.
      for (const dialog of element.querySelectorAll(modal)) state.set(dialog, true);
      return;
    }
    if (!element.querySelector(allow)) state.set(element, true);
    else for (const child of Array.from(element.children)) isolate(child);
  }
  let branch = release ? null : layers.at(-1)?.dialog.parentElement;
  while (branch && branch !== doc.body && branch.parentElement) {
    if (branch.hasAttribute("inert") || previous.has(branch)) state.set(branch, false);
    const parent = branch.parentElement;
    for (const sibling of Array.from(parent.children)) {
      if (sibling !== branch) isolate(sibling);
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
  if (layers.length) observer.observe(doc.body, {
    childList: true, subtree: true, attributeFilter: ["inert", "role", "aria-live", "aria-modal", "data-st-modal-allow"]
  });
  if (layers.some(layer => layer.lockScroll)) {
    stack.overflow ??= doc.body.style.overflow;
    doc.body.style.overflow = "hidden";
  } else if (stack.overflow !== undefined) {
    doc.body.style.overflow = stack.overflow;
    delete stack.overflow;
  }
}

function activeElement(doc: Document) {
  let active = doc.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active instanceof doc.defaultView!.HTMLElement ? active : null;
}

function contains(dialog: HTMLElement, node: Element | null): boolean {
  while (node) {
    if (dialog.contains(node)) return true;
    node = (node.getRootNode() as ShadowRoot).host;
  }
  return false;
}

function tabStops(dialog: HTMLElement) {
  const view = dialog.ownerDocument.defaultView!;
  const stops: HTMLElement[] = [];
  // Opacity alone does not remove a control from native sequential navigation.
  // Remember which adjacent visible stops would otherwise have a hidden stop between them.
  const gaps = new Set<number>();
  function visit(element: Element, transparent = false) {
    if (element.matches("[hidden],[inert]")) return;
    const style = view.getComputedStyle(element);
    if (style.display === "none" || style.contentVisibility === "hidden") return;
    transparent ||= style.opacity === "0";
    if (element instanceof view.HTMLElement &&
        (element.tabIndex >= 0 || element.matches('[contenteditable]:not([contenteditable="false"]):not([tabindex])')) &&
        !element.matches(":disabled,input[type=hidden]") && style.visibility === "visible" &&
        element.checkVisibility?.({ visibilityProperty: true }) !== false) {
      if (transparent) gaps.add(stops.length);
      else stops.push(element);
    }
    const assigned = element instanceof view.HTMLSlotElement
      ? element.assignedElements({ flatten: true }) : [];
    for (const child of assigned.length ? assigned : Array.from((element.shadowRoot ?? element).children)) visit(child, transparent);
  }
  for (const child of Array.from(dialog.children)) visit(child);
  return { stops, gaps };
}

function listenEscape(host: HTMLElement, target: Document | Window, close: () => void, directOnly = false, canClose?: () => boolean) {
  function onKey(event: Event) {
    if (directOnly && (event.bubbles || event.target !== target)) return;
    if (!("key" in event) || event.key !== "Escape" || event.defaultPrevented) return;
    if (!host.isConnected || host.closest("[inert]")) return;
    if (canClose && !canClose()) return;
    event.preventDefault();
    close();
  }
  target.addEventListener("keydown", onKey);
  return () => target.removeEventListener("keydown", onKey);
}

// A nested menu runs after its items, before the enclosing window handler.
// Standalone menus retain their window shortcut and their own focus policy.
export function listenMenuEscape(host: HTMLElement, close: (inDialog: boolean) => void) {
  const doc = host.ownerDocument;
  const inDialog = !!host.closest(modal);
  return listenEscape(host, inDialog ? doc : doc.defaultView!, () => close(inDialog));
}

export function listenPopoverEscape(host: HTMLElement, close: () => void) {
  return listenEscape(host, host.ownerDocument, () => {
    if (host.closest(modal)) {
      host.querySelector<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')?.focus();
    }
    // Focus can itself open a hover popover. Dismiss after its focus handler runs.
    close();
  });
}

export function listenDrawerEscape(panel: HTMLElement, close: () => void, canClose?: () => boolean) {
  const doc = panel.ownerDocument;
  const stop = listenEscape(panel, doc.defaultView!, close, false, canClose);
  // A document shortcut may be dispatched without bubbling to window.
  const stopDirect = listenEscape(panel, doc, close, true, canClose);
  return () => { stopDirect(); stop(); };
}

function onDocumentEscape(event: KeyboardEvent) {
  if (!event.bubbles && event.target === event.currentTarget) onEscape(event);
}

function onEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const target = event.currentTarget as Window | Document;
  const doc: ModalDocument = "document" in target ? target.document : target;
  if (!doc[stackKey]?.layers.at(-1)?.dismiss()) return;
  event.preventDefault();
  event.stopPropagation();
}

function trapTab(event: KeyboardEvent) {
  if (event.key !== "Tab" || event.defaultPrevented) return;
  const doc = (event.currentTarget as Window).document as ModalDocument;
  const top = doc[stackKey]?.layers.at(-1);
  if (!top) return;
  trapDialogTab(event, top.dialog);
}

export function trapDialogTab(event: KeyboardEvent, dialog: HTMLElement) {
  const doc = dialog.ownerDocument;
  const { stops, gaps } = tabStops(dialog);
  const active = activeElement(doc);
  if (!stops.length || !contains(dialog, active) || active === dialog ||
      active === (event.shiftKey ? stops[0] : stops.at(-1))) {
    event.preventDefault();
    const target = event.shiftKey ? stops.at(-1) : stops[0];
    (target ?? dialog).focus();
  } else if (active && gaps.size) {
    const index = stops.indexOf(active);
    if (index >= 0 && gaps.has(event.shiftKey ? index : index + 1)) {
      event.preventDefault();
      stops[index + (event.shiftKey ? -1 : 1)]?.focus();
    }
  }
}

function focusDialog(dialog: HTMLElement) {
  const preferred = dialog.querySelector<HTMLElement>(
    "button[data-st-modal-initial-focus]:not(:disabled), [data-st-modal-initial-focus] button:not(:disabled), [data-modal-initial-focus] button:not(:disabled)",
  );
  (preferred ?? dialog.querySelector<HTMLElement>(".st-modal__close") ?? dialog).focus({ preventScroll: true });
}

/** Install once per open interval. Dispose on actual close or unmount, even out of order. */
export function enterModal(dialog: HTMLElement, dismiss: () => boolean, lockScroll: boolean) {
  const doc: ModalDocument = dialog.ownerDocument;
  const view = doc.defaultView!;
  if (!doc[stackKey]) {
    const observer = new view.MutationObserver(records => {
      const current = doc[stackKey];
      const top = current?.layers.at(-1);
      // Content updates inside the active dialog cannot change its sibling branches.
      if (current && top && records.some(record => !top.dialog.contains(record.target))) {
        sync(doc, current, records);
      }
    });
    doc[stackKey] = { layers: [], previous: new Map(), observer, listener: onEscape, documentListener: onDocumentEscape, trap: trapTab };
    // Let inner controls consume Escape on the way up, but capture Tab for the trap.
    view.addEventListener("keydown", trapTab, true);
    doc.addEventListener("keydown", onDocumentEscape);
    view.addEventListener("keydown", onEscape);
  }
  const stack = doc[stackKey];
  const active = activeElement(doc);
  const layer: Layer = { dialog, opener: contains(dialog, active) ? null : active, dismiss, lockScroll };
  const backdrop = dialog.parentElement!;
  function keepFocus(event: MouseEvent) {
    if (event.target === backdrop) event.preventDefault();
  }
  backdrop.addEventListener("mousedown", keepFocus);
  stack.layers.push(layer);
  sync(doc, stack);
  focusDialog(dialog);

  return {
    setLockScroll(value: boolean) {
      if (layer.lockScroll === value) return;
      layer.lockScroll = value;
      sync(doc, stack);
    },
    close(callback: () => void) {
      if (stack.layers.at(-1) !== layer) return;
      // A synchronous onClose may focus an otherwise inert destination. Reapply
      // isolation if the controlled component stays open until a later render.
      sync(doc, stack, undefined, true);
      try {
        callback();
      } finally {
        if (stack.layers.at(-1) === layer) {
          const chosen = activeElement(doc);
          if (chosen && chosen !== doc.body && !contains(dialog, chosen)) layer.opener = chosen;
          sync(doc, stack);
        }
      }
    },
    destroy() {
      backdrop.removeEventListener("mousedown", keepFocus);
      const index = stack.layers.indexOf(layer);
      if (index < 0) return;
      const next = stack.layers[index + 1];
      if (next && contains(dialog, next.opener)) next.opener = layer.opener;
      stack.layers.splice(index, 1);
      sync(doc, stack);
      if (!stack.layers.length) {
        view.removeEventListener("keydown", stack.trap, true);
        doc.removeEventListener("keydown", stack.documentListener);
        view.removeEventListener("keydown", stack.listener);
        delete doc[stackKey];
      }
      if (next) return;
      const current = activeElement(doc);
      if (current && current !== doc.body && !contains(dialog, current)) return;
      const parent = stack.layers.at(-1)?.dialog;
      const target = layer.opener;
      if (target?.isConnected && (!parent || contains(parent, target))) target.focus({ preventScroll: true });
      else if (parent) focusDialog(parent);
    }
  };
}
