// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import {
  captureBlockAnchor,
  encodeAnchor,
  measureBlockRect,
  resolveBlockTarget,
} from "../src/index.js";
import { findCoveringSurface, measureUncoveredRect } from "../src/frame-resolver.js";

function mountRoot(html: string): Element {
  document.body.innerHTML = html;
  const root = document.querySelector("[data-review-root]");
  if (!root) throw new Error("Missing [data-review-root] in fixture");
  return root;
}

const FIXTURE = `
<article data-review-root>
  <section data-anchor-id="cle-pages"><h2>Question</h2><p>First passage</p></section>
  <section data-anchor-id="pages-etagee"><h2>Other</h2><p>Second passage</p></section>
  <section><h2 id="plain-section">Plain</h2><p>Third passage</p></section>
</article>`;

describe("resolveBlockTarget", () => {
  it("resolves an aid block by exact equality", () => {
    const root = mountRoot(FIXTURE);
    const sectionKey = encodeAnchor({ t: "element", sel: ":scope", aid: "cle-pages", v: "r1" });
    const result = resolveBlockTarget(root, sectionKey);
    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.element.getAttribute("data-anchor-id")).toBe("cle-pages");
    }
  });

  it("resolves a cross-edition aid by exact aid only, dropping finer position", () => {
    const root = mountRoot(FIXTURE);
    // DESIGN §45: the stale edition still resolves to its stable block; the
    // selector points at another block on purpose, so only the `aid` wins.
    const staleAid = encodeAnchor({
      t: "element",
      sel: "section:nth-of-type(2) > p:nth-of-type(1)",
      aid: "cle-pages",
      v: "edition-2026-11-01",
    });
    const result = resolveBlockTarget(root, staleAid);
    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.element.getAttribute("data-anchor-id")).toBe("cle-pages");
    }
  });

  it("reports missing for unknown aids and defers legacy anchors", () => {
    const root = mountRoot(FIXTURE);
    const missing = resolveBlockTarget(
      root,
      encodeAnchor({ t: "element", sel: ":scope", aid: "no-such-block", v: "r1" }),
    );
    expect(missing).toEqual({ status: "missing", reason: "aid-not-found" });

    const legacy = resolveBlockTarget(
      root,
      encodeAnchor({ t: "text", q: { exact: "First passage" }, v: "r1" }),
    );
    expect(legacy).toEqual({ status: "deferred", reason: "legacy-anchor" });
  });

  it("reports ambiguous duplicates as missing, never the first match", () => {
    document.body.innerHTML = `
      <article data-review-root>
        <section data-anchor-id="dup"><p>One</p></section>
        <section data-anchor-id="dup"><p>Two</p></section>
      </article>`;
    const root = document.querySelector("[data-review-root]") as Element;
    const result = resolveBlockTarget(
      root,
      encodeAnchor({ t: "element", sel: ":scope", aid: "dup", v: "r1" }),
    );
    expect(result).toEqual({ status: "missing", reason: "aid-ambiguous" });
  });

  it("resolves safe id and bounded path selectors without interpolation", () => {
    const root = mountRoot(FIXTURE);
    const byId = resolveBlockTarget(
      root,
      encodeAnchor({ t: "element", sel: "#plain-section", v: "r1" }),
    );
    expect(byId.status).toBe("resolved");
    if (byId.status === "resolved") expect(byId.element.id).toBe("plain-section");

    const byPath = resolveBlockTarget(
      root,
      encodeAnchor({ t: "element", sel: "section:nth-of-type(3) > p:nth-of-type(1)", v: "r1" }),
    );
    expect(byPath.status).toBe("resolved");
    if (byPath.status === "resolved") expect(byPath.element.textContent).toBe("Third passage");

    const noMatch = resolveBlockTarget(
      root,
      encodeAnchor({ t: "element", sel: "section:nth-of-type(9)", v: "r1" }),
    );
    expect(noMatch).toEqual({ status: "missing", reason: "selector-no-match" });
  });

  it("rejects invalid keys and unsafe selectors", () => {
    const root = mountRoot(FIXTURE);
    expect(resolveBlockTarget(root, "not-a-key")).toEqual({ status: "invalid", reason: "anchor-invalid" });
    expect(
      resolveBlockTarget(root, encodeAnchor({ t: "element", sel: ".evil", v: "r1" })),
    ).toEqual({ status: "invalid", reason: "selector-unsafe" });
  });

  it("reports duplicate ids as missing", () => {
    document.body.innerHTML = `
      <article data-review-root>
        <h2 id="dup-id">One</h2>
        <h2 id="dup-id">Two</h2>
      </article>`;
    const root = document.querySelector("[data-review-root]") as Element;
    expect(
      resolveBlockTarget(root, encodeAnchor({ t: "element", sel: "#dup-id", v: "r1" })),
    ).toEqual({ status: "missing", reason: "id-ambiguous" });
  });
});

