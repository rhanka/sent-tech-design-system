import type { Finding } from "./types.js";
import { getNodePath } from "./rules/utils.js";

/** The zones of `docs/principles/header-bar.md`, in their only order. */
export const HEADER_BAR_ZONES = ["brand", "navigation", "services", "safety", "colorMode", "language", "identity"] as const;
export type HeaderBarZone = (typeof HEADER_BAR_ZONES)[number];

/** What a site declares for one state and one language: accessible names, written by hand. */
export interface HeaderBarExpectation {
  brand: string;
  navigation?: string[];
  services?: string[];
  /** @deprecated Only for callers explicitly checking a legacy bar. */
  safety?: string;
  colorMode?: string;
  /** Name of the review action inside identity. */
  stop?: string;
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
  /** A part whose content is closed to this check: frame, custom element without an open shadow root. */
  unread: boolean;
  /** Hidden from assistive technology, still seen by the eye. */
  silent: boolean;
  name: string;
  /** Visible text, without icons, tooltips and aria-hidden parts. */
  text: string;
  /** The same with the aria-hidden parts, which the eye still reads. */
  drawn: string;
  /** Zone given by the design-system classes; a control without one counts as a service. */
  zone: HeaderBarZone;
  /** Panel that holds this item, open or closed, anywhere in the page; undefined in the bar itself. */
  panel?: Element;
  /** Zone around the panel. */
  panelZone?: HeaderBarZone;
  /** Buttons of the bar whose `aria-controls` leads to the panel. Never guessed from the position. */
  owners: Element[];
  /** False when `aria-controls` leads to nothing. */
  leads: boolean;
}

