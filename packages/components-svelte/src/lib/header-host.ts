import { hostBridge, type HostView } from "./host-bridge.js";

export type HostMode = "auto" | "preserve";

const controlSelector = [
  "a[href]", "button:enabled", "input:enabled:not([type=hidden])",
  "select:enabled", "textarea:enabled", "[contenteditable=true]", "summary",
].join(",");

function visible(element: Element) {
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible";
}

function focusFirst(header: HTMLElement) {
  const control = [...header.querySelectorAll<HTMLElement>(controlSelector)].find(visible);
  if (control) control.focus({ preventScroll: true });
}

function focusBody(doc: Document) {
  const body = doc.body;
  if (!body) return;
  const previous = body.getAttribute("tabindex");
  body.tabIndex = -1;
  body.focus({ preventScroll: true });
  if (previous === null) body.removeAttribute("tabindex");
  else body.setAttribute("tabindex", previous);
}

function modalDisplayed(doc: Document) {
  return [...doc.querySelectorAll("dialog[open], [role='dialog'][aria-modal='true']")].some(visible);
}

export function bindHeader(header: HTMLElement) {
  const doc = header.ownerDocument;
  const win = doc.defaultView;
  const root = doc.documentElement;
  if (!win) return;

  let hasContent = false;
  let mode: HostMode | undefined;
  let view: HostView = "full";
  let hosted = false;
  let open = false;
  let button: HTMLButtonElement | undefined;
  let generatedId: string | undefined;
  let unsubscribe: (() => void) | undefined;
  let bridge: ReturnType<typeof hostBridge> | undefined;
  let observed = false;
  let outsideTimer: number | undefined;
  let extraPadding = 0;
  let originalPadding = "";
  let originalPaddingPriority = "";
  let listeners: AbortController | undefined;
  const initiallyInert = header.hasAttribute("inert");

  const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
  const attributes = typeof MutationObserver === "undefined" ? undefined : new MutationObserver(() => {
    syncHosted();
    syncButton();
  });

  function syncHosted() {
    if (header.classList.contains("st-header--hosted") !== hosted) {
      header.classList.toggle("st-header--hosted", hosted);
    }
  }

  function measure(exclude?: HTMLElement | ResizeObserverEntry[]) {
    const bar = [...doc.querySelectorAll<HTMLElement>("header.st-header")].find((candidate) =>
      candidate !== exclude && visible(candidate) && !candidate.hasAttribute("data-st-header-view"));
    if (bar) root.style.setProperty("--st-header-offset", `${bar.getBoundingClientRect().height}px`);
    else if (exclude === header) root.style.removeProperty("--st-header-offset");
    else root.style.setProperty("--st-header-offset", "0px");

    const scrolling = doc.scrollingElement ?? root;
    const needsSpace = button && scrolling.scrollHeight - extraPadding > scrolling.clientHeight;
    if (needsSpace && !extraPadding) {
      originalPadding = root.style.getPropertyValue("padding-block-end");
      originalPaddingPriority = root.style.getPropertyPriority("padding-block-end");
      const base = getComputedStyle(root).paddingBlockEnd;
      root.style.setProperty("padding-block-end",
        `calc(${base || "0px"} + var(--st-header-button-space, 68px) + env(safe-area-inset-bottom, 0px))`,
        originalPaddingPriority);
      extraPadding = Math.max(0, (parseFloat(getComputedStyle(root).paddingBlockEnd) || 0) - (parseFloat(base) || 0));
    } else if (!needsSpace && extraPadding) {
      if (originalPadding) root.style.setProperty("padding-block-end", originalPadding, originalPaddingPriority);
      else root.style.removeProperty("padding-block-end");
      extraPadding = 0;
    }
  }

  function syncButton() {
    if (!button) return;
    if (!header.id) {
      let index = 1;
      while (doc.getElementById(`st-page-header-${index}`)) index++;
      header.id = generatedId = `st-page-header-${index}`;
    }
    const lang = header.closest("[lang]")?.getAttribute("lang")?.toLowerCase();
    button.setAttribute("aria-label", !lang || lang.startsWith("fr")
      ? "Actions et navigation de la page"
      : "Page navigation and actions");
    button.setAttribute("aria-controls", header.id);
    button.setAttribute("aria-expanded", String(open));
  }

  function render() {
    if (view === "full") header.removeAttribute("data-st-header-view");
    else header.dataset.stHeaderView = open ? "sheet" : view;
    if (initiallyInert || (view !== "full" && !open)) header.setAttribute("inert", "");
    else header.removeAttribute("inert");
    syncHosted();

    if (view === "collapsed" && hasContent) {
      if (!button) {
        button = doc.createElement("button");
        button.type = "button";
        button.className = "st-header__page-button";
        const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        const menu = doc.createElementNS(svg.namespaceURI, "path");
        menu.setAttribute("d", "M4 5h16M4 12h16M4 19h16");
        const close = doc.createElementNS(svg.namespaceURI, "path");
        close.setAttribute("d", "m6 6 12 12M18 6 6 18");
        svg.append(menu, close);
        button.append(svg);
        button.addEventListener("click", toggle);
        header.after(button);
      }
      syncButton();
    } else if (button) {
      button.remove();
      button = undefined;
    }
    measure();
  }

  function closeSheet(returnFocus: boolean) {
    if (!open) return;
    open = false;
    listeners?.abort();
    listeners = undefined;
    render();
    if (returnFocus) button?.focus({ preventScroll: true });
  }

  function outside(event: PointerEvent) {
    const path = event.composedPath();
    if (path.includes(header) || (button && path.includes(button)) || modalDisplayed(doc)) return;
    closeSheet(false);
    // Pointer down's default action assigns focus after this listener returns.
    outsideTimer = win!.setTimeout(() => {
      outsideTimer = undefined;
      if (button && !open && !doc.activeElement?.matches(controlSelector)) button.focus({ preventScroll: true });
    }, 0);
  }

  function escape(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented || modalDisplayed(doc)) return;
    event.preventDefault();
    closeSheet(true);
  }

  function link(event: MouseEvent) {
    const anchor = (event.target as Element | null)?.closest?.("a[href]");
    if (!anchor || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    queueMicrotask(() => { if (!event.defaultPrevented) closeSheet(false); });
  }

  function toggle() {
    if (open) {
      closeSheet(true);
      return;
    }
    open = true;
    render();
    listeners = new AbortController();
    const options = { signal: listeners.signal };
    doc.addEventListener("pointerdown", outside, { ...options, capture: true });
    doc.addEventListener("keydown", escape, options);
    header.addEventListener("click", link, options);
    focusFirst(header);
  }

  function changeView(next: HostView, late: boolean) {
    const wasHosted = hosted;
    hosted = bridge?.answered?.() ?? (hosted || next === "collapsed");
    if (next === view && hosted === wasHosted) return;
    const active = doc.activeElement;
    const wasInHeader = header.contains(active);
    const wasOnButton = active === button;
    const wasInSheet = open && wasInHeader;
    const height = view === "full" && next === "collapsed" && late
      ? header.getBoundingClientRect().height
      : 0;

    if (next !== view) {
      if (getComputedStyle(root).position === "static") {
        root.style.bottom = root.style.bottom === "0px" ? "" : "0px";
      }
      if (open) {
        open = false;
        listeners?.abort();
        listeners = undefined;
      }
      view = next;
    }
    render();
    if (height && win!.scrollY > 0) {
      win!.scrollTo({ top: Math.max(0, win!.scrollY - height), behavior: "instant" });
    }
    if (view === "full" && (wasOnButton || wasInHeader)) {
      if (wasInSheet || !active || !visible(active)) focusFirst(header);
    } else if (view !== "full" && !open && wasInHeader) {
      if (button) button.focus({ preventScroll: true });
      else focusBody(doc);
    }
  }

  function onResize() { measure(); }
  function release() {
    unsubscribe?.();
    bridge?.release();
    unsubscribe = undefined;
    bridge = undefined;
  }

  return {
    update(nextMode: HostMode, suppliedContent: boolean) {
      const contentChanged = suppliedContent !== hasContent;
      hasContent = suppliedContent;
      if (nextMode !== mode) {
        mode = nextMode;
        release();
        if (mode === "auto") {
          const candidate = hostBridge(win!);
          if (candidate.claim()) {
            bridge = candidate;
            unsubscribe = candidate.subscribe(changeView);
          }
        }
        changeView(bridge?.view() ?? "full", false);
      }
      if (contentChanged) {
        const restoreBody = !hasContent && (doc.activeElement === button || (open && header.contains(doc.activeElement)));
        if (!hasContent) closeSheet(false);
        render();
        if (restoreBody) focusBody(doc);
      }
      if (!observed) {
        observed = true;
        resize?.observe(header);
        resize?.observe(root);
        if (doc.body) resize?.observe(doc.body);
        win!.addEventListener("resize", onResize);
        attributes?.observe(header, { attributes: true, attributeFilter: ["class", "id", "lang"] });
        for (let ancestor = header.parentElement; ancestor; ancestor = ancestor.parentElement) {
          attributes?.observe(ancestor, { attributes: true, attributeFilter: ["lang"] });
        }
        measure();
      }
    },
    destroy() {
      release();
      listeners?.abort();
      if (outsideTimer !== undefined) win!.clearTimeout(outsideTimer);
      resize?.disconnect();
      attributes?.disconnect();
      win!.removeEventListener("resize", onResize);
      button?.remove();
      button = undefined;
      header.removeAttribute("data-st-header-view");
      header.classList.remove("st-header--hosted");
      if (!initiallyInert) header.removeAttribute("inert");
      if (header.id === generatedId) header.removeAttribute("id");
      measure(header);
    },
  };
}
