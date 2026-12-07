import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { EyeOff, Rocket } from "lucide-react";
import { describe, expect, it } from "vitest";
import { Icon, ICON_NAMES } from "./Icon.js";
import type { IconProps } from "./Icon.js";

// The icon token rules shipped in the `@layer st-icon` block of a stylesheet,
// as [{ selector, declarations }]. Empty when the block is absent.
function iconLayerRules(css: string): Array<{ selector: string; declarations: string }> {
  const start = css.indexOf("@layer st-icon {");
  if (start < 0) return [];
  const open = css.indexOf("{", start);
  let depth = 0;
  let end = -1;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) {
      end = i;
      break;
    }
  }
  const body = css.slice(open + 1, end).replace(/\/\*[\s\S]*?\*\//g, "");
  return [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, declarations]) => ({
    selector: selector.trim(),
    declarations: declarations.trim().replace(/\s+/g, " "),
  }));
}

// Declarations of those rules that reach `el` (what the cascade layer applies).
function tokenDeclarationsFor(el: Element, rules: ReturnType<typeof iconLayerRules>): string[] {
  return rules.filter((rule) => el.matches(rule.selector)).map((rule) => rule.declarations);
}

const STROKE_WIDTH_TOKEN = "stroke-width: var(--st-component-icon-strokeWidth, 2.25);";
const STROKE_TOKEN = "stroke: var(--st-component-icon-color, currentColor);";

const rules = iconLayerRules(readFileSync(resolve("src/styles.css"), "utf8"));

describe("Icon — canonical DS icon set", () => {
  it("renders an svg for every canonical name", () => {
    for (const name of ICON_NAMES) {
      const { container, unmount } = render(<Icon name={name} />);
      expect(container.querySelector("svg"), `expected an <svg> for icon "${name}"`).toBeTruthy();
      unmount();
    }
  });

  it("includes and renders every icon-first UI action icon name", () => {
    const UI_ACTION_ICONS = [
      "upload", "copy", "link", "trash", "more-horizontal",
      "history", "rotate-ccw", "user-plus", "list-checks",
    ] as const;
    for (const name of UI_ACTION_ICONS) {
      expect(ICON_NAMES).toContain(name);
      const { container, unmount } = render(<Icon name={name as IconProps["name"]} />);
      expect(container.querySelector("svg"), `expected an <svg> for icon "${name}"`).toBeTruthy();
      unmount();
    }
  });

  it("defaults to size 18 and stroke-width 2.25 (DS-standard)", () => {
    const { container } = render(<Icon name="settings" />);
    const svg = container.querySelector("svg") as SVGElement;
    expect(svg.getAttribute("width")).toBe("18");
    expect(svg.getAttribute("height")).toBe("18");
    expect(svg.getAttribute("stroke-width")).toBe("2.25");
  });

  it("is decorative (aria-hidden) with no title", () => {
    const { container } = render(<Icon name="close" />);
    const svg = container.querySelector("svg") as SVGElement;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
  });

  it("exposes an accessible name when title is set", () => {
    const { container } = render(<Icon name="eye" title="Afficher" />);
    const svg = container.querySelector("svg") as SVGElement;
    expect(svg.getAttribute("aria-hidden")).toBeNull();
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Afficher");
  });

  it("renders the default so both layered token rules of styles.css apply", () => {
    const { container } = render(<Icon name="settings" />);
    const svg = container.querySelector("svg") as SVGElement;
    expect(tokenDeclarationsFor(svg, rules)).toEqual([STROKE_WIDTH_TOKEN, STROKE_TOKEN]);
    // Presentation attributes = the render when no stylesheet is loaded.
    expect(svg.getAttribute("stroke-width")).toBe("2.25");
    expect(svg.getAttribute("stroke")).toBe("currentColor");
    expect(svg.hasAttribute("style")).toBe(false);
  });

  it("marks an explicit strokeWidth so the stroke-width token rule skips it", () => {
    for (const strokeWidth of [2.25, 1.5]) {
      const { container, unmount } = render(<Icon name="settings" strokeWidth={strokeWidth} />);
      const svg = container.querySelector("svg") as SVGElement;
      expect(svg.getAttribute("stroke-width")).toBe(String(strokeWidth));
      expect(svg.getAttribute("data-st-icon-stroke")).toBe("prop");
      expect(tokenDeclarationsFor(svg, rules)).toEqual([STROKE_TOKEN]);
      expect(svg.hasAttribute("style")).toBe(false);
      unmount();
    }
  });

  it("keeps an explicit colour out of the colour token rule", () => {
    const { container } = render(<Icon name="close" color="rgb(0, 128, 0)" />);
    const svg = container.querySelector("svg") as SVGElement;
    expect(svg.getAttribute("stroke")).toBe("rgb(0, 128, 0)");
    expect(tokenDeclarationsFor(svg, rules)).toEqual([STROKE_WIDTH_TOKEN]);
  });
});

describe("Icon — glyph prop (any lucide icon)", () => {
  it("renders an svg for a glyph passed directly", () => {
    const { container } = render(<Icon glyph={EyeOff} />);
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders the same svg for glyph as for the name mapping to the same lucide icon", () => {
    const byName = render(<Icon name="eye-off" />);
    const byGlyph = render(<Icon glyph={EyeOff} />);
    expect(byGlyph.container.querySelector("svg")?.outerHTML).toBe(
      byName.container.querySelector("svg")?.outerHTML,
    );
    byName.unmount();
    byGlyph.unmount();
  });

  it("applies size, strokeWidth, title and className to a glyph", () => {
    const { container } = render(
      <Icon glyph={EyeOff} size={24} strokeWidth={1.5} title="Masquer" className="app-gear" />,
    );
    const svg = container.querySelector("svg") as SVGElement;
    expect(svg.getAttribute("width")).toBe("24");
    expect(svg.getAttribute("height")).toBe("24");
    expect(svg.getAttribute("stroke-width")).toBe("1.5");
    expect(svg.getAttribute("data-st-icon-stroke")).toBe("prop");
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Masquer");
    expect(svg.getAttribute("aria-hidden")).toBeNull();
    expect(svg.getAttribute("class")).toContain("st-icon");
    expect(svg.getAttribute("class")).toContain("app-gear");
  });

  it("lets glyph win when both name and glyph are passed", () => {
    const both = { name: "eye", glyph: EyeOff } as unknown as IconProps;
    const { container } = render(<Icon {...both} />);
    const expected = render(<Icon name="eye-off" />);
    expect(container.querySelector("svg")?.outerHTML).toBe(
      expected.container.querySelector("svg")?.outerHTML,
    );
    expected.unmount();
  });

  it("renders a lucide icon outside the canonical set", () => {
    const { container } = render(<Icon glyph={Rocket} />);
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders nothing when neither name nor glyph is passed", () => {
    const neither = {} as unknown as IconProps;
    const { container } = render(<Icon {...neither} />);
    expect(container.querySelector("svg")).toBeNull();
  });
});
