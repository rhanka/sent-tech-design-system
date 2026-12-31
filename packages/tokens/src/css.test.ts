import { describe, expect, it } from "vitest";
import { contrastRatio, parseRgb } from "./color-math.js";
import { component, createComponent } from "./component.js";
import { foundation } from "./foundation.js";
import { semantic } from "./semantic.js";
import { flattenTokens, toCssVariables } from "./css.js";

describe("token CSS serialization", () => {
  it("flattens nested tokens with dash-separated paths", () => {
    expect(flattenTokens({ color: { brand: "#123456" } })).toEqual({
      "color-brand": "#123456"
    });
  });

  it("serializes CSS variables in a scoped selector", () => {
    expect(toCssVariables({ action: { primary: "#123456" } }, "[data-theme='x']")).toBe(
      "[data-theme='x'] {\n  --st-action-primary: #123456;\n}\n"
    );
  });

  it("publishes foreground and background tokens for all badge tones", () => {
    const css = toCssVariables({ component }, ":root");
    for (const tone of ["neutral", "success", "warning", "error", "info", "brand"]) {
      for (const color of ["Background", "Text"]) {
        expect(css).toContain(`--st-component-badge-${tone}${color}:`);
      }
    }
  });

  it("keeps theme badge backgrounds and corrects low-contrast text pairs", () => {
    const custom = createComponent({
      ...semantic,
      text: { ...semantic.text, secondary: "#777777" },
      action: { ...semantic.action, primary: "#00aced", primaryText: "#ffffff" }
    }, {
      ...foundation,
      badge: { infoBackground: "#dd7146", infoText: "#ffefe2" }
    }).badge;
    expect(custom.infoBackground).toBe("#dd7146");
    expect(custom.brandBackground).toBe("#00aced");
    for (const [text, background] of [
      [custom.infoText, custom.infoBackground],
      [custom.neutralText, custom.neutralBackground],
      [custom.brandText, custom.brandBackground]
    ]) {
      expect(contrastRatio(parseRgb(text), parseRgb(background))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(["#ffff00", "#00ffff"])("keeps saturated feedback badges readable for %s", color => {
    const resolveColor = (value: string) => {
      const mix = /^color-mix\(in srgb, (#[0-9a-f]+) (\d+)%, (black|white)\)$/.exec(value);
      if (!mix) return parseRgb(value);
      const weight = Number(mix[2]) / 100;
      const other = mix[3] === "white" ? 1 : 0;
      return parseRgb(mix[1]).map(channel => channel * weight + other * (1 - weight));
    };
    const badge = createComponent({
      ...semantic,
      feedback: { success: color, warning: color, error: color, info: color }
    }, foundation).badge;
    for (const tone of ["success", "warning", "error", "info"] as const) {
      expect(contrastRatio(
        resolveColor(badge[`${tone}Text`]), resolveColor(badge[`${tone}Background`])
      ), tone).toBeGreaterThanOrEqual(4.5);
    }

    const customInfo = createComponent({
      ...semantic,
      feedback: { ...semantic.feedback, info: "#000000" }
    }, {
      ...foundation,
      badge: { infoText: color }
    }).badge;
    expect(contrastRatio(
      resolveColor(customInfo.infoText), resolveColor(customInfo.infoBackground)
    ), "info with independent text override").toBeGreaterThanOrEqual(4.5);
  });

  it("contains stable chat component tokens", () => {
    expect(component.chat).toMatchObject({
      userBubbleBackground: expect.any(String),
      userBubbleText: expect.any(String),
      assistantBubbleBackground: expect.any(String),
      assistantBubbleText: expect.any(String),
      composerSurface: expect.any(String),
      toolCallSurface: expect.any(String)
    });
  });

  it("contains stable form control tokens", () => {
    expect(component.field).toMatchObject({
      labelText: expect.any(String),
      helpText: expect.any(String),
      errorText: expect.any(String),
      gap: expect.any(String)
    });
    expect(component.control).toMatchObject({
      background: expect.any(String),
      border: expect.any(String),
      focusRing: expect.any(String),
      invalidBorder: expect.any(String),
      disabledBackground: expect.any(String),
      radius: expect.any(String)
    });
    expect(component.selection).toMatchObject({
      checkedBackground: expect.any(String),
      checkedText: expect.any(String),
      switchTrack: expect.any(String)
    });
  });

  it("contains stable overlay and feedback component tokens", () => {
    expect(component.overlay).toMatchObject({
      backdrop: expect.any(String),
      surface: expect.any(String),
      border: expect.any(String),
      shadow: expect.any(String),
      zIndex: expect.any(Number)
    });
    expect(component.tooltip).toMatchObject({
      background: expect.any(String),
      text: expect.any(String)
    });
    expect(component.toast).toMatchObject({
      background: expect.any(String),
      border: expect.any(String),
      successBorder: expect.any(String),
      errorBorder: expect.any(String)
    });
  });

  it("contains stable data and navigation component tokens", () => {
    expect(component.dataTable).toMatchObject({
      headerBackground: expect.any(String),
      rowBackground: expect.any(String),
      border: expect.any(String),
      captionText: expect.any(String)
    });
    expect(component.tabs).toMatchObject({
      activeText: expect.any(String),
      inactiveText: expect.any(String),
      indicator: expect.any(String),
      border: expect.any(String)
    });
    expect(component.pagination).toMatchObject({
      background: expect.any(String),
      border: expect.any(String),
      activeBackground: expect.any(String),
      activeText: expect.any(String)
    });
    expect(component.breadcrumb).toMatchObject({
      text: expect.any(String),
      currentText: expect.any(String),
      separator: expect.any(String)
    });
    expect(component.sideNav).toMatchObject({
      background: expect.any(String),
      itemText: expect.any(String),
      activeBackground: expect.any(String),
      activeText: expect.any(String)
    });
  });

  it("contains stable completion component tokens", () => {
    expect(component.link).toMatchObject({
      text: expect.any(String),
      hoverText: expect.any(String),
      disabledText: expect.any(String)
    });
    expect(component.alert).toMatchObject({
      background: expect.any(String),
      border: expect.any(String),
      infoBorder: expect.any(String),
      errorBorder: expect.any(String)
    });
    expect(component.menu).toMatchObject({
      background: expect.any(String),
      border: expect.any(String),
      itemHoverBackground: expect.any(String),
      dangerText: expect.any(String),
      dangerHoverBackground: expect.any(String)
    });
    expect(component.popover).toMatchObject({
      background: expect.any(String),
      border: expect.any(String),
      shadow: expect.any(String)
    });
    expect(component.drawer).toMatchObject({
      backdrop: expect.any(String),
      surface: expect.any(String),
      width: expect.any(String)
    });
    expect(component.emptyState).toMatchObject({
      background: expect.any(String),
      border: expect.any(String),
      titleText: expect.any(String)
    });
    expect(component.loadingState).toMatchObject({
      indicator: expect.any(String),
      track: expect.any(String),
      text: expect.any(String)
    });
  });

  it("defaults the icon tokens to the former hard-coded render", () => {
    // 2.25 = the former `strokeWidth` prop default of the four Icon components;
    // currentColor = the glyph keeps following its context's text colour.
    expect(component.icon).toEqual({ strokeWidth: "2.25", color: "currentColor" });
    const css = toCssVariables({ component }, ":root");
    expect(css).toContain("  --st-component-icon-strokeWidth: 2.25;\n");
    expect(css).toContain("  --st-component-icon-color: currentColor;\n");
  });

  it("lets a theme override the icon tokens through createComponent", () => {
    const themed = createComponent(semantic, {
      ...foundation,
      icon: { strokeWidth: "1.5", color: "var(--st-semantic-text-secondary)" }
    });
    expect(themed.icon).toEqual({ strokeWidth: "1.5", color: "var(--st-semantic-text-secondary)" });
    // A partial override keeps the default for the other leaf.
    expect(createComponent(semantic, { ...foundation, icon: { strokeWidth: "2" } }).icon).toEqual({
      strokeWidth: "2",
      color: "currentColor"
    });
  });
});
