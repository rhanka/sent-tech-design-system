import "@angular/compiler";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Angular styles", () => {
  it("matches the React package byte-for-byte", () => {
    const angular = readFileSync(resolve("src/styles.css"), "utf8");
    const react = readFileSync(resolve("../components-react/src/styles.css"), "utf8");

    expect(angular).toBe(react);
  });

  it("does not introduce raw hex colors after the GeoMap block starts", () => {
    const styles = readFileSync(resolve("src/styles.css"), "utf8");
    const geoMapStart = styles.indexOf(".st-geoMap {");

    expect(geoMapStart).toBeGreaterThanOrEqual(0);
    expect(styles.slice(geoMapStart)).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("wires the Icon stroke width and colour to the theme tokens, inside the st-icon layer", () => {
    const styles = readFileSync(resolve("src/styles.css"), "utf8");
    const icon = readFileSync(resolve("src/Icon.ts"), "utf8");

    expect(styles).toContain(
      [
        "@layer st-icon {",
        '  :where(.st-icon[stroke-width="2.25"]:not([data-st-icon-stroke])) {',
        "    stroke-width: var(--st-component-icon-strokeWidth, 2.25);",
        "  }",
        "",
        '  :where(.st-icon[stroke="currentColor"]) {',
        "    stroke: var(--st-component-icon-color, currentColor);",
        "  }",
        "}",
      ].join("\n"),
    );
    // Declared once: no unlayered copy that would beat layered consumer CSS.
    expect(styles.split("var(--st-component-icon-strokeWidth, 2.25)").length - 1).toBe(1);
    expect(styles.split("var(--st-component-icon-color, currentColor)").length - 1).toBe(1);
    // An explicit strokeWidth input is marked so the token rule leaves it alone.
    expect(icon).toContain(`[attr.data-st-icon-stroke]="strokeWidth == null ? null : 'prop'"`);
  });

  it("removes .st-fileUploader__trigger overrides so Button rules apply and keeps IconButton >= 44x44 ::before hit area", () => {
    const styles = readFileSync(resolve("src/styles.css"), "utf8");
    expect(styles).not.toMatch(/\.st-fileUploader__trigger\s*\{/);
    expect(styles).toMatch(/\.st-iconButton\s*\{[^}]*position:\s*relative;/);
    const beforeRule = styles.match(/\.st-iconButton::before\s*\{([^}]*)\}/);
    expect(beforeRule).toBeTruthy();
    expect(beforeRule![1]).toMatch(/min-width:\s*2\.75rem;/);
    expect(beforeRule![1]).toMatch(/min-height:\s*2\.75rem;/);
    expect(beforeRule![1]).toMatch(/left:\s*50%;/);
    expect(beforeRule![1]).toMatch(/top:\s*50%;/);
    expect(beforeRule![1]).toMatch(/transform:\s*translate\(-50%,\s*-50%\);/);
    const maRule = styles.match(/\.st-messageActions\s*\{([^}]*)\}/);
    expect(maRule).toBeTruthy();
    const gapMatch = maRule![1].match(/gap:\s*([0-9.]+)rem/);
    expect(gapMatch).toBeTruthy();
    expect(Number(gapMatch![1])).toBeGreaterThanOrEqual(0.75);
  });

  it("FileUploader trigger uses Button classes matching Button at the same size and falls back to md when size is undefined", async () => {
    const { FileUploader } = await import("../dist/FileUploader.js");
    const { Button } = await import("../dist/Button.js");
    const uploader = new FileUploader();
    const btn = new Button();
    btn.variant = "secondary";
    btn.size = "md";
    for (const cls of btn.hostClass.split(/\s+/)) {
      expect((uploader as unknown as { triggerClass: string }).triggerClass.split(/\s+/)).toContain(cls);
    }
    expect((uploader as unknown as { triggerClass: string }).triggerClass.split(/\s+/)).toContain("st-fileUploader__trigger");

    (uploader as unknown as { size: unknown }).size = undefined;
    const fallbackClasses = (uploader as unknown as { triggerClass: string }).triggerClass.split(/\s+/);
    expect(fallbackClasses).toContain("st-button--md");
    expect(fallbackClasses).not.toContain("st-button--undefined");
  });
});
