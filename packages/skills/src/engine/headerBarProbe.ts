import type { Finding } from "../types.js";
import { HEADER_BAR_ZONES, readHeaderBar, type HeaderBarExpectation } from "../headerBar.js";

/** What Playwright and Puppeteer pages share. The caller sets the width, the language and the state. */
export interface HeaderBarPage {
  evaluate(expression: string): Promise<unknown>;
  keyboard: { press(key: string): Promise<void>; down(key: string): Promise<void>; up(key: string): Promise<void> };
  mouse: { click(x: number, y: number): Promise<void> };
}

const RULES = ["HB-1", "HB-2", "HB-3", "HB-7", "HB-8"];

export interface HeaderBarProbeOptions {
  /** Rules to check, such as `["HB-1", "HB-3"]`. Default: HB-1, HB-2, HB-3, HB-7 and HB-8, the only ones it knows. */
  rules?: string[];
  /** Selector of the review that the safety button opens. Required when a stop action is expected. */
  review?: string;
  /** Number of submissions sent so far. Required when a stop action is expected. */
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
  smallTouchTarget: boolean;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Snapshot {
  bars: number;
  narrow: boolean;
  panelButtons: Array<{ name: string; x: number; y: number }>;
  controls: Control[];
  /** Position of the focused control in `controls`, or -1. */
  active: number;
  inside: boolean;
  /** Names of the visible controls that stand in a panel. */
  inPanels: string[];
  review: boolean;
  outside?: [number, number];
}

/** Runs in the page: waits for the fonts, for the end of the animations of the bar, then for two identical frames. */
async function settle(read: () => ReturnType<typeof readHeaderBar>): Promise<void> {
  await document.fonts.ready;
  let last = "";
  for (let frame = 0; frame < 180; frame += 1) {
    await new Promise((done) => requestAnimationFrame(done));
    const { items } = read();
    const moving = document.getAnimations().some((animation) => {
      const target = (animation.effect as KeyframeEffect | null)?.target;
      return (
        animation.playState === "running" &&
        Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)) &&
        items.some(({ element }) => target?.contains(element) || element.contains(target ?? null))
      );
    });
    const now = JSON.stringify(items.map(({ element }) => element.getBoundingClientRect()));
    if (!moving && now === last) return;
    last = now;
  }
  throw new Error("probeHeaderBar: the bar never stands still.");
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
  // A tap outside must not press anything of the page.
  const ACTS = "a, button, input, select, textarea, label, summary, iframe, [role=button], [role=link], [tabindex='0']";
  const outside = [5, innerWidth / 2, innerWidth - 5]
    .flatMap((x): Array<[number, number]> => [[x, innerHeight - 5], [x, innerHeight * 0.75], [x, innerHeight / 2]])
    .find(([x, y]) => {
      const found = document.elementFromPoint(x, y);
      return found && !bar?.contains(found) && !found.closest(ACTS) && !items.some(({ panel }) => panel?.contains(found));
    });
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return {
    bars: bars.length,
    narrow: innerWidth < 768,
    panelButtons: items.filter(item => item.control && item.panel && seen(item.element)).map(({ name, element }) => {
      const box = element.getBoundingClientRect();
      return { name, x: box.left + box.width / 2, y: box.top + box.height / 2 };
    }),
    controls: own.map(({ element, name }) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      const visible = seen(element);
      return {
        name, left, right, top, bottom, visible,
        disabled: element.matches(":disabled, [aria-disabled=true]"),
        menu: element.hasAttribute("aria-expanded"),
        expanded: element.getAttribute("aria-expanded") === "true",
        cut: visible && cut(element),
        covered: visible && covered(element),
        // Sample the first and last of 44 whole pixels. A pseudo-element can extend the frame.
        smallTouchTarget: visible && matchMedia("(any-pointer: coarse)").matches &&
          [[-22, 0], [21, 0], [0, -22], [0, 21]].some(([dx, dy]) =>
            !element.contains(document.elementFromPoint(Math.floor((left + right) / 2) + dx!, Math.floor((top + bottom) / 2) + dy!)))
      };
    }),
    active: own.findIndex(({ element }) => element === active),
    inside: Boolean(bar?.contains(document.activeElement)),
    inPanels: items.filter((item) => item.control && item.panel && seen(item.element)).map((item) => item.name),
    review: Boolean(review && seen(document.querySelector(review))),
    outside
  };
}

/**
 * Browser check of the header bar in the current width, language and state.
 * Opens and closes its menus, then opens the stop review and leaves it open.
 * Throws when it cannot check: unknown rule, no single bar, a bar that never stands still.
 */