/**
 * Reads the bar in document order, then the panels it controls elsewhere in the
 * page. It uses nothing outside its own body, so that the browser check can run
 * its source in the page.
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
    ["colorMode", ".st-appChrome__colorMode"],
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
  const path = (node: Node) => {
    const all = chain(node);
    const end = all.findIndex((element) => roots.includes(element));
    return all.slice(0, all[end] === bar ? end : end + 1);
  };
  const panelsOf = (node: Node) =>
    path(node).filter(
      (element) =>
        controlled.has(element) ||
        element.matches(PANEL) ||
        (element.parentElement?.matches("details") && !element.matches("summary"))
    );

  // A closed panel is read like an open one; anything else that is hidden is absent.
  const drawn = (node: Node) =>
    panelsOf(node).length > 0 ||
    !chain(node).some((element) => {
      const style = (element as HTMLElement).style as CSSStyleDeclaration | undefined;
      return element.matches("[hidden]") || style?.display === "none" || /hidden|collapse/.test(style?.visibility ?? "");
    });
  const read = (element: Element, mode: "name" | "text" | "drawn"): string => {
    if (mode !== "drawn" && near(element, MUTE)) return "";
    if (element.matches("select")) return clean((element as HTMLSelectElement).selectedOptions[0]?.textContent);
    if (element.matches("input:not([type=checkbox]):not([type=radio]):not([type=password]), textarea")) {
      return clean((element as HTMLInputElement).value);
    }
    const words = flat(element).map((node) => {
      if (!drawn(node) || (mode !== "drawn" && near(node, MUTE))) return "";
      if (node.nodeType === 3) return near(node, NOT_TEXT) ? "" : (node as Text).data;
      return mode === "name" && isElement(node) && node.matches("img") ? node.getAttribute("alt") : "";
    });
    return clean(words.join(" "));
  };
  const nameOf = (element: Element) =>
    clean(byIds(element, "aria-labelledby").map((label) => label.textContent).join(" ")) ||
    clean(element.getAttribute("aria-label")) ||
    clean((element as HTMLInputElement).labels?.[0]?.textContent) ||
    read(element, "name") ||
    clean(element.getAttribute("title"));

  const nodes = [...new Set(roots.flatMap((part) => flat(part)))].filter((node) => node !== bar && drawn(node));
  const isControl = (element: Element) =>
    element.matches(CONTROL) && (element.matches(NATIVE) || panelsOf(element)[0] !== element);
  const isUnread = (element: Element) =>
    element.matches("iframe, object, embed") ||
    (element.localName.includes("-") && Boolean(element.namespaceURI?.endsWith("xhtml")) && !element.shadowRoot && !element.matches(CONTROL));
  const triggers = nodes.filter(isElement).filter((element) => isControl(element) && !panelsOf(element).length);
  const zoneOf = (around: Element[]) => ZONES.find(([, selector]) => around.some((element) => element.matches(selector)))?.[0];

  const items = nodes.flatMap((node): HeaderBarItem[] => {
    const control = isElement(node) && isControl(node);
    const unread = isElement(node) && !control && isUnread(node);
    const loose = node.nodeType === 3 && clean((node as Text).data) !== "" && !near(node, NOT_TEXT) && !path(node).some(isControl);
    if (!control && !unread && !loose) return [];
    const element = isElement(node) ? node : (up(node) ?? bar);
    const silent = near(node, MUTE);
    const data = loose ? clean((node as Text).data) : "";
    const panels = panelsOf(node);
    const panel = panels.at(-1);
    const around = chain(node);
    return [{
      element,
      control,
      unread,
      silent,
      name: control ? nameOf(element) : "",
      text: control ? read(element, "text") : data,
      drawn: control ? read(element, "drawn") : data,
      zone: zoneOf(panel ? around.slice(0, around.indexOf(panel)) : around) ?? "services",
      panel,
      panelZone: panel && zoneOf(chain(panel)),
      owners: triggers.filter((trigger) => byIds(trigger, "aria-controls").some((target) => panels.includes(target))),
      leads: byIds(element, "aria-controls").length > 0
    }];
  });
  return { bars, items };
}

/** True when `value` holds `part` between word boundaries: « Example » is not in « Examples ». */
function holds(value: string, part: string): boolean {
  const escaped = part.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return part !== "" && new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu").test(value);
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
  const signOut = expectation?.signOut ?? "";
  const account = expectation?.account ?? [];
  const inZone = (item: HeaderBarItem, zone: HeaderBarZone) =>
    expectation ? slots.some((slot) => slot.zone === zone && slot.name === item.name) : item.zone === zone;
  const seen = new Set<number>();
  let signOuts = 0;
  let stops = 0;
  let last: { rank: number; zone: string; name: string } | undefined;

  for (const { element, control, unread, silent, name, text, drawn, zone: marked, panel, panelZone, owners, leads } of items) {
    // The identity panel: opened by the identity button and by no other, or drawn inside its zone.
    // It may hold account data and one sign-out; copies, unread parts and dead controls are still found.
    const owning = items.filter((item) => owners.includes(item.element));
    const own = panel && (owning.length ? owning.every((item) => inZone(item, "identity")) : panelZone === "identity");
    if (unread) {
      add(9, `Element "${element.localName}" cannot be read.`, element);
      continue;
    }
    // Brand words may stand beside the brand link.
    if (expectation && !control && !panel && (!last || last.zone === "brand") && holds(expectation.brand, drawn)) continue;

    // Account data and sign-out live in the identity panel only. A declared name is not account data.
    const known = control ? slots.find((slot) => slot.name === name) : undefined;
    const all = `${name} ${drawn} ${element.getAttribute("title") ?? ""}`;
    const leak = holds(all, signOut)
      ? signOut
      : account.find((part) => holds(all, part) && !(known && holds(name, part)));
    if (leak && !own) {
      add(5, `${leak === signOut ? "Sign-out" : "Account data"} "${leak}" is outside the identity panel.`, element);
      if (!known) continue;
    }
    if (!control) {
      if (expectation && !panel && text) add(2, `Text "${text}" is not allowed in the bar.`, element);
      continue;
    }
    // A control that waits may be disabled. A link without an address is a placeholder.
    const disabled = element.matches(":disabled, [aria-disabled=true]");
    const dead = (disabled && !element.matches("[aria-busy=true]")) || element.matches("a:not([href])");
    if ((marked === "safety" && !expectation?.safety) || name === expectation?.stop) {
      if (!own || dead || ++stops > 1) add(3, `Stop "${name}" must be usable once inside identity.`, element);
      continue;
    }
    if (panel) {
      // The review of the safety button may repeat its name; the navigation drawer repeats the bar, safety excepted.
      const redrawn = owning.some((item) => inZone(item, "safety") || (inZone(item, "navigation") && known?.zone !== "safety"));
      const repeated = known ? known.zone !== "navigation" && !redrawn : own && leak === signOut && ++signOuts > 1;
      if (repeated) add(1, `Control "${name}" is repeated in a menu.`, element);
      if (expectation && (own || known) && dead) add(1, `Control "${name}" (${known?.zone ?? "identity"}) cannot be used.`, element);
      continue;
    }

    // Hidden from assistive technology: a declared control is absent, any other is still seen.
    if (silent && (known || !expectation)) continue;
    const zone = expectation ? known?.zone : marked;
    if (!zone) {
      add(9, `Control "${name || drawn}" is not declared for this site.`, element);
      continue;
    }
    const rank = expectation
      ? slots.findIndex((slot, index) => slot.name === name && !seen.has(index))
      : HEADER_BAR_ZONES.indexOf(zone);
    const single = zone !== "navigation" && zone !== "services";
    if (rank < 0 || (!expectation && single && seen.has(rank))) {
      add(1, `Control "${name}" (${zone}) is repeated.`, element);
      continue;
    }
    seen.add(rank);
    if (last && rank < last.rank) add(1, `"${name}" (${zone}) stands after "${last.name}" (${last.zone}).`, element);
    else last = { rank, zone, name };
    if (!expectation) continue;

    if (zone === "safety" && disabled) add(3, `Safety "${name}" is disabled.`, element);
    else if (dead || Number(element.getAttribute("tabindex")) < 0) add(1, `Control "${name}" (${zone}) cannot be used.`, element);
    const open = zone !== "safety" && element.matches("[aria-expanded=true]");
    if (open && !leads && !items.some((item) => item.panel && !item.owners.length)) {
      add(8, `The open menu of "${name}" cannot be read.`, element);
    }
    if (zone === "services" && !/^\d*\+?$/.test(text)) add(2, `Service "${name}" shows the text "${text}".`, element);
    if (zone === "language" && !/^[a-z]{2}$/i.test(text)) add(2, `Language shows "${text}" and not its code.`, element);
    if (zone === "identity" && drawn.length > 3) add(5, `Identity shows "${drawn}" and not initials.`, element);
    if (zone === "safety" && (!text || text.split(" ").length > 3 || !name.startsWith(text))) {
      add(3, `Safety label "${text}" is not 1 to 3 words that start its name.`, element);
    }
  }
  slots.forEach(({ zone, name }, index) => {
    if (!seen.has(index)) add(1, `Control "${name}" (${zone}) is missing.`, bars[0]);
  });
  return findings;
}
