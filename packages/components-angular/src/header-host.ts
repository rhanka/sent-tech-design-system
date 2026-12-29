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
  if (!doc.defaultView) return;
  const win = doc.defaultView;
  const root = doc.documentElement;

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
  let linkTimer: number | undefined;
  let extraPadding = 0;
  let originalPadding = "";
  let originalPaddingPriority = "";
  let anchorFrame: number | undefined;
  let originalAnchor: { value: string; priority: string } | undefined;
  let originalBottom: { value: string; priority: string } | undefined;
  let listeners: AbortController | undefined;
  const dialogEscapes = new WeakSet<KeyboardEvent>();
  let addedInert = false;
  let pendingFocus: HTMLElement | undefined;

  const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => measure());
  const attributes = typeof MutationObserver === "undefined" ? undefined : new MutationObserver(() => {
    syncHosted();
    syncButton();
  });

  function syncHosted() {
    if (header.classList.contains("st-header--hosted") !== hosted) {
      header.classList.toggle("st-header--hosted", hosted);
    }
  }

  function measure(exclude?: HTMLElement) {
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
      root.setAttribute("data-st-header-clearance", "");
      extraPadding = Math.max(0, (parseFloat(getComputedStyle(root).paddingBlockEnd) || 0) - (parseFloat(base) || 0));
    } else if (!needsSpace && extraPadding) {
      if (originalPadding) root.style.setProperty("padding-block-end", originalPadding, originalPaddingPriority);
      else root.style.removeProperty("padding-block-end");
      root.removeAttribute("data-st-header-clearance");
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
    button.setAttribute("aria-label", lang === undefined || lang.startsWith("fr")
      ? "Actions et navigation de la page"
      : "Page navigation and actions");
    button.setAttribute("aria-controls", header.id);
    button.setAttribute("aria-expanded", String(open));
  }

  function render() {
    if (view === "full") header.removeAttribute("data-st-header-view");
    else header.dataset.stHeaderView = open ? "sheet" : view;
    if (view !== "full" && !open) {
      if (!header.hasAttribute("inert")) {
        header.setAttribute("inert", "");
        addedInert = true;
      }
    } else if (addedInert) {
      header.removeAttribute("inert");
      addedInert = false;
    }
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

  function stopSheet() {
    open = false;
    listeners?.abort();
    listeners = undefined;
    if (linkTimer !== undefined) {
      win.clearTimeout(linkTimer);
      linkTimer = undefined;
    }
  }

  function closeSheet(returnFocus: boolean) {
    if (!open) return;
    stopSheet();
    render();
    if (returnFocus) button?.focus({ preventScroll: true });
  }

  function outside(event: PointerEvent) {
    const path = event.composedPath();
    if (path.includes(header) || (button && path.includes(button)) || modalDisplayed(doc)) return;
    closeSheet(false);
    // Pointer down's default action assigns focus after this listener returns.
    outsideTimer = win.setTimeout(() => {
      outsideTimer = undefined;
      if (button && !open && !doc.activeElement?.matches(controlSelector)) button.focus({ preventScroll: true });
    }, 0);
  }

  function captureDialogEscape(event: KeyboardEvent) {
    if (event.key === "Escape" && modalDisplayed(doc)) dialogEscapes.add(event);
  }

  function escape(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented || dialogEscapes.has(event) || modalDisplayed(doc)) return;
    event.preventDefault();
    closeSheet(true);
  }

  function link(event: MouseEvent) {
    const anchor = (event.target as Element | null)?.closest?.("a[href]");
    if (!anchor || (event.button !== 0 && event.button !== 1)) return;
    if (linkTimer !== undefined) win.clearTimeout(linkTimer);
    linkTimer = win.setTimeout(() => {
      linkTimer = undefined;
      if (!event.defaultPrevented) closeSheet(false);
    }, 0);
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
    doc.addEventListener("keydown", captureDialogEscape, { ...options, capture: true });
    doc.addEventListener("keydown", escape, options);
    header.addEventListener("click", link, options);
    header.addEventListener("auxclick", link, options);
    focusFirst(header);
  }

  function restoreAnchoring() {
    if (anchorFrame !== undefined) win.cancelAnimationFrame(anchorFrame);
    anchorFrame = undefined;
    if (originalBottom) {
      root.style.setProperty("bottom", originalBottom.value, originalBottom.priority);
      originalBottom = undefined;
    }
    if (!originalAnchor) return;
    if (originalAnchor.value) root.style.setProperty("overflow-anchor", originalAnchor.value, originalAnchor.priority);
    else root.style.removeProperty("overflow-anchor");
    originalAnchor = undefined;
  }

  function suppressAnchoring() {
    if (getComputedStyle(root).position === "static") {
      originalBottom ??= {
        value: root.style.getPropertyValue("bottom"),
        priority: root.style.getPropertyPriority("bottom"),
      };
      const bottom = root.style.bottom === "0px" ? originalBottom.value : "0px";
      root.style.setProperty("bottom", bottom, originalBottom.priority);
    }
    if (win.CSS?.supports("overflow-anchor", "none")) {
      // Keep anchoring off while the iframe viewport and bar resize together.
      originalAnchor ??= {
        value: root.style.getPropertyValue("overflow-anchor"),
        priority: root.style.getPropertyPriority("overflow-anchor"),
      };
      root.style.setProperty("overflow-anchor", "none", "important");
    }
    if (!originalBottom && !originalAnchor) return;
    if (anchorFrame !== undefined) win.cancelAnimationFrame(anchorFrame);
    anchorFrame = win.requestAnimationFrame(() => {
      anchorFrame = win.requestAnimationFrame(restoreAnchoring);
    });
  }

  function changeView(next: HostView, late: boolean) {
    const wasHosted = hosted;
    hosted = Boolean(bridge && (typeof bridge.answered === "function"
      ? bridge.answered() : hosted || next === "collapsed"));
    if (next === view && hosted === wasHosted) return;
    const active = doc.activeElement;
    const wasInHeader = header.contains(active);
    if (next === "pending" && wasInHeader && active instanceof HTMLElement) pendingFocus = active;
    const restoreFocus = next === "full" && active === doc.body ? pendingFocus : undefined;
    if (next !== "pending") pendingFocus = undefined;
    const wasOnButton = active === button;
    const wasInSheet = open && wasInHeader;
    const height = view === "full" && next === "collapsed" && late
      ? header.getBoundingClientRect().height
      : 0;

    if (next !== view) {
      suppressAnchoring();
      if (open) stopSheet();
      view = next;
    }
    render();
    if (height && win.scrollY > 0) {
      win.scrollTo({ top: Math.max(0, win.scrollY - height), behavior: "instant" });
    }
    if (restoreFocus && header.contains(restoreFocus) && visible(restoreFocus)) {
      restoreFocus.focus({ preventScroll: true });
    } else if (view === "full" && (wasOnButton || wasInHeader)) {
      if (wasInSheet || !active || !visible(active)) focusFirst(header);
    } else if (view !== "full" && !open && wasInHeader) {
      if (button) button.focus({ preventScroll: true });
      else focusBody(doc);
    }
  }

  function onResize() { measure(); }
  function release() {
    try { unsubscribe?.(); } catch { /* A shared bridge may have failed during setup. */ }
    try { bridge?.release(); } catch { /* Keep the header usable. */ }
    unsubscribe = undefined;
    bridge = undefined;
  }

  function tryClaim() {
    if (mode !== "auto" || bridge) return;
    try {
      const candidate = hostBridge(win);
      if (!candidate.claim()) {
        unsubscribe ??= candidate.subscribe(tryClaim);
        return;
      }
      bridge = candidate;
      unsubscribe?.();
      unsubscribe = candidate.subscribe(changeView);
      changeView(candidate.view(), false);
    } catch {
      release();
    }
  }

  return {
    update(nextMode: HostMode, suppliedContent: boolean) {
      const contentChanged = suppliedContent !== hasContent;
      hasContent = suppliedContent;
      if (nextMode !== mode) {
        mode = nextMode;
        release();
      }
      tryClaim();
      if (!bridge) changeView("full", false);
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
        win.addEventListener("resize", onResize);
        attributes?.observe(header, { attributes: true, attributeFilter: ["class", "id", "lang"] });
        for (let ancestor = header.parentElement; ancestor; ancestor = ancestor.parentElement) {
          attributes?.observe(ancestor, { attributes: true, attributeFilter: ["lang"] });
        }
        measure();
      }
    },
    destroy() {
      release();
      stopSheet();
      restoreAnchoring();
      if (outsideTimer !== undefined) win.clearTimeout(outsideTimer);
      resize?.disconnect();
      attributes?.disconnect();
      win.removeEventListener("resize", onResize);
      button?.remove();
      button = undefined;
      header.removeAttribute("data-st-header-view");
      header.classList.remove("st-header--hosted");
      if (addedInert) header.removeAttribute("inert");
      if (header.id === generatedId) header.removeAttribute("id");
      measure(header);
    },
  };
}
