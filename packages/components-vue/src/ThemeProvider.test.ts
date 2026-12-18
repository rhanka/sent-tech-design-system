import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import ThemeProvider from "./ThemeProvider.vue";

it("applies the theme sans-serif font to the wrapper", () => {
  const provider = mount(ThemeProvider, { attachTo: document.body });
  try {
    const typography = getComputedStyle(provider.get('div[data-st-theme="sent-tech"]').element);
    // jsdom can leave var() unresolved in computed font-family.
    expect(typography.fontFamily.replace("var(--st-font-sans)", typography.getPropertyValue("--st-font-sans")))
      .toMatch(/^"?Inter"?,.*sans-serif$/);
  } finally {
    provider.unmount();
  }
});
