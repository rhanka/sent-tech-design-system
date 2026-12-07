import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { compile } from "svelte/compiler";
import { describe, expect, it } from "vitest";
import Button from "./lib/Button.svelte";

const text = (value: string) => createRawSnippet(() => ({ render: () => `<span>${value}</span>` }));
const buttonCss =
  compile(readFileSync(resolve("src/lib/Button.svelte"), "utf8"), {
    css: "external",
    filename: "Button.svelte"
  }).css?.code ?? "";

describe("Button", () => {
  it("renders slotted text", () => {
    render(Button, { props: { variant: "primary", children: text("Save") } });
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("forwards disabled state", () => {
    render(Button, { props: { disabled: true, children: text("Save") } });
    expect(screen.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  });

  it("renders a leading decorative icon (aria-hidden) before children when icon is provided and uses the icon-gap token", () => {
    const { container } = render(Button, {
      props: { variant: "primary", icon: "upload", children: text("Importer") }
    });
    const btn = screen.getByRole("button", { name: "Importer" });
    const svg = btn.querySelector("svg.st-icon");
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    // Leading position: icon precedes the label span.
    expect(btn.firstElementChild).toBe(svg);
    expect(buttonCss).toMatch(/gap:\s*var\(--st-component-button-anatomy-icon-gap/);

    const withoutIcon = render(Button, { props: { children: text("Plain") } });
    expect(withoutIcon.container.querySelector("svg.st-icon")).toBeNull();
    // Exact text match: absent icon must not leave a leading whitespace node before children.
    expect(withoutIcon.container.querySelector("button")?.textContent).toBe("Plain");
  });
});
