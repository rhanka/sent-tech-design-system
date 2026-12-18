import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileThemeWithModes, sentTechTheme } from "../src/index.ts";
import { canonical, digest, parseJson, readJson } from "./office-json.mjs";
import { makeRegistry, schemaFor, validator } from "./office-registry.mjs";
import { officeFace, officeRgb } from "./office-values.mjs";

const versions = {
  themes: readJson("package.json").version,
  tokens: readJson("../tokens/package.json").version
};
const stylesheets = Object.fromEntries(["sent-tech", "forge", "entropic"].map((theme) =>
  [theme, readFileSync(`css/${theme}.css`, "utf8")]
));
const registry = readJson("office/v1/registry.json");
const validate = validator(versions);
const sentTech = stylesheets["sent-tech"];
const buildWith = (css) => makeRegistry({ ...stylesheets, "sent-tech": css }, versions);
const ink = "--st-semantic-text-primary";
const lightInk = `${ink}: #0f172a;`;

describe("Office generation", () => {
  it("rebuilds from all three stylesheets independent of insertion order", () => {
    expect(readJson("schema/office-registry-1.json")).toEqual(schemaFor(versions));
    validate(registry);
    const expected = readFileSync("office/v1/registry.json", "utf8");
    expect(canonical(makeRegistry(stylesheets, versions))).toBe(expected);
    const reversed = Object.fromEntries(Object.entries(stylesheets).reverse());
    const generated = makeRegistry(reversed, { tokens: versions.tokens, themes: versions.themes });
    for (const { body } of generated) body.rgb = Object.fromEntries(Object.entries(body.rgb).reverse());
    expect(canonical(generated)).toBe(expected);
  });

  it("follows case-sensitive alias chains in the selected mode and only repins the affected profile", () => {
    const css = sentTech.replace(lightInk, `${ink}: var(--Alias);
      --Alias: var(--Ink);
      --Ink: #abc;
      --ink: #123;`);
    const expected = structuredClone(registry);
    const { pin, body } = expected.find(({ pin }) => pin.id === "sent-tech.light");
    body.rgb[ink] = "AABBCC";
    pin.contentDigest = digest(body);
    expect(buildWith(css)).toEqual(expected);
  });

  it("isolates a compiled theme override and validates a quoted multiword face", () => {
    const theme = structuredClone(sentTechTheme);
    // The built-ins share a font map across modes. Override only the light copy.
    theme.tokens.foundation.font = {
      ...theme.tokens.foundation.font, display: "system-ui, 'Source Sans 3', sans-serif"
    };
    const expected = structuredClone(registry);
    const { body, pin } = expected.find(({ pin }) => pin.id === "sent-tech.light");
    body.faces["--st-font-display"] = "Source Sans 3";
    pin.contentDigest = digest(body);
    const changed = buildWith(compileThemeWithModes(theme));
    validate(changed);
    expect(changed).toEqual(expected);
  });

  it.each([
    ["missing dark", sentTech.split("@media")[0]],
    ["missing explicit", sentTech.split(':root[data-color-mode="dark"]')[0]],
    ["partial dark", sentTech.replaceAll(ink, "--other").replace("--other", ink)],
    ["disagreement", sentTech.replace(/--st-semantic-text-primary: oklch\([^)]+\)/, ink + ": #fff")],
    ["duplicate", sentTech.replace(lightInk, lightInk + lightInk)],
    ["unresolved", sentTech.replace(lightInk, ink + ": var(--missing);")],
    ["fallback", sentTech.replace(lightInk, ink + ": var(--missing, #fff);")],
    ["cycle", sentTech.replace(lightInk, `${ink}: var(--a); --a: var(${ink});`)]
  ])("refuses %s", (_, css) => {
    expect(() => buildWith(css)).toThrow();
  });
});

