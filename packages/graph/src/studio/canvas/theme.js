import { cssColorToRgba } from "../../scene/index.js";

export function readTheme(root) {
  const css = getComputedStyle(root);
  const read = key => cssColorToRgba(css.getPropertyValue("--st-semantic-" + key)) ?? cssColorToRgba(css.color);
  const palette = Array.from({ length: 8 }, (_, i) => {
    const rgb = read("data-category" + (i + 1));
    return "#" + rgb.slice(0, 3).map(v => v.toString(16).padStart(2, "0")).join("");
  });
  return { palette, edgeColor: read("text-secondary"), focusColor: read("action-primary"),
    low: read("data-category2"), high: read("data-category5") };
}
