
/** The zones of `docs/principles/header-bar.md`, in their only order. */
export const HEADER_BAR_ZONES = ["brand", "navigation", "services", "safety", "language", "identity"] as const;
export type HeaderBarZone = (typeof HEADER_BAR_ZONES)[number];

/** What a site declares for one state and one language: accessible names, written by hand. */
export interface HeaderBarExpectation {
  brand: string;
  navigation?: string[];
  services?: string[];
  safety?: string;
  language?: string;
  identity?: string;
  /** Strings that stay inside the identity panel: e-mail, organisation. */
  account?: string[];
  signOut?: string;
}

export interface HeaderBarItem {
  element: Element;
  /** False for a text that belongs to no control. */
  control: boolean;
  name: string;
  /** Text written in the element, without icons and tooltips. */
  text: string;
  /** Zone given by the design-system classes; a control without one counts as a service. */
  zone: HeaderBarZone;
  /** Button that owns the open panel holding this item; undefined in the bar itself. */
  panel?: Element;
}

/**
 * Reads the bar in document order. It uses nothing outside its own body, so
 * that the browser check can run its source in the page.
 */
export function readHeaderBar(root: Document | Element): { bars: Element[]; items: HeaderBarItem[] } {
  const BAR = ".st-appChrome, header, [role=banner]";
  const CONTROL =
    "a, button, input:not([type=hidden]), select, textarea, summary, [tabindex], [contenteditable=true], " +
    ["button", "link", "menuitem", "checkbox", "switch", "radio", "tab", "combobox", "textbox", "searchbox", "slider", "spinbutton"]
      .map((role) => `[role=${role}]`)
      .join(", ");
  const PANEL = "[role=menu], [role=dialog], [role=listbox], dialog, [popover]";
  const ZONES: Array<[HeaderBarZone, string]> = [
    ["brand", ".st-appHeader__logo, .st-appHeader__brand"],
    ["navigation", ".st-appHeader__nav, .st-appChrome__burgerTrigger, .st-appHeader__burger"],
    ["safety", ".st-appChrome__safety"],
    ["language", ".st-appChrome__localeWrap"],
    ["identity", ".st-appChrome__identity"]
  ];
  const isBar = (element: Element) =>
    !element.parentElement?.closest(BAR) &&
    (element.matches(".st-appChrome, [role=banner]") ||
      !element.closest("main, article, aside, section, nav, dialog"));
  const bars =
    "matches" in root && root.matches(BAR) ? [root] : Array.from(root.querySelectorAll(BAR)).filter(isBar);
  const bar = bars[0];
  if (bars.length !== 1 || !bar) return { bars, items: [] };

  const doc = bar.ownerDocument;
  const clean = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();
  const shown = (element: Element | null) => Boolean(element && !element.closest("[hidden], [inert]"));
  const textNodes = (element: Element) => {
    const nodes: Text[] = [];
    const walker = doc.createTreeWalker(element, 4);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const holder = node.parentElement;
      const silent = holder?.closest("style, script, option, title, desc, [role=tooltip]");
      if (clean(node.data) && shown(holder) && !silent) nodes.push(node);
    }
    return nodes;
  };
  const textOf = (element: Element) =>
    element.matches("select")
      ? clean((element as HTMLSelectElement).selectedOptions[0]?.textContent)
      : clean(textNodes(element).map((node) => node.data).join(" "));
  const nameOf = (element: Element) =>
    clean((element.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => doc.getElementById(id)?.textContent).join(" ")) ||
    clean(element.getAttribute("aria-label")) ||
    clean((element as HTMLInputElement).labels?.[0]?.textContent) ||
    textOf(element) ||
    clean(element.querySelector("img[alt]")?.getAttribute("alt")) ||
    clean(element.getAttribute("title"));

  const all = Array.from(bar.querySelectorAll(CONTROL)).filter(shown);
  const controlled = (element: Element) => (element.getAttribute("aria-controls") ?? "").split(/\s+/).filter(Boolean);
  const ids = new Set(all.flatMap(controlled));
  const panelOf = (element: Element) => {
    let panel: Element | undefined;
    for (let node: Element | null = element; node && node !== bar; node = node.parentElement) {
      const folded = node.parentElement?.matches("details") && !node.matches("summary");
      if (folded || node.matches(PANEL) || ids.has(node.id)) panel = node;
    }
    return panel;
  };
  const triggers = all.filter((element) => !panelOf(element));
  const ownerOf = (panel: Element) =>
    triggers.find((trigger) => controlled(trigger).includes(panel.id)) ??
    triggers.filter((trigger) => trigger.compareDocumentPosition(panel) & 4).pop() ??
    panel;
  const read = (element: Element, control: boolean, text: string): HeaderBarItem => {
    const panel = panelOf(element);
    return {
      element,
      control,
      name: control ? nameOf(element) : text,
      text,
      zone: ZONES.find(([, selector]) => element.closest(selector))?.[0] ?? "services",
      panel: panel && ownerOf(panel)
    };
  };
  const controls = all.filter((element) => panelOf(element) !== element);
  const loose = textNodes(bar).filter((node) => !controls.some((control) => control.contains(node)));
  return {
    bars,
    items: [
      ...controls.map((element) => read(element, true, textOf(element))),
      ...loose.map((node) => read(node.parentElement ?? bar, false, clean(node.data)))
    ]
  };
}
