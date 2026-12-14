import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRawSnippet } from "svelte";
import { render } from "@testing-library/svelte";
import { compile } from "svelte/compiler";
import { describe, expect, it } from "vitest";
import IconButton from "./IconButton.svelte";

const iconButtonCss =
  compile(readFileSync(resolve("src/lib/IconButton.svelte"), "utf8"), {
    css: "external",
    filename: "IconButton.svelte"
  }).css?.code ?? "";

describe("IconButton — touch target & README parity", () => {
  it("provides a >= 44 x 44 px hit area via ::before at every size while keeping visual box tokens", () => {
    const baseMatch = iconButtonCss.match(/\.st-iconButton(?:\.svelte-[a-z0-9]+)?\s*\{([^}]*)\}/);
    expect(baseMatch).toBeTruthy();
    expect(baseMatch![1]).toMatch(/position:\s*relative/);
    const beforeMatch = iconButtonCss.match(/\.st-iconButton(?:\.svelte-[a-z0-9]+)?::before\s*\{([^}]*)\}/);
    expect(beforeMatch).toBeTruthy();
    expect(beforeMatch![1]).toMatch(/position:\s*absolute/);
    expect(beforeMatch![1]).toMatch(/min-width:\s*2\.75rem/);
    expect(beforeMatch![1]).toMatch(/min-height:\s*2\.75rem/);
    expect(beforeMatch![1]).toMatch(/left:\s*50%/);
    expect(beforeMatch![1]).toMatch(/top:\s*50%/);
    expect(beforeMatch![1]).toMatch(/transform:\s*translate\(-50%,\s*-50%\)/);

    const messageActionsCss =
      compile(readFileSync(resolve("src/lib/MessageActions.svelte"), "utf8"), {
        css: "external",
        filename: "MessageActions.svelte"
      }).css?.code ?? "";
    const maMatch = messageActionsCss.match(/\.st-messageActions(?:\.svelte-[a-z0-9]+)?\s*\{([^}]*)\}/);
    expect(maMatch).toBeTruthy();
    const gapMatch = maMatch![1].match(/gap:\s*([0-9.]+)rem/);
    expect(gapMatch).toBeTruthy();
    // Adjacent sm (2rem) IconButtons with 2.75rem ::before need >= 0.75rem gap to avoid hit-area overlap.
    expect(Number(gapMatch![1])).toBeGreaterThanOrEqual(0.75);

    const style = document.createElement("style");
    style.textContent = iconButtonCss.replace(/\.svelte-[a-z0-9]+/g, "");
    document.head.append(style);
    try {
      const icon = createRawSnippet(() => ({ render: () => "<svg aria-hidden=\"true\"></svg>" }));
      for (const size of ["sm", "md", "lg"] as const) {
        const { container, unmount } = render(IconButton, {
          props: { "aria-label": `Action ${size}`, size, children: icon }
        });
        const button = container.querySelector("button") as HTMLButtonElement;
        expect(button.matches(".st-iconButton")).toBe(true);
        expect(button.classList.contains(`st-iconButton--${size}`)).toBe(true);
        expect(getComputedStyle(button).position).toBe("relative");
        unmount();
      }
    } finally {
      style.remove();
    }
  });

  it("H01: size \"touch\" renders the st-iconButton--touch class with a 2.75rem box; sm, md, lg unchanged", () => {
    const touchMatch = iconButtonCss.match(/\.st-iconButton--touch(?:\.svelte-[a-z0-9]+)?\s*\{([^}]*)\}/);
    expect(touchMatch).toBeTruthy();
    expect(touchMatch![1]).toMatch(/height:\s*var\(--st-component-iconButton-touchSize,\s*2\.75rem\)/);
    expect(touchMatch![1]).toMatch(/width:\s*var\(--st-component-iconButton-touchSize,\s*2\.75rem\)/);

    const icon = createRawSnippet(() => ({ render: () => "<svg aria-hidden=\"true\"></svg>" }));
    const { container, unmount } = render(IconButton, {
      props: { "aria-label": "Action touch", size: "touch", children: icon }
    });
    const button = container.querySelector("button") as HTMLButtonElement;
    expect(button.classList.contains("st-iconButton--touch")).toBe(true);
    expect(button.matches(".st-iconButton")).toBe(true);
    unmount();

    for (const size of ["sm", "md", "lg"] as const) {
      const { container: sizedContainer, unmount: sizedUnmount } = render(IconButton, {
        props: { "aria-label": `Action ${size}`, size, children: icon }
      });
      expect(
        (sizedContainer.querySelector("button") as HTMLButtonElement).classList.contains(
          `st-iconButton--${size}`
        )
      ).toBe(true);
      sizedUnmount();
    }
  });

  it("README documents only real package.json exports and never imports /styles.css", () => {
    const readme = readFileSync(resolve("README.md"), "utf8");
    const pkg = JSON.parse(readFileSync(resolve("package.json"), "utf8")) as {
      exports: Record<string, unknown>;
    };
    expect(readme).not.toContain("@sentropic/design-system-svelte/styles.css");
    const imports = [...readme.matchAll(/import\s+(?:[^'"]*\s+from\s+)?["']@sentropic\/design-system-svelte(\/[^"']*)?["']/g)];
    expect(imports.length).toBeGreaterThan(0);
    const isExported = (subpath: string) =>
      Object.keys(pkg.exports).some((key) => {
        const star = key.indexOf("*");
        if (star === -1) return key === subpath;
        const prefix = key.slice(0, star);
        const suffix = key.slice(star + 1);
        return (
          subpath.length >= prefix.length + suffix.length &&
          subpath.startsWith(prefix) &&
          subpath.endsWith(suffix)
        );
      });
    for (const match of imports) {
      const subpath = match[1] ? `.${match[1]}` : ".";
      expect(isExported(subpath), `README references unexported subpath "${subpath}"`).toBe(true);
    }
  });
});
