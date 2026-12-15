import { describe, expect, it } from "vitest";
import { compileTheme } from "./compile.js";
import { validateTenantTheme } from "./values.js";

// Every shipped brand theme must stay valid: the closed grammar may only
// reject attacks, never a legitimate existing value. If this test fails on a
// theme, the grammar (not the theme) is fixed and the case documented in
// values.ts.
const modules = import.meta.glob("../../theme-*/src/index.ts");

function pickTheme(mod: Record<string, unknown>): { id: string; theme: unknown } | null {
  for (const value of Object.values(mod)) {
    if (
      value &&
      typeof value === "object" &&
      typeof (value as Record<string, unknown>).id === "string" &&
      (value as Record<string, unknown>).tokens !== undefined
    ) {
      return { id: String((value as Record<string, unknown>).id), theme: value };
    }
  }
  return null;
}

describe("shipped brand themes stay valid", () => {
  for (const path of Object.keys(modules).sort()) {
    it(`accepts ${path}`, async () => {
      const mod = await modules[path]();
      const picked = pickTheme(mod);
      expect(picked, `${path} exports no TenantTheme`).not.toBeNull();
      const result = validateTenantTheme(picked!.theme);
      if (!result.ok) {
        const detail = result.errors
          .slice(0, 5)
          .map((e) => `${e.path}: ${e.reason}`)
          .join("; ");
        expect(`${picked!.id} errors: ${detail}`).toBe("");
      }
      const css = compileTheme(picked!.theme);
      expect(css).not.toMatch(/<\/style/i);
    }, 30000);
  }
});