describe("captureBlockAnchor", () => {
  it("prefers the nearest unique aid block, then ids, then bounded paths", () => {
    const root = mountRoot(FIXTURE);
    const paragraph = root.querySelector('[data-anchor-id="cle-pages"] p') as Element;
    expect(captureBlockAnchor(root, paragraph)).toEqual({
      sel: expect.any(String),
      aid: "cle-pages",
    });

    const plain = root.querySelector("#plain-section") as Element;
    expect(captureBlockAnchor(root, plain)).toEqual({ sel: "#plain-section" });
  });

  it("refuses non-commentable targets and keeps the pick armed", () => {
    document.body.innerHTML = `
      <article data-review-root>
        <section data-anchor-id="editable"><div contenteditable="true"><p>edit me</p></div></section>
        <section data-anchor-id="passthrough"><div data-review-passthrough><p>skip me</p></div></section>
      </article>
      <p id="outside">outside</p>`;
    const root = document.querySelector("[data-review-root]") as Element;
    const editable = root.querySelector("[contenteditable] p") as Element;
    expect(captureBlockAnchor(root, editable)).toBe(null);
    const passthrough = root.querySelector("[data-review-passthrough] p") as Element;
    expect(captureBlockAnchor(root, passthrough)).toBe(null);
    const outside = document.querySelector("#outside") as Element;
    expect(captureBlockAnchor(root, outside)).toBe(null);

    document.body.innerHTML = `
      <article data-review-root>
        <section data-anchor-id="inputs"><input type="text" value="x" /></section>
      </article>`;
    const root2 = document.querySelector("[data-review-root]") as Element;
    const input = root2.querySelector("input") as Element;
    expect(captureBlockAnchor(root2, input)).toBe(null);
  });
});

