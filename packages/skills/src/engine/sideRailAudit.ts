import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";
import type { Browser, Frame, Page } from "playwright-core";
import type { Finding } from "../types.js";
import { launchAuditBrowser, startStaticServer } from "./visualAudit.js";

const widths = [390, 1440] as const;
const themes = ["light", "dark"] as const;
type Theme = (typeof themes)[number];
const timeout = 30_000;
const loadTimeout = 2_000;
const settleTimeout = 1_000;
const observationTime = 1_500;
const quietTime = 50;
const htmlFile = /\.html?$/i;

interface Mark {
  selector: string;
  reason: string;
}

interface CheckedView {
  file: string;
  width: number;
  theme: Theme;
  elements: number;
  hiddenElements: number;
  states: string[];
  warnings: string[];
  notChecked: string[];
}

interface UncheckedInput {
  file: string;
  width?: number;
  theme?: Theme;
  reason: string;
}

// Serialized by Playwright. All values used here are browser-side.
function inspectSideRails({ theme, hiddenFrame }: { theme: Theme; hiddenFrame: boolean }) {
  const findings: Mark[] = [];
  const notChecked: string[] = [];
  const sides = ["left", "right"] as const;
  const visible = (el: Element) =>
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const color = (value: string) => {
    if (!value || value === "transparent") return false;
    const alpha = /\/\s*([\d.]+)%?\)$/.exec(value)
      ?? /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(value);
    return !alpha || Number(alpha[1]) > 0;
  };
  const pixels = (value: string) => value.endsWith("px") ? parseFloat(value) : NaN;
  const length = (value: string, axis: number): number => {
    if (value.endsWith("%")) return parseFloat(value) * axis / 100;
    if (value.startsWith("calc(")) {
      try {
        const terms = CSSNumericValue.parse(value).toSum("px", "percent").values;
        return Array.from(terms).reduce((sum, term) => {
          const unit = term as CSSUnitValue;
          return sum + unit.value * (unit.unit === "percent" ? axis / 100 : 1);
        }, 0);
      } catch {
        return NaN;
      }
    }
    return pixels(value) || 0;
  };
  const positiveRadius = (value: string, axis?: number) => {
    if (axis !== undefined) return length(value, axis) > 0;
    // A percentage has the same sign on every positive-sized box. Mixed
    // pixel/percentage calculations may depend on the actual dimensions.
    return !(value.startsWith("calc(") && value.includes("%")) && length(value, 100) > 0;
  };
  const rounded = (s: CSSStyleDeclaration, side: string, rect?: DOMRect) =>
    ["top", "bottom"].some((edge) => {
      const parts = s.getPropertyValue(`border-${edge}-${side}-radius`).match(/(?:calc\([^)]*\)|[^\s])+/g) ?? [];
      const [x = "0px", y = x] = parts;
      return positiveRadius(x, rect?.width) && positiveRadius(y, rect?.height);
    });
  const split = (value: string) => value.split(/,(?![^()]*\))/).map((part) => part.trim());
  const narrow = (width: number, parentWidth: number) =>
    width >= 2 && width <= Math.min(16, parentWidth * 0.2);

  // Chromium serializes computed colors and offsets in a stable order for shadows.
  function shadows(s: CSSStyleDeclaration) {
    const widths = [0, 0];
    for (const shadow of split(s.boxShadow)) {
      if (!/\binset\b/.test(shadow)) continue;
      const values = shadow.match(/-?[\d.]+px/g)?.map(parseFloat) ?? [];
      const [x, y, , spread = 0] = values;
      const paint = shadow.match(/[\w-]+\([^)]*\)/)?.[0] ?? "";
      if (!x || y !== 0 || !color(paint)) continue;
      const side = x > 0 ? 0 : 1;
      widths[side] = Math.max(widths[side], Math.max(0, Math.abs(x) + spread));
      widths[1 - side] = Math.max(widths[1 - side], Math.max(0, spread - Math.abs(x)));
    }
    return widths;
  }

  // Single horizontal gradient, with an edge color and a hard stop.
  function gradient(s: CSSStyleDeclaration, width: number) {
    const stripe = [0, 0];
    if (s.backgroundSize !== "auto") return stripe;
    const image = s.backgroundImage.match(/^linear-gradient\((to (?:right|left)|(?:90|270|-90)deg), (.*)\)$/);
    if (!image) return stripe;
    const stops: Array<{ paint: string; position?: number }> = [];
    let previous = 0;
    const addStop = (paint: string, position?: string) => {
      if (position) previous = Math.max(previous, length(position, width));
      stops.push({ paint, position: position ? previous : undefined });
    };
    for (const stop of split(image[2])) {
      const match = stop.match(/^([\w-]+\([^)]*\))(?: (-?[\d.]+(?:px|%)))?(?: (-?[\d.]+(?:px|%)))?$/);
      if (!match) return stripe;
      const [, paint, first, second] = match;
      addStop(paint, first);
      if (second) addStop(paint, second);
    }
    if (stops.length < 2) return stripe;
    const forward = /^(to right|90deg)$/.test(image[1]);
    for (const side of [0, 1]) {
      const edge = stops[0];
      const change = stops.findIndex(({ paint }) => paint !== edge.paint);
      const stop = stops[change]?.position;
      if (change > 0 && color(edge.paint) && stop !== undefined) {
        const thickness = side === 0 ? stop : width - stop;
        if (stop === stops[change - 1].position && narrow(thickness, width)) {
          stripe[forward ? side : 1 - side] = thickness;
        }
      }
      stops.reverse();
    }
    return stripe;
  }

  const childIndexes = new WeakMap<ParentNode, Map<Element, number>>();
  function selector(el: Element): string {
    const tag = CSS.escape(el.localName);
    const tree = el.getRootNode();
    const prefix = tree instanceof ShadowRoot ? `${selector(tree.host)} >>> ` : "";
    if (el.id) return `${prefix}${tag}#${CSS.escape(el.id)}`;
    const parent = el.parentElement ?? (tree instanceof ShadowRoot ? tree : null);
    if (!parent) return tag;
    let indexes = childIndexes.get(parent);
    if (!indexes) {
      indexes = new Map(Array.from(parent.children, (child, index) => [child, index + 1]));
      childIndexes.set(parent, indexes);
    }
    const classes = [...el.classList].slice(0, 2).map((name) => `.${CSS.escape(name)}`).join("");
    const path = parent instanceof Element ? `${selector(parent)} > ` : prefix;
    return `${path}${tag}${classes}:nth-child(${indexes.get(el)})`;
  }

  function pseudo(el: Element, name: string, hidden: boolean) {
    const style = getComputedStyle(el, name);
    return style.content !== "none" && style.content !== "normal" &&
      style.display !== "none" && style.display !== "contents" &&
      (hidden || (style.visibility === "visible" && Number(style.opacity) > 0)) ? style : null;
  }

  const painted = (s: CSSStyleDeclaration) => color(s.backgroundColor) || s.backgroundImage !== "none";
  const clips = (s: CSSStyleDeclaration) => ["hidden", "clip", "auto", "scroll"].includes(s.overflowX);
  const px = (value: string) => pixels(value) || 0;
  function* boxChildren(children: HTMLCollection): Generator<Element> {
    for (const child of children) {
      if (getComputedStyle(child).display === "contents") yield* boxChildren(child.children);
      else yield child;
    }
  }
  function pseudoSize(s: CSSStyleDeclaration, axis: "width" | "height") {
    const extra = axis === "width"
      ? px(s.paddingLeft) + px(s.paddingRight) + px(s.borderLeftWidth) + px(s.borderRightWidth)
      : px(s.paddingTop) + px(s.paddingBottom) + px(s.borderTopWidth) + px(s.borderBottomWidth);
    return pixels(s[axis]) + (s.boxSizing === "border-box" ? 0 : extra);
  }

  let elements = 0;
  let hiddenElements = 0;
  let rendered = false;
  function scan(root: Document | ShadowRoot) {
    if (root instanceof ShadowRoot) {
      for (const el of root.querySelectorAll("[data-theme], [data-color-mode]")) {
        for (const attr of ["data-theme", "data-color-mode"]) {
          if (el.hasAttribute(attr) && el.getAttribute(attr) !== theme) el.setAttribute(attr, theme);
        }
      }
    }
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) scan(el.shadowRoot);
      if (el.matches("head, base, link, meta, title, script, style, noscript")) continue;
      if (el instanceof HTMLTemplateElement) {
        if (el.content.childElementCount) notChecked.push(`${selector(el)} (uninstantiated template)`);
        continue;
      }
      const hasBox = el.checkVisibility({ checkOpacity: true, contentVisibilityAuto: true });
      const s = getComputedStyle(el);
      const rect = hasBox ? el.getBoundingClientRect() : undefined;
      const hidden = hiddenFrame || !rect?.width || !rect.height || s.visibility !== "visible";
      if (!hidden && el !== document.body && el !== document.documentElement) rendered = true;
      if (s.display === "table-cell" || el.matches("td, th") ||
          (s.appearance !== "none" && el.matches("button, input, select, textarea, meter, progress"))) continue;
      const pseudos = ["::before", "::after"].flatMap((name) => {
        const style = pseudo(el, name, hidden);
        return style ? [{ name, style }] : [];
      });
      elements++;
      if (hidden) hiddenElements++;

      function inspect(style: CSSStyleDeclaration, box?: DOMRect, suffix = "") {
        if (!box) {
          const radii = [style.borderTopLeftRadius, style.borderTopRightRadius,
            style.borderBottomLeftRadius, style.borderBottomRightRadius];
          if (radii.some((radius) => radius !== "0px") &&
              (clips(style) || style.backgroundImage.includes("gradient(") ||
                radii.some((radius) => radius.includes("calc(") && radius.includes("%")))) {
            notChecked.push(`${selector(el)}${suffix} (hidden surface geometry)`);
          }
        }
        const corners = sides.map((side) => rounded(style, side, box));
        if (!corners.some(Boolean)) return corners;
        const border = [px(style.borderLeftWidth), px(style.borderRightWidth)];
        const shadow = shadows(style);
        const stripe = box ? gradient(style, box.width) : [0, 0];
        for (const [i, side] of sides.entries()) {
          if (!corners[i]) continue;
          const paint = i === 0 ? style.borderLeftColor : style.borderRightColor;
          const mark = (reason: string, width: number) =>
            findings.push({ selector: selector(el) + suffix, reason: `${side} ${reason} (${width}px)` });
          if (border[i] - border[1 - i] >= 2 && color(paint)) mark("border", border[i]);
          if (shadow[i] - shadow[1 - i] >= 2) mark("inset shadow", shadow[i]);
          if (stripe[i] - stripe[1 - i] >= 2) mark("gradient stripe", stripe[i]);
        }
        return corners;
      }

      const corners = s.display === "contents" ? [false, false] : inspect(s, hidden ? undefined : rect);
      for (const { name, style } of pseudos) {
        inspect(style, hidden ? undefined :
          new DOMRect(0, 0, pseudoSize(style, "width"), pseudoSize(style, "height")), name);
      }
      if (hidden || !rect || !corners.some(Boolean) || !clips(s)) continue;
      const bars = [{ width: 0, name: "" }, { width: 0, name: "" }];
      const left = rect.left + px(s.borderLeftWidth);
      const right = rect.right - px(s.borderRightWidth);
      const top = rect.top + px(s.borderTopWidth);
      const bottom = rect.bottom - px(s.borderBottomWidth);
      const near = (a: number, b: number) => Math.abs(a - b) <= 1;
      const addBar = (i: number, width: number, name: string) => {
        if (narrow(width, right - left) && width > bars[i].width) bars[i] = { width, name };
      };
      const children = el.shadowRoot?.children ?? el.children;
      for (const child of boxChildren(children)) {
        if (!visible(child)) continue;
        const box = child.getBoundingClientRect();
        if (!near(box.top, top) || !near(box.bottom, bottom) || !painted(getComputedStyle(child))) continue;
        if (near(box.left, left)) addBar(0, box.width, selector(child));
        if (near(box.right, right)) addBar(1, box.width, selector(child));
      }
      if (s.position !== "static" || s.transform !== "none" || s.contain.includes("paint")) {
        for (const { name, style } of pseudos) {
          if (style.position !== "absolute" || !painted(style)) continue;
          const y = pixels(style.top) + px(style.marginTop);
          if (!near(y, 0) || !near(y + pseudoSize(style, "height"), bottom - top)) continue;
          const width = pseudoSize(style, "width");
          if (near(pixels(style.left) + px(style.marginLeft), 0)) addBar(0, width, selector(el) + name);
          if (near(pixels(style.right) + px(style.marginRight), 0)) addBar(1, width, selector(el) + name);
        }
      }
      for (const [i, side] of sides.entries()) {
        if (corners[i] && bars[i].width - bars[1 - i].width >= 2) {
          findings.push({ selector: bars[i].name, reason: `${side} full-height bar (${bars[i].width}px)` });
        }
      }
    }
  }

  scan(document);
  rendered ||= !!document.body && visible(document.body) && !!document.body.innerText.trim();
  return { elements, hiddenElements, rendered, findings, notChecked };
}

