import { describe, expect, it } from "vitest";
import { sentTechTheme } from "@sentropic/design-system-themes";
import { compileThemeModes } from "./compile-modes";

// Le layout des docs compile le thème en trois blocs — clair, sombre auto
// (`:not([data-color-mode="light"])`) et sombre explicite — pour `:root` comme
// pour les aperçus scopés. Ces sélecteurs traversent la grammaire fermée de
// packages/themes : ce test échoue si elle cesse de les admettre, auquel cas
// le layout lève à l'initialisation et les îles Angular ne montent plus.

describe("compileThemeModes", () => {
  for (const selector of [":root", ".app-shell-preview"]) {
    it(`émet les trois blocs pour ${selector}`, () => {
      const css = compileThemeModes(sentTechTheme, { selector });
      expect(css).toContain(`${selector} {`);
      expect(css).toContain(`${selector}:not([data-color-mode="light"]) {`);
      expect(css).toContain(`${selector}[data-color-mode="dark"] {`);
    });
  }

  it("refuse un sélecteur que la grammaire n'admet pas", () => {
    expect(() => compileThemeModes(sentTechTheme, { selector: "body" })).toThrow(/selector/);
  });
});