describe("a surface that covers the frame", () => {
  const viewport = { width: 800, height: 600 };
  const PAGE = `
    <article data-review-root>
      <p data-anchor-id="intro">First passage</p>
      <section data-anchor-id="waves">
        <figure data-anchor-id="figure">
          <div class="drawing"><button>Full screen</button><p data-anchor-id="legend">Legend</p></div>
          <figcaption>Caption</figcaption>
        </figure>
      </section>
    </article>`;
  const boxes = new Map<Element, [number, number, number, number]>();
  const at = (element: Element, x: number, y: number, width: number, height: number): void => {
    boxes.set(element, [x, y, width, height]);
    element.getBoundingClientRect = () => {
      const [left, top, w, h] = boxes.get(element)!;
      return { x: left, y: top, left, top, width: w, height: h, right: left + w, bottom: top + h } as DOMRect;
    };
  };
  const find = (selector: string): HTMLElement => document.querySelector(selector) as HTMLElement;

  /** jsdom paints nothing: the test says which element is on top in the middle of the frame. */
  function page(onTop: string, style: string, size = viewport): { root: Element; drawing: HTMLElement } {
    const root = mountRoot(PAGE);
    const drawing = find(".drawing");
    drawing.setAttribute("style", style);
    at(find('[data-anchor-id="intro"]'), 100, 40, 600, 60);
    at(find('[data-anchor-id="waves"]'), 100, 120, 600, 80);
    at(find('[data-anchor-id="figure"]'), 100, 130, 600, 50);
    at(find('[data-anchor-id="legend"]'), 20, 500, 300, 40);
    at(drawing, 0, 0, size.width, size.height);
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => find(onTop) });
    return { root, drawing };
  }
  afterEach(() => {
    delete (document as unknown as Record<string, unknown>)["elementFromPoint"];
    delete (document as unknown as Record<string, unknown>)["fullscreenElement"];
    boxes.clear();
  });
  const rects = (root: Element, surface: Element | null): Record<string, unknown> =>
    Object.fromEntries([...root.querySelectorAll("[data-anchor-id]")].map((element) =>
      [element.getAttribute("data-anchor-id"), measureUncoveredRect(element, surface, viewport)]));
  const FIXED = "position: fixed; background-color: rgb(255, 0, 0)";

  it("hides the blocks behind it and gives its own block the place of the surface", () => {
    const { root, drawing } = page(".drawing button", FIXED);
    const surface = findCoveringSurface(root, viewport);
    expect(surface).toBe(drawing);
    expect(rects(root, surface)).toEqual({
      intro: null,
      // Its section is commented as a whole: only the figure goes with the drawing.
      waves: null,
      figure: { x: 0, y: 0, width: 800, height: 600 },
      legend: { x: 20, y: 500, width: 300, height: 40 },
    });
  });

  it("follows the element in full screen, whatever its style", () => {
    const { root, drawing } = page(".drawing", "");
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: drawing });
    expect(findCoveringSurface(root, viewport)).toBe(drawing);
  });

  it("measures every block when nothing covers the frame", () => {
    for (const [onTop, style, size] of [
      [".drawing", "position: absolute; background-color: rgb(255, 0, 0)", viewport],
      [".drawing", "position: fixed", viewport],
      [".drawing", "position: fixed; background-color: rgba(255, 0, 0, 0)", viewport],
      [".drawing", FIXED, { width: 800, height: 300 }],
      // Fixed behind the text: the middle of the frame shows the text.
      ['[data-anchor-id="intro"]', FIXED, viewport],
    ] as const) {
      const { root } = page(onTop, style, size);
      const surface = findCoveringSurface(root, viewport);
      expect(surface, `${onTop} { ${style} }`).toBe(null);
      expect(rects(root, surface)["intro"]).toEqual({ x: 100, y: 40, width: 600, height: 60 });
    }
    const { root } = page(".drawing", FIXED);
    delete (document as unknown as Record<string, unknown>)["elementFromPoint"];
    expect(findCoveringSurface(root, viewport)).toBe(null);
  });

  it("gives the surface to the blocks around it when none has a stable id", () => {
    const root = mountRoot("<article data-review-root><figure><div class='drawing'></div></figure><p>Text</p></article>");
    const drawing = find(".drawing");
    at(drawing, 0, 0, 800, 600);
    at(find("figure"), 100, 40, 600, 20);
    at(find("p"), 100, 80, 600, 20);
    expect(measureUncoveredRect(find("figure"), drawing, viewport)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
    expect(measureUncoveredRect(find("p"), drawing, viewport)).toBe(null);
    expect(root.contains(drawing)).toBe(true);
  });
});

describe("measureBlockRect", () => {
  it("returns null when layout reports nothing visible", () => {
    const root = mountRoot(FIXTURE);
    const section = root.querySelector('[data-anchor-id="cle-pages"]') as Element;
    // jsdom reports zero boxes: the caller maps this to `hidden`, never a pin.
    expect(measureBlockRect(section, { width: 800, height: 600 })).toBe(null);
  });
});