async function htmlFiles(root: string, unchecked: UncheckedInput[]): Promise<string[]> {
  const files: string[] = [];
  const entries = await readdir(root, { withFileTypes: true }).catch((error: Error) => {
    unchecked.push({ file: root, reason: error.message });
    return [];
  });
  for (const entry of entries) {
    const file = join(root, entry.name);
    if (entry.isSymbolicLink() &&
        (htmlFile.test(entry.name) || (await stat(file).catch(() => undefined))?.isDirectory())) {
      unchecked.push({ file, reason: "Symbolic link. Pass its resolved target directly." });
    }
    if (entry.isDirectory()) files.push(...await htmlFiles(file, unchecked));
    else if (entry.isFile() && htmlFile.test(entry.name)) files.push(file);
  }
  return files.sort();
}

// Serialized by Playwright and run in each frame of the first view.
function watchDom({ duration, quiet }: { duration: number; quiet: number }) {
  return new Promise<{ changed: boolean; changing: boolean }>((resolve) => {
    let lastChange = -Infinity;
    const roots = new Set<Document | ShadowRoot>();
    const markChange = () => { lastChange = performance.now(); };
    const observer = new MutationObserver((records) => {
      markChange();
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.shadowRoot) observe(node.shadowRoot);
          findShadowRoots(node);
        }
      }
    });
    function findShadowRoots(parent: ParentNode) {
      for (const element of parent.querySelectorAll("*")) {
        if (element.shadowRoot) observe(element.shadowRoot);
      }
    }
    function stylesheetLoaded(event: Event) {
      if (event.target instanceof HTMLLinkElement && event.target.relList.contains("stylesheet")) markChange();
    }
    function observe(root: Document | ShadowRoot) {
      if (roots.has(root)) return;
      roots.add(root);
      observer.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
      root.addEventListener("load", stylesheetLoaded, true);
      findShadowRoots(root);
    }
    observe(document);
    setTimeout(() => {
      if (observer.takeRecords().length) markChange();
      observer.disconnect();
      for (const root of roots) root.removeEventListener("load", stylesheetLoaded, true);
      resolve({ changed: lastChange > -Infinity, changing: performance.now() - lastChange < quiet });
    }, duration);
  });
}