describe("Office validation", () => {
  it.each([
    ["extra field", (b) => b.comment = "x"],
    ["missing role", (b) => delete b.colours.dk2],
    ["duplicate role reference", (b) => b.colours.dk2 = b.colours.dk1],
    ["wrong kind", (b) => b.layers.business = b.fonts.majorFont],
    ["unbound RGB", (b) => b.rgb["--unused"] = "ABCDEF"],
    ["missing face", (b) => delete b.faces[b.fonts.majorFont]],
    ["stack", (b) => b.faces[b.fonts.minorFont] = "Inter, Arial"],
    ["generic", (b) => b.faces[b.fonts.majorFont] = "sans-serif"],
    ["wrong case", (b) => b.rgb[ink] = "aabbcc"],
    ["wrong source", (b) => b.source.mode = "light"],
    ["stale Tokens", (b) => b.source.tokens = "0.1.0"],
    ["stale Themes", (b) => b.source.themes = "0.1.0"],
    ["notation substitution", (b) => b.notationPin.contentDigest = "0".repeat(64)]
  ])("refuses %s even after rehashing", (_, mutate) => {
    const copy = structuredClone(registry);
    mutate(copy[0].body);
    copy[0].pin.contentDigest = digest(copy[0].body);
    expect(() => validate(copy)).toThrow();
  });

  it.each([
    ["pin substitution", (r) => r[0].pin = r[1].pin],
    ["changed paint", (r) => r[0].body.rgb[ink] = "ABCDEF"],
    ["duplicate id", (r) => r[1] = r[0]],
    ["missing mode", (r) => r.pop()],
    ["inherited", (r) => r[0].body.fonts = Object.create(r[0].body.fonts)],
    ["accessor", (r) => Object.defineProperty(r[0].body, "id", { get: () => "entropic.dark" })]
  ])("refuses %s", (_, mutate) => {
    const copy = structuredClone(registry);
    mutate(copy);
    expect(() => validate(copy)).toThrow();
  });

  it("rejects duplicate keys before parsing and refuses invalid canonical inputs", () => {
    expect(() => parseJson('{"id":1,"\\u0069d":2}')).toThrow(/Duplicate/);
    for (const value of [NaN, Infinity, "\ud800", { invalid: undefined }, Array(1)]) {
      expect(() => canonical(value)).toThrow();
    }
  });
});

describe("Office numeric and family conversion", () => {
  it.each([
    ["#abc", "AABBCC"], ["#abcf", "AABBCC"], ["#123456ff", "123456"],
    ["rgb(255, 0, 127.5)", "FF0080"], ["rgb(50% 100% 0% / 1)", "80FF00"],
    ["hsl(-120deg 100% 50%)", "0000FF"], ["hsl(0, 0%, 50%)", "808080"],
    ["oklch(50% 0.134 242.749)", "0069A8"], ["oklch(32% 0.11 242)", "003665"]
  ])("converts %s", (paint, hex) => expect(officeRgb(paint)).toBe(hex));

  it.each(["#abc0", "#000000fe", "rgb(1 2 3 / .9)", "rgb(1, 2 3)", "hsl(1 2 3)",
    "currentColor", "transparent", "color-mix(in srgb, red, blue)", "linear-gradient(red, blue)",
    "oklch(50% none 30)", "oklch(50% 0.11 30 / 20%)"
  ])("refuses %s", (paint) => expect(() => officeRgb(paint)).toThrow());

  it("takes the first concrete family, preserving spelling and internal spaces", () => {
    expect(officeFace(`system-ui, -apple-system, BlinkMacSystemFont, ' Source  Sans 3 ', Inter`))
      .toBe("Source  Sans 3");
    expect(officeFace('"Open Sans", sans-serif')).toBe("Open Sans");
  });

  it.each(["", "system-ui, sans-serif", "Inter,", "'a,b'", "''", "var(--font)",
    "inherit", "a\nb", "Inter, 'unfinished"
  ])("refuses stack %s", (stack) => expect(() => officeFace(stack)).toThrow());
});
