import type { Finding } from "../types.js";
import { HEADER_BAR_ZONES, readHeaderBar, type HeaderBarExpectation } from "../headerBar.js";

/** What Playwright and Puppeteer pages share. The caller sets the width, the language and the state. */
export interface HeaderBarPage {
  evaluate(expression: string): Promise<unknown>;
  keyboard: { press(key: string): Promise<void>; down(key: string): Promise<void>; up(key: string): Promise<void> };
  mouse: { click(x: number, y: number): Promise<void> };
}

export interface HeaderBarProbeOptions {
  /** Rules to check, such as `["HB-1", "HB-3"]`. Default: HB-1, HB-2, HB-3, HB-7 and HB-8. */
  rules?: string[];
  /** Selector of the review that the safety button opens. Required when a safety button is expected. */
  review?: string;
  /** Number of submissions sent so far. Required when a safety button is expected. */
  submissions?: () => number | Promise<number>;
}

interface Control {
  name: string;
  link: boolean;
  disabled: boolean;
  menu: boolean;
  expanded: boolean;
  visible: boolean;
  cut: boolean;
  covered: boolean;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Snapshot {
  bars: number;
  controls: Control[];
  /** Position of the focused control in `controls`, or -1. */
  active: number;
  inside: boolean;
  inPanels: number;
  review: boolean;
  outside?: [number, number];
}

/** Runs in the page: it uses nothing outside its own body. */
function measure({ bars, items }: ReturnType<typeof readHeaderBar>, review: string | null): Snapshot {
  const bar = bars[0];
  const seen = (element: Element | null) => {
    const box = element?.getBoundingClientRect();
    return Boolean(box?.width && box.height && element?.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  };
  const clips = (element: Element) => getComputedStyle(element).overflowX !== "visible";
  const cut = (element: Element) => {
    const box = element.getBoundingClientRect();
    const beyond = (limit: { left: number; right: number; top: number; bottom: number }) =>
      box.left < limit.left - 1 || box.right > limit.right + 1 || box.top < limit.top - 1 || box.bottom > limit.bottom + 1;
    if (beyond({ left: 0, right: innerWidth, top: 0, bottom: bar!.getBoundingClientRect().bottom })) return true;
    for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
      if (clips(node) && beyond(node.getBoundingClientRect())) return true;
    }
    return [element, ...element.querySelectorAll("*")].some(
      (node) => node.clientWidth > 1 && (node === element || clips(node)) && node.scrollWidth > node.clientWidth + 1
    );
  };
  const covered = (element: Element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const [x, y] = [(left + right) / 2, (top + bottom) / 2];
    return [[x, y], [left + 3, y], [right - 3, y], [x, top + 3], [x, bottom - 3]]
      .some(([px, py]) => !element.contains(document.elementFromPoint(px!, py!)));
  };
  const own = items.filter((item) => item.control && !item.panel);
  const corners: Array<[number, number]> = [[5, innerHeight - 5], [innerWidth / 2, innerHeight - 5], [innerWidth - 5, innerHeight - 5]];
  return {
    bars: bars.length,
    controls: own.map(({ element, name }) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      const visible = seen(element);
      return {
        name, left, right, top, bottom, visible,
        link: element.matches("a"),
        disabled: element.matches(":disabled, [aria-disabled=true]"),
        menu: element.hasAttribute("aria-expanded"),
        expanded: element.getAttribute("aria-expanded") === "true",
        cut: visible && cut(element),
        covered: visible && covered(element)
      };
    }),
    active: own.findIndex(({ element }) => element === document.activeElement),
    inside: Boolean(bar?.contains(document.activeElement)),
    inPanels: items.filter((item) => item.panel && seen(item.element)).length,
    review: Boolean(review && seen(document.querySelector(review))),
    outside: corners.find(([x, y]) => !bar?.contains(document.elementFromPoint(x, y)))
  };
}