async function render(page: Page, url: string, theme: Theme) {
  const warnings = new Set<string>();
  const renderErrors = new Set<string>();
  const warn = (message: string, couldPreventRender = false) => {
    const line = message.replace(/\s+/g, " ").slice(0, 500);
    warnings.add(line);
    if (couldPreventRender) renderErrors.add(line);
  };
  page.on("pageerror", (error) => warn(`Script error: ${error.message}`, true));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const source = message.location().url;
    warn(`Console error: ${message.text()}${source ? ` (${source})` : ""}`);
  });
  page.on("requestfailed", (request) => warn(
    `Resource failed: ${request.url()} (${request.failure()?.errorText})`,
    ["script", "stylesheet"].includes(request.resourceType())));
  page.on("response", (response) => {
    if (response.status() >= 400) warn(`Resource returned HTTP ${response.status()}: ${response.url()}`,
      ["script", "stylesheet"].includes(response.request().resourceType()));
  });
  await page.exposeBinding("reportSideRailRenderError", ({ frame }, message: string, couldPreventRender: boolean) => {
    warn(message, frame === page.mainFrame() && couldPreventRender);
  });
  await page.addInitScript((theme) => {
    const report = (window as unknown as {
      reportSideRailRenderError: (message: string, couldPreventRender: boolean) => void;
    }).reportSideRailRenderError;
    window.addEventListener("securitypolicyviolation", (event) => {
      if (event.disposition === "enforce") report(`Resource blocked by ${event.violatedDirective}: ${event.blockedURI}`,
        /^(script|style)-src/.test(event.violatedDirective));
    });
    window.addEventListener("error", (event) => {
      if (event.target instanceof Element) {
        const target = event.target;
        report(`Resource failed to load: ${target.getAttribute("src") ?? target.getAttribute("href") ?? target.localName}`,
          target.matches('script, link[rel~="stylesheet"]'));
      }
    }, true);
    const apply = (el: Element) => {
      if (el === document.documentElement) el.classList.toggle("dark", theme === "dark");
      for (const attr of ["data-theme", "data-color-mode"]) {
        if (el.hasAttribute(attr) && el.getAttribute(attr) !== theme) el.setAttribute(attr, theme);
      }
    };
    const attrs = ["data-theme", "data-color-mode"];
    const selector = attrs.map((attr) => `[${attr}]`).join(", ");
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes" &&
            (record.attributeName !== "class" || record.target === document.documentElement)) {
          apply(record.target as Element);
        }
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          apply(node);
          node.querySelectorAll(selector).forEach(apply);
        }
      }
    }).observe(document, { attributes: true, attributeFilter: [...attrs, "class"], childList: true, subtree: true });
    if (document.documentElement) apply(document.documentElement);
  }, theme);

  // Chromium emits Page.frameNavigated for new documents only. Hash and history
  // updates use Page.navigatedWithinDocument, even when the pathname changes.
  const session = await page.context().newCDPSession(page);
  await session.send("Page.enable");
  let documents = 0;
  let navigation: string | undefined;
  session.on("Page.frameNavigated", ({ frame }) => {
    if (!frame.parentId && ++documents > 1) navigation = frame.url;
  });
  const verifyDocument = () => {
    if (navigation) throw new Error(`Page navigated to ${navigation} during inspection.`);
  };
  const response = await page.goto(url, { waitUntil: "commit", timeout });
  if (!response?.ok() || response.url() !== url || !response.headers()["content-type"]?.startsWith("text/html")) {
    throw new Error(`Expected the requested HTML page, got ${response?.url() ?? page.url()} (HTTP ${response?.status() ?? "unavailable"}).`);
  }

  try {
    await page.waitForLoadState("load", { timeout: loadTimeout });
  } catch (error) {
    if (!(error instanceof Error) || error.name !== "TimeoutError") throw error;
    verifyDocument();
    if (await page.evaluate(() => document.readyState === "loading")) {
      throw new Error("The HTML document was still loading at the readiness limit.");
    }
    warn(`The load event did not fire within ${loadTimeout}ms. Inspecting the parsed document.`);
  }
  const settle = () => page.evaluate((limit) => new Promise<boolean>((resolve) => {
    let frame = 0;
    let quiet = 0;
    let changed = false;
    let finished = false;
    const observer = new MutationObserver(() => { changed = true; });
    const finish = (ready: boolean) => {
      finished = true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      observer.disconnect();
      resolve(ready);
    };
    const advance = () => {
      quiet = changed || document.fonts.status === "loading" ? 0 : quiet + 1;
      changed = false;
      if (quiet === 2) finish(true);
      else frame = requestAnimationFrame(advance);
    };
    const timer = setTimeout(() => finish(false), limit);
    void document.fonts.ready.then(() => {
      if (finished) return;
      observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      frame = requestAnimationFrame(advance);
    });
  }), settleTimeout);
  const settleView = async () => {
    if (!await settle()) warn(`Fonts or animation frames did not settle within ${settleTimeout}ms. Inspecting the current state.`);
  };

  let elements = 0;
  let hiddenElements = 0;
  let rendered = false;
  const findings: Mark[] = [];
  const states: string[] = [];
  const notChecked: string[] = [];
  const inspectView = async () => {
    const hiddenFrames = new Set<Frame | null>();
    for (const frame of page.frames()) {
      const nested = frame !== page.mainFrame();
      const prefix = nested ? `frame(${frame.url()}) >>> ` : "";
      let hiddenFrame = false;
      if (nested) {
        const host = await frame.frameElement();
        hiddenFrame = hiddenFrames.has(frame.parentFrame()) ||
          !await host.evaluate((el) => el instanceof Element &&
            el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
        await host.dispose();
        if (hiddenFrame) hiddenFrames.add(frame);
      }
      const result = await frame.evaluate(inspectSideRails, { theme, hiddenFrame });
      elements += result.elements;
      hiddenElements += result.hiddenElements;
      rendered ||= result.rendered;
      for (const mark of result.findings) findings.push({ ...mark, selector: prefix + mark.selector });
      for (const item of result.notChecked) notChecked.push(prefix + item);
    }
  };
  try {
    await settleView();
    verifyDocument();
    const initial = page.url();
    const fragment = new URL(initial).hash;
    states.push(fragment || "initial document");
    await inspectView();
    let lastFrameChange = -Infinity;
    const frameChanged = (frame: Frame) => {
      if (frame !== page.mainFrame()) lastFrameChange = performance.now();
    };
    page.on("frameattached", frameChanged);
    page.on("framedetached", frameChanged);
    page.on("framenavigated", frameChanged);
    const observed = await Promise.all(page.frames().map(async (frame) => {
      try {
        return await frame.evaluate(watchDom, { duration: observationTime, quiet: quietTime });
      } catch (error) {
        if (frame === page.mainFrame() || (!frame.isDetached() &&
          !String(error).includes("Execution context was destroyed"))) throw error;
        frameChanged(frame);
        return { changed: true, changing: false };
      }
    }));
    page.off("frameattached", frameChanged);
    page.off("framedetached", frameChanged);
    page.off("framenavigated", frameChanged);
    verifyDocument();
    if (performance.now() - lastFrameChange < quietTime || observed.some(({ changing }) => changing)) {
      notChecked.push(`DOM was still changing at the end of the ${observationTime}ms observation window`);
    }
    if (lastFrameChange > -Infinity || observed.some(({ changed }) => changed)) await inspectView();
    // Headless Chromium can skip icon requests altogether. Check declared
    // local favicons explicitly, using the same static server as the page.
    const favicons = await page.evaluate((origin) =>
      Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"][href]'))
        .map((link) => link.href)
        .filter((href) => URL.canParse(href) && new URL(href).origin === origin),
    new URL(url).origin);
    await Promise.all([...new Set(favicons)].map(async (favicon) => {
      try {
        const icon = await page.request.head(favicon, { timeout: 500, maxRedirects: 0 });
        if (!icon.ok()) warn(`Favicon returned HTTP ${icon.status()}: ${favicon}`);
        await icon.dispose();
      } catch {
        warn(`Favicon could not be loaded: ${favicon}`);
      }
    }));
    if (fragment) {
      // Some presentations mount the current slide only. Probe the next
      // keyboard-addressable state in the same document.
      await page.keyboard.press("ArrowRight");
      await settleView();
      verifyDocument();
      if (page.url() !== initial) {
        states.push(new URL(page.url()).hash || "next history state");
        await inspectView();
      }
      notChecked.push("Further interactive states beyond the initial view and one ArrowRight probe");
    }
  } catch (error) {
    verifyDocument();
    throw error;
  }
  verifyDocument();
  if (!rendered && renderErrors.size) {
    throw new Error(`No rendered page content. ${[...renderErrors].join(" ")}`);
  }
  return { elements, hiddenElements, states, warnings: [...warnings], notChecked: [...new Set(notChecked)], findings };
}

