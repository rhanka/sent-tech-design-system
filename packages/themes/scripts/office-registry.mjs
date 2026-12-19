import assert from "node:assert/strict";
import postcss from "postcss";
import Ajv2020 from "ajv/dist/2020.js";
import { canonical, digest } from "./office-json.mjs";
import { isOfficeFace, officeFace, officeRgb } from "./office-values.mjs";

const notationPin = {
  id: "diagram-notation",
  version: "2",
  contentDigest: "d8ea985f358cbbc74f8017af478a8c55310f3b9b3a737ecdcfde638b268b1483"
};
const version = "1.0.2";
const themes = ["entropic", "forge", "sent-tech"];
const modes = ["dark", "light"];
const ids = themes.flatMap((theme) => modes.map((mode) => `${theme}.${mode}`)).sort();
const colours = {
  dk1: "--st-semantic-text-primary",
  lt1: "--st-semantic-surface-default",
  dk2: "--st-semantic-text-secondary",
  lt2: "--st-semantic-surface-subtle",
  accent1: "--st-semantic-data-category1",
  accent2: "--st-semantic-data-category2",
  accent3: "--st-semantic-data-category3",
  accent4: "--st-semantic-data-category4",
  accent5: "--st-semantic-data-category5",
  accent6: "--st-semantic-data-category6",
  hlink: "--st-semantic-text-link",
  folHlink: "--st-semantic-action-primaryHover"
};
const layers = Object.fromEntries([
  "business", "application", "technology", "physical", "motivation", "strategy",
  "implementation", "grouping", "location", "junction"
].map((layer) => [layer, `--st-component-diagramArchimate-${layer}Fill`]));
const fonts = { majorFont: "--st-font-display", minorFont: "--st-font-sans" };
const rgbIds = [...Object.values(colours), ...Object.values(layers)];
const faceIds = Object.values(fonts);
const allIds = [...rgbIds, ...faceIds];
assert.equal(new Set(allIds).size, 24);

function record(properties) {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

const identity = { id: { enum: ids }, version: { const: version } };
const rgb = { type: "string", pattern: "^[0-9A-F]{6}$" };
const face = { type: "string", minLength: 1, pattern: "^[^,\\x00-\\x1f\\x7f-\\x9f]+$" };

export function schemaFor(versions) {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Office theme registry v1",
    type: "array",
    minItems: ids.length,
    maxItems: ids.length,
    uniqueItems: true,
    items: record({
      pin: record({ ...identity, contentDigest: { type: "string", pattern: "^[0-9a-f]{64}$" } }),
      body: record({
        ...identity,
        source: record({
          theme: { enum: themes }, mode: { enum: modes },
          themes: { const: versions.themes }, tokens: { const: versions.tokens }
        }),
        notationPin: { const: notationPin },
        colours: { const: colours },
        layers: { const: layers },
        fonts: { const: fonts },
        rgb: record(Object.fromEntries(rgbIds.map((id) => [id, rgb]))),
        faces: record(Object.fromEntries(faceIds.map((id) => [id, face])))
      })
    })
  };
}

function declarations(rule) {
  const values = new Map();
  rule.walkDecls((decl) => {
    if (!decl.prop.startsWith("--")) return;
    assert.equal(decl.parent, rule, "Nested declaration");
    assert(!values.has(decl.prop), `Duplicate declaration: ${decl.prop}`);
    values.set(decl.prop, decl.value.trim());
  });
  for (const id of allIds) assert(values.has(id), `Missing ${id} in ${rule.selector}`);
  return values;
}

function resolve(values, id) {
  const seen = new Set();
  while (true) {
    assert(!seen.has(id), `Cyclic reference: ${id}`);
    seen.add(id);
    const value = values.get(id);
    assert(value, `Missing value: ${id}`);
    const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
    if (!ref) return value;
    id = ref[1];
  }
}

function modeValues(theme, css) {
  const root = postcss.parse(css);
  const rules = root.nodes.filter((node) => node.type !== "comment");
  const [base, media, explicit] = rules;
  assert.equal(rules.length, 3, `Expected both modes for ${theme}`);
  assert.equal(base.selector, `[data-st-theme="${theme}"]`);
  assert.equal(media.name, "media");
  assert.equal(media.params, "(prefers-color-scheme: dark)");
  const auto = media.nodes.filter((node) => node.type === "rule");
  assert.equal(auto.length, 1);
  assert.equal(auto[0].selector, ':root:not([data-color-mode="light"])');
  assert.equal(explicit.selector, ':root[data-color-mode="dark"]');

  const light = declarations(base);
  const automatic = new Map([...light, ...declarations(auto[0])]);
  const dark = new Map([...light, ...declarations(explicit)]);
  for (const id of allIds) {
    assert.equal(automatic.get(id), dark.get(id), `Dark modes disagree: ${id}`);
    assert.equal(resolve(automatic, id), resolve(dark, id), `Dark references disagree: ${id}`);
  }
  return { light, dark };
}

export function makeRegistry(stylesheets, versions) {
  assert.deepEqual(Object.keys(stylesheets).sort(), themes);
  return themes.flatMap((theme) => {
    const values = modeValues(theme, stylesheets[theme]);
    return modes.map((mode) => {
      const id = `${theme}.${mode}`;
      const mapValues = (keys, convert) => Object.fromEntries(
        keys.map((key) => [key, convert(resolve(values[mode], key))])
      );
      const body = {
        id, version, source: { theme, mode, ...versions }, notationPin,
        colours, layers, fonts, rgb: mapValues(rgbIds, officeRgb), faces: mapValues(faceIds, officeFace)
      };
      return { pin: { id, version, contentDigest: digest(body) }, body };
    });
  }).sort((a, b) => a.body.id < b.body.id ? -1 : a.body.id > b.body.id ? 1 : 0);
}

export function validator(versions) {
  const validate = new Ajv2020({ ownProperties: true }).compile(schemaFor(versions));
  return (registry) => {
    canonical(registry); // Reject inherited fields and accessors before reading any values.
    if (!validate(registry)) throw new Error(JSON.stringify(validate.errors));
    registry.forEach(({ pin, body }, i) => {
      const { theme, mode } = body.source;
      assert.equal(body.id, ids[i]);
      assert.equal(body.id, `${theme}.${mode}`);
      assert.deepEqual(pin, { id: body.id, version, contentDigest: digest(body) });
      for (const name of Object.values(body.faces)) assert(isOfficeFace(name), "Invalid face");
    });
  };
}