export async function probeHeaderBar(
  page: HeaderBarPage,
  expectation: HeaderBarExpectation,
  options: HeaderBarProbeOptions = {}
): Promise<Finding[]> {
  const rules = new Set(options.rules ?? RULES);
  if (!rules.size || [...rules].some((rule) => !RULES.includes(rule))) {
    throw new Error(`probeHeaderBar: rules must be some of ${RULES.join(", ")}.`);
  }
  const findings: Finding[] = [];
  const add = (rule: string, message: string) => {
    if (rules.has(rule)) findings.push({ ruleId: `header-bar/${rule}`, severity: "high", message, location: "header bar" });
  };
  const read = `(${readHeaderBar.toString()})(document)`;
  // The effect of a tap is read once the bar stands still. A Tab step, or a position read just before a tap, needs no wait.
  const look = async (still = true) =>
    (await page.evaluate(
      `(async () => {
        const read = () => ${read};
        ${still ? `await (${settle.toString()})(read);` : ""}
        return (${measure.toString()})(read(), ${JSON.stringify(options.review ?? null)});
      })()`
    )) as Snapshot;
  const find = ({ controls }: Snapshot, name: string | undefined) => controls.find((control) => control.name === name && control.visible);
  const focus = (index: number) => page.evaluate(`${read}.items.filter((i) => i.control && !i.panel && !i.silent)[${index}].element.focus()`);
  const tap = (control: Control) => page.mouse.click((control.left + control.right) / 2, (control.top + control.bottom) / 2);
  const { safety, stop, identity, colorMode, language } = expectation;
  if ((safety || stop) && rules.has("HB-3") && !(options.review && options.submissions)) {
    throw new Error("probeHeaderBar: a safety button needs the options review and submissions.");
  }

  const start = await look();
  if (start.bars !== 1) throw new Error(`probeHeaderBar: ${start.bars} header bars found, expected exactly one.`);
  const { controls } = start;
  const visible = controls.filter((control) => control.visible);
  const shown = (name: string) => visible.some((control) => control.name === name);
  const navigation = expectation.navigation ?? [];
  // A service may stand in a menu of the services or of the navigation: it is looked for there.
  const folded = new Set(expectation.services?.filter((name) => !shown(name)));
  if (start.narrow) {
    for (const name of [identity, language, colorMode]) if (name && !shown(name)) folded.add(name);
  }
  const names = HEADER_BAR_ZONES.flatMap((zone) => [expectation[zone] ?? []].flat());

  // Navigation gives way to its button: one of its controls is enough.
  if (navigation.length && !navigation.some(shown)) add("HB-7", "No navigation control is visible.");
  for (const name of names) {
    if (!shown(name) && !navigation.includes(name) && !folded.has(name)) add(name === safety ? "HB-3" : "HB-7", `"${name}" is not visible in the bar.`);
  }

  // Boxes: size, cut, covered, overlap, then the reading order row by row.
  visible.forEach((control, index) => {
    const { name, left, right, top, bottom } = control;
    if (right - left < 35.5 || bottom - top < 35.5) {
      add("HB-2", `"${name}" is ${Math.round(right - left)} × ${Math.round(bottom - top)} px, under 36 × 36.`);
    } else if (control.smallTouchTarget) {
      add("HB-2", `"${name}" does not have a 44 × 44 px touch area.`);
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
      for (let step = 0; step < controls.length + start.inPanels.length + 2; step += 1) {
        await page.keyboard.press("Tab");
        const { active, inside } = await look(false);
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

  // A menu that is open at the start is closed first, then opened again like the others.
  const menus = visible
    .filter((control) => control.menu && !control.disabled && control.name !== safety)
    .sort((a, b) => Number(b.expanded) - Number(a.expanded));
  for (const { name } of rules.has("HB-8") || (rules.has("HB-7") && folded.size) ? menus : []) {
    for (const way of ["Escape", "A tap outside"]) {
      let opened = await look(false);
      const closed = find(opened, name);
      if (closed && !closed.expanded) {
        await tap(closed);
        opened = await look();
      }
      if (!find(opened, name)?.expanded) {
        add("HB-8", `"${name}" does not open its menu.`);
        break;
      }
      if (find(opened, safety)?.covered) add("HB-3", `The menu of "${name}" covers "${safety}".`);
      if ([...navigation, ...(expectation.services ?? [])].includes(name)) opened.inPanels.forEach((inside) => folded.delete(inside));
      if (way === "Escape") await page.keyboard.press("Escape");
      else if (opened.outside) await page.mouse.click(...opened.outside);
      else continue;
      const after = await look();
      if (find(after, name)?.expanded) add("HB-8", `${way} does not close the menu of "${name}".`);
      else if (after.controls[after.active]?.name !== name) add("HB-8", `${way} does not give the focus back to "${name}".`);
    }
  }
  for (const name of folded) add("HB-7", `"${name}" is not visible in the bar, nor in a menu of its services or navigation.`);

  if (stop && rules.has("HB-3")) {
    const current = await look(false);
    const trigger = find(current, identity) ?? (start.narrow
      ? current.controls.find(item => item.visible && item.menu && navigation.includes(item.name))
      : undefined);
    if (trigger && !trigger.expanded) await tap(trigger);
    let panel = await look();
    const inside = panel.panelButtons.find(button => button.name === identity);
    if (inside && !panel.panelButtons.some(button => button.name === stop)) {
      await page.mouse.click(inside.x, inside.y);
      panel = await look();
    }
    const action = panel.panelButtons.find(button => button.name === stop);
    if (shown(stop) || !trigger || !action) {
      add("HB-3", `"${stop}" must be inside identity.`);
    } else {
      const before = await options.submissions!();
      await page.mouse.click(action.x, action.y);
      if (!(await look()).review) add("HB-3", `"${stop}" does not open the review.`);
      if (await options.submissions!() !== before) add("HB-3", `Opening "${stop}" submits.`);
    }
  }

  if (safety && shown(safety) && rules.has("HB-3")) {
    let now = await look(false);
    const menu = menus[0]?.expanded ? find(now, menus[0].name) : undefined;
    if (menu && !menu.expanded) {
      await tap(menu);
      now = await look();
    }
    const before = await options.submissions!();
    const button = find(now, safety);
    if (button) await tap(button);
    const after = await look();
    if (!after.review) add("HB-3", `The first tap on "${safety}" does not show the review.`);
    if (after.controls.some((control) => control.visible && control.expanded && control.name !== safety)) add("HB-8", `A tap on "${safety}" leaves a menu open.`);
    if ((await options.submissions!()) !== before) add("HB-3", `The first tap on "${safety}" submits.`);
  }
  return findings;
}