async function checkPage(browser: Browser, url: string, width: number, theme: Theme) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      render(page, url, theme),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Render or inspection timed out after ${timeout}ms.`)), timeout);
      })
    ]);
  } finally {
    clearTimeout(timer);
    await page.context().close();
  }
}

export async function auditSideRails(target: string, onChecked: (view: CheckedView) => void) {
  const start = Date.now();
  const entry = await stat(target);
  const root = entry.isDirectory() ? target : dirname(target);
  const checked: CheckedView[] = [];
  const findings: Finding[] = [];
  const unchecked: UncheckedInput[] = [];
  const files = entry.isDirectory() ? await htmlFiles(root, unchecked) : entry.isFile() && htmlFile.test(target) ? [target] : [];
  if (!files.length) {
    if (unchecked.length) return { target, checked, findings, unchecked, durationMs: Date.now() - start };
    throw new Error(`No HTML files found at ${target}.`);
  }

  const { browser } = await launchAuditBrowser();
  try {
    const server = await startStaticServer(root);
    try {
      for (const file of files) {
        const url = `http://127.0.0.1:${server.port}/${relative(root, file).split(sep).map(encodeURIComponent).join("/")}`;
        const marks = new Map<string, Mark & { contexts: string[] }>();
        for (const width of widths) {
          // Overlap the two observation windows while keeping view output ordered.
          const results = await Promise.all(themes.map((theme) =>
            checkPage(browser, url, width, theme).then(
              (result) => ({ result }), (error: unknown) => ({ error }))));
          for (const [index, theme] of themes.entries()) {
            const context = `${width}px ${theme}`;
            const outcome = results[index];
            if ("result" in outcome) {
              const { result } = outcome;
              const { findings: viewFindings, ...coverage } = result;
              const view = { file, width, theme, ...coverage };
              checked.push(view);
              onChecked(view);
              for (const mark of viewFindings) {
                const key = JSON.stringify(mark);
                const entry = marks.get(key) ?? { ...mark, contexts: [] };
                if (!entry.contexts.includes(context)) entry.contexts.push(context);
                marks.set(key, entry);
              }
            } else {
              unchecked.push({ file, width, theme, reason: String(outcome.error) });
            }
          }
        }

        if (!marks.size) continue;
        const source = await readFile(file).then((html) => new JSDOM(html, {
          includeNodeLocations: true,
          virtualConsole: new VirtualConsole()
        })).catch(() => undefined);
        try {
          const sourceDocument = source?.window.document;
          // A selector captured after scripts run can resolve to a different
          // element in the source, especially when it contains :nth-child().
          const hasScripts = sourceDocument?.querySelector("script, iframe, frame, object, embed") ||
            Array.from(sourceDocument?.querySelectorAll("*") ?? []).some((element) =>
              element.getAttributeNames().some((name) => name.startsWith("on")));
          for (const { selector, reason, contexts } of marks.values()) {
            let line: number | undefined;
            if (source && !hasScripts && !selector.includes(" >>> ")) {
              try {
                const node = source.window.document.querySelector(selector.replace(/::(?:before|after)$/, ""));
                if (node) line = source.nodeLocation(node)?.startLine;
              } catch {
                // The rendered selector still identifies the finding.
              }
            }
            const suggestion = "Use a Card or Alert without a side bar. Show state with a badge or an icon.";
            findings.push({
              ruleId: "side-tab-on-rounded",
              severity: "high",
              location: `${file}:${line ?? "rendered DOM"}:${selector}`,
              message: `Rounded surface with a ${reason} at ${contexts.join(", ")}. ${suggestion}`
            });
          }
        } finally {
          source?.window.close();
        }
      }
    } finally {
      await server.close();
    }
  } finally {
    await browser.close();
  }
  return { target, checked, findings, unchecked, durationMs: Date.now() - start };
}
