// @vitest-environment node
import { expect, it } from "vitest";

it("imports the published login entry without browser globals", async () => {
  expect("HTMLElement" in globalThis).toBe(false);
  expect("customElements" in globalThis).toBe(false);
  const entry = "@sentropic/design-system-elements/login";
  const { StLoginScreen } = await import(entry);
  expect(StLoginScreen).toBeTypeOf("function");
});
