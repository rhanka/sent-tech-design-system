import postcss from "postcss";

const theme = '[data-st-theme="sent-tech"]';
const automatic = ':root:not([data-color-mode="light"])';
const explicit = ':root[data-color-mode="dark"]';

// Leave fallback chains intact if the generator emits a property more than once.
function uniqueProperties(rule) {
  const properties = new Map();
  for (const node of rule.nodes) {
    if (node.type === "decl" && node.prop.startsWith("--st-")) {
      properties.set(node.prop, properties.has(node.prop) ? undefined : node);
    }
  }
  return properties;
}

export function focusTheme(css) {
  const root = postcss.parse(css);
  const base = root.nodes.find(node => node.type === "rule" && node.selector === theme);
  if (!base) throw new Error("Missing Sent Tech base theme");
  const defaults = uniqueProperties(base);
  root.walkRules(rule => {
    if (rule.selector === automatic) {
      const media = rule.parent;
      if (media.type !== "atrule" || media.name !== "media" || media.params !== "(prefers-color-scheme: dark)") return;
      // The generator places color-scheme directly under @media. Lightning CSS
      // needs the declaration inside the rule it applies to.
      const scheme = media.nodes.find(node => node.type === "decl" && node.prop === "color-scheme");
      if (scheme) rule.prepend(scheme.remove());
    } else if (rule.selector !== explicit || rule.parent !== root) return;

    // Both dark selectors now match the same element as the base rule.
    rule.selector = rule.selector.replace(":root", theme);
    for (const [name, declaration] of uniqueProperties(rule)) {
      const original = defaults.get(name);
      if (declaration && original && declaration.value === original.value && declaration.important === original.important) {
        declaration.remove();
      }
    }
  });
  return root.toString();
}
