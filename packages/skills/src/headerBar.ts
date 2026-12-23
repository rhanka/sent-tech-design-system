import type { Finding } from "./types.js";
import { getNodePath } from "./rules/utils.js";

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
  const NATIVE = "a, button, input:not([type=hidden]), select, textarea, summary";
  const ROLES =
    "button link menuitem menuitemcheckbox menuitemradio option treeitem checkbox switch radio tab combobox textbox searchbox slider spinbutton";
  const CONTROL = `${NATIVE}, [tabindex], [contenteditable]:not([contenteditable=false]), [role=${ROLES.split(" ").join("], [role=")}]`;
  const PANEL = "[role=menu], [role=dialog], [role=listbox], dialog, [popover]";
  const MUTE = "[aria-hidden=true], [inert]";
  const NOT_TEXT = "style, script, option, title, desc, [role=tooltip]";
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
  const isElement = (node: Node): node is Element => node.nodeType === 1;

  // The page as it is drawn: an open shadow root and its slots replace the children of the host.
  const up = (node: Node): Element | null =>
    (node as Element).assignedSlot ?? node.parentElement ?? (node.parentNode as ShadowRoot | null)?.host ?? null;
  const chain = (node: Node | null): Element[] =>
    node ? [...(isElement(node) ? [node] : []), ...chain(up(node))] : [];
  const flat = (node: Node): Node[] => {
    const slotted = (node as HTMLSlotElement).assignedNodes?.() ?? [];
    const children: Node[] = slotted.length ? slotted : Array.from(((node as Element).shadowRoot ?? node).childNodes);
    return [node, ...children.flatMap((child) => flat(child))];
  };
  const near = (node: Node, selector: string) => chain(node).some((element) => element.matches(selector));
  const byIds = (element: Element, attribute: string): Element[] =>
    (element.getAttribute(attribute) ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((id) => (element.getRootNode() as Document).getElementById?.(id) ?? doc.getElementById(id) ?? []);

  // Panels: the bar first, then every element that its controls name in `aria-controls`.
  const roots: Element[] = [bar];
  const controlled = new Set<Element>();
  for (const part of roots) {
    for (const node of flat(part).filter(isElement).filter((element) => element.matches(CONTROL))) {
      for (const target of byIds(node, "aria-controls")) {
        if (target.matches(NATIVE) || chain(node).includes(target) || chain(bar).includes(target)) continue;
        controlled.add(target);
        if (!chain(target).some((element) => roots.includes(element))) roots.push(target);
      }
    }
  }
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

/**
 * Structural check of the header bar, without a browser. With an expectation,
 * every control and every text is compared with it. Without one, only the order
 * of the zones is checked, from the design-system classes.
 */
export function checkHeaderBar(root: Document | Element, expectation?: HeaderBarExpectation): Finding[] {
  const { bars, items } = readHeaderBar(root);
  const findings: Finding[] = [];
  const add = (rule: number, message: string, element?: Element) => {
    findings.push({
      ruleId: `header-bar/HB-${rule}`,
      severity: "high",
      message,
      location: getNodePath(element ?? null),
      suggestion: `See HB-${rule} in docs/principles/header-bar.md.`
    });
  };
  if (bars.length !== 1) {
    add(1, bars.length === 0 ? "No header bar found." : `${bars.length} header bars found, one is allowed.`, bars[1]);
    return findings;
  }

  const slots = HEADER_BAR_ZONES.flatMap((zone) => [expectation?.[zone] ?? []].flat().map((name) => ({ zone, name })));
  const contains = (value: string, part: string) => value.toLowerCase().includes(part.toLowerCase());
  const privates = [...(expectation?.account ?? []), ...(expectation?.signOut ? [expectation.signOut] : [])];
  const seen = new Set<number>();
  let last: { rank: number; zone: string; name: string } | undefined;

  for (const { element, control, name, text, zone: marked, panel } of items) {
    const owner = panel && items.find((item) => item.element === panel);
    if (owner && (expectation ? owner.name === expectation.identity : owner.zone === "identity")) continue;

    // Account data and sign-out live in the identity panel only.
    const read = name === expectation?.identity ? text : `${name} ${text}`;
    const leak = name === expectation?.brand ? undefined : privates.find((part) => contains(read, part));
    if (leak) {
      const what = leak === expectation?.signOut ? "Sign-out" : "Account data";
      add(5, `${what} "${leak}" is outside the identity panel.`, element);
      continue;
    }
    if (!control) {
      if (expectation && !panel) add(2, `Text "${text}" is not allowed in the bar.`, element);
      continue;
    }

    const named = slots.findIndex((slot, index) => slot.name === name && !seen.has(index));
    const known = slots.find((slot) => slot.name === name);
    if (panel) {
      if (known && known.zone !== "navigation") add(1, `Control "${name}" is repeated in a menu.`, element);
      continue;
    }
    const zone = expectation ? known?.zone : marked;
    if (!zone) {
      add(9, `Control "${name}" is not declared for this site.`, element);
      continue;
    }
    const rank = expectation ? named : HEADER_BAR_ZONES.indexOf(zone);
    const single = zone === "language" || zone === "identity";
    if (rank < 0 || (!expectation && single && seen.has(rank))) {
      add(1, `Control "${name}" (${zone}) is repeated.`, element);
      continue;
    }
    seen.add(rank);
    if (last && rank < last.rank) add(1, `"${name}" (${zone}) stands after "${last.name}" (${last.zone}).`, element);
    else last = { rank, zone, name };
    if (!expectation) continue;

    if (zone === "services" && !/^\d*\+?$/.test(text)) add(2, `Service "${name}" shows the text "${text}".`, element);
    if (zone === "language" && !/^[a-z]{2}$/i.test(text)) add(2, `Language shows "${text}" and not its code.`, element);
    if (zone === "identity" && text.length > 3) add(5, `Identity shows "${text}" and not initials.`, element);
    if (zone === "safety") {
      if (!text || text.split(" ").length > 3 || !name.startsWith(text)) add(3, `Safety label "${text}" is not 1 to 3 words that start its name.`, element);
      if (element.matches(":disabled, [aria-disabled=true]")) add(3, `Safety "${name}" is disabled.`, element);
    }
  }
  slots.forEach(({ zone, name }, index) => {
    if (!seen.has(index)) add(1, `Control "${name}" (${zone}) is missing.`, bars[0]);
  });
  return findings;
}
