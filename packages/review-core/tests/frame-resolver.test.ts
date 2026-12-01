// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  captureBlockAnchor,
  encodeAnchor,
  measureBlockRect,
  resolveBlockTarget,
} from "../src/index.js";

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

describe("measureBlockRect", () => {
  it("returns null when layout reports nothing visible", () => {
    const root = mountRoot(FIXTURE);
    const section = root.querySelector('[data-anchor-id="cle-pages"]') as Element;
    // jsdom reports zero boxes: the caller maps this to `hidden`, never a pin.
    expect(measureBlockRect(section, { width: 800, height: 600 })).toBe(null);
  });
});
