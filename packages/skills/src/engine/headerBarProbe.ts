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
  const clips = (element: Element) => {
    const { overflowX, overflowY } = getComputedStyle(element);
    return overflowX !== "visible" || overflowY !== "visible";
  };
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
    const hit = (px: number, py: number) => {
      let found = document.elementFromPoint(px, py);
      while (found?.shadowRoot && !element.contains(found)) {
        const inner: Element | null = found.shadowRoot.elementFromPoint(px, py);
        if (!inner || inner === found) break;
        found = inner;
      }
      return found;
    };
    // At a rounded corner, what is behind the control shows: an ancestor is not a cover there.
    return (
      [[x, y], [left + 3, y], [right - 3, y], [x, top + 3], [x, bottom - 3]].some(([px, py]) => !element.contains(hit(px!, py!))) ||
      [[left + 3, top + 3], [right - 3, top + 3], [left + 3, bottom - 3], [right - 3, bottom - 3]].some(([px, py]) => {
        const found = hit(px!, py!);
        return found && !element.contains(found) && !found.contains(element);
      })
    );
  };
  const own = items.filter((item) => item.control && !item.panel && !item.silent);
  const corners: Array<[number, number]> = [[5, innerHeight - 5], [innerWidth / 2, innerHeight - 5], [innerWidth - 5, innerHeight - 5]];
  return {
    bars: bars.length,
    controls: own.map(({ element, name }) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      const visible = seen(element);
      return {
        name, left, right, top, bottom, visible,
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

/**
 * Browser check of the header bar in the current width, language and state.
 * Opens and closes its menus, then taps the safety button: the review stays open.
 */
export async function probeHeaderBar(
  page: HeaderBarPage,
  expectation: HeaderBarExpectation,
  options: HeaderBarProbeOptions = {}
): Promise<Finding[]> {
  const rules = new Set(options.rules ?? ["HB-1", "HB-2", "HB-3", "HB-7", "HB-8"]);
  const findings: Finding[] = [];
  const add = (rule: string, message: string) => {
    if (rules.has(rule)) findings.push({ ruleId: `header-bar/${rule}`, severity: "high", message, location: "header bar" });
  };
  const read = `(${readHeaderBar.toString()})(document)`;
  // The next frame shows the effect of a tap; a Tab key needs no wait.
  const look = async (wait = "requestAnimationFrame(done)") =>
    (await page.evaluate(
      `new Promise((done) => ${wait})` +
        `.then(() => (${measure.toString()})(${read}, ${JSON.stringify(options.review ?? null)}))`
    )) as Snapshot;
  const focus = (index: number) => page.evaluate(`${read}.items.filter((i) => i.control && !i.panel && !i.silent)[${index}].element.focus()`);
  const tap = (control: Control) => page.mouse.click((control.left + control.right) / 2, (control.top + control.bottom) / 2);
  const { safety } = expectation;
  if (safety && rules.has("HB-3") && !(options.review && options.submissions)) {
    throw new Error("probeHeaderBar: a safety button needs the options review and submissions.");
  }

  const start = await look();
  if (start.bars !== 1) {
    add("HB-1", `${start.bars} header bars found, expected exactly one.`);
    return findings;
  }
  const { controls } = start;
  const visible = controls.filter((control) => control.visible);
  const shown = (name: string) => visible.some((control) => control.name === name);
  const navigation = expectation.navigation ?? [];
  const names = HEADER_BAR_ZONES.flatMap((zone) => [expectation[zone] ?? []].flat());

  // Navigation gives way to its button: one of its controls is enough.
  if (navigation.length && !navigation.some(shown)) add("HB-7", "No navigation control is visible.");
  for (const name of names) {
    if (!shown(name) && !navigation.includes(name)) add(name === safety ? "HB-3" : "HB-7", `"${name}" is not visible in the bar.`);
  }

  // Boxes: size, cut, covered, overlap, then the reading order row by row.
  visible.forEach((control, index) => {
    const { name, left, right, top, bottom } = control;
    if (right - left < 43.5 || bottom - top < 43.5) {
      add("HB-2", `"${name}" is ${Math.round(right - left)} × ${Math.round(bottom - top)} px, under 44 × 44.`);
    }
    if (control.cut) add(name === safety ? "HB-3" : "HB-7", `"${name}" is cut.`);
    if (control.covered) add(name === safety ? "HB-3" : "HB-7", `"${name}" is covered by another element.`);
    for (const other of visible.slice(index + 1)) {
      const meet = Math.min(right, other.right) - Math.max(left, other.left) > 1 && Math.min(bottom, other.bottom) - Math.max(top, other.top) > 1;
      if (meet) add("HB-7", `"${name}" and "${other.name}" overlap.`);
    }
  });
  const middle = (control: Control) => (control.top + control.bottom) / 2;
  const rows: Control[][] = [];
  for (const control of [...visible].sort((a, b) => middle(a) - middle(b))) {
    const row = rows.at(-1);
    if (row && middle(control) < row[0]!.bottom) row.push(control);
    else rows.push([control]);
  }
  const compare = (what: string, found: string[], expected: string[]) => {
    if (found.join("\n") !== expected.join("\n")) add("HB-1", `${what} is "${found.join('", "')}", expected "${expected.join('", "')}".`);
  };
  const seen = rows.flatMap((row) => row.sort((a, b) => a.left - b.left)).map((control) => control.name);
  compare("Visible order", seen, names.filter(shown));

  if (rules.has("HB-1")) {
    const stops = visible.filter((control) => !control.disabled).map((control) => control.name);
    const walk = async (from: number) => {
      await focus(from);
      const path = (await look()).active === from ? [controls[from]!.name] : [];
      for (let step = 0; step < controls.length + start.inPanels + 2; step += 1) {
        await page.keyboard.press("Tab");
        const { active, inside } = await look("done()");
        if (!inside || active === from) break;
        if (active >= 0) path.push(controls[active]!.name);
      }
      return path;
    };
    const expected = names.filter((name) => stops.includes(name));
    const at = (name: string | undefined) => controls.findIndex((control) => control.name === name && control.visible);
    if (expected.length) {
      compare("Tab order", await walk(at(expected[0])), expected);
      await page.keyboard.down("Shift");
      try {
        compare("Shift+Tab order", await walk(at(expected.at(-1))), [...expected].reverse());
      } finally {
        await page.keyboard.up("Shift");
      }
    }
  }

  if (rules.has("HB-8") && !visible.some((control) => control.expanded && control.name !== safety)) {
    for (const [index, control] of controls.entries()) {
      if (!control.visible || !control.menu || control.name === safety) continue;
      for (const way of ["Escape", "a tap outside"]) {
        await tap(control);
        const opened = await look();
        if (!opened.controls[index]?.expanded) add("HB-8", `"${control.name}" does not open its menu.`);
        if (opened.controls.some((other) => other.name === safety && other.covered)) add("HB-3", `The menu of "${control.name}" covers "${safety}".`);
        if (way === "Escape") await page.keyboard.press("Escape");
        else if (opened.outside) await page.mouse.click(...opened.outside);
        const closed = await look();
        if (closed.controls[index]?.expanded) add("HB-8", `${way} does not close the menu of "${control.name}".`);
        else if (closed.active !== index) add("HB-8", `${way} does not give the focus back to "${control.name}".`);
      }
    }
  }

  const button = controls.find((control) => control.name === safety && control.visible);
  if (button && rules.has("HB-3")) {
    const before = await options.submissions!();
    await tap(button);
    const after = await look();
    if (!after.review) add("HB-3", `The first tap on "${safety}" does not show the review.`);
    if (after.controls.some((control) => control.expanded && control.name !== safety)) add("HB-8", `A tap on "${safety}" leaves a menu open.`);
    if ((await options.submissions!()) !== before) add("HB-3", `The first tap on "${safety}" submits.`);
  }
  return findings;
}
