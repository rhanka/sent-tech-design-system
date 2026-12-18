// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("imports the published login entry without browser globals", async () => {
  expect("HTMLElement" in globalThis).toBe(false);
  expect("customElements" in globalThis).toBe(false);
  const entry = "@sentropic/design-system-elements/login";
  const { StLoginScreen } = await import(entry);
  expect(StLoginScreen).toBeTypeOf("function");
});

it("exports the shadow and primitive styles as a static stylesheet", () => {
  const css = readFileSync(new URL(import.meta.resolve("@sentropic/design-system-elements/login.css")), "utf8");
  for (const selector of [":host", "[hidden]", ".st-button:focus-visible", ".st-button > .st-icon",
    ".st-link:focus-visible", ".st-divider__line", ".st-login__panel", "--st-login-background"]) {
    expect(css).toContain(selector);
  }
  expect(css).not.toContain(":global(");
});
