import { archimateMarkerLabel, archimateMarkerNames } from "./archimate-types.js";
import type { LegendItem, Shape } from "./model.js";
import { TEXT, typeGlyph } from "./notations/shared.js";
import { group, guideShape, textShape } from "./shapes.js";
import { textWidth, wrapText } from "./text.js";

/** Lay out the shared legend in output pixels, independently of the camera. */
export function typeKeyLegend(
  types: ReadonlySet<string>, colours: readonly LegendItem[], title: string, width: number, locale?: string,
): Shape {
  const font = 16, inset = 12, leading = 22, markWidth = 34;
  const children = [textShape(title, { x: inset, y: 22, "font-weight": 600 })];
  let x = inset, y = 34, rowHeight = 0;
  function add(label: string, paint: (label: string) => readonly Shape[], name?: string) {
    const lines = wrapText(label, "body", font, width - 2 * inset - markWidth);
    const itemWidth = Math.ceil(Math.max(...lines.map(line => textWidth(line, "body", font)))) + markWidth + 12;
    if (x > inset && x + itemWidth > width) {
      x = inset;
      y += rowHeight;
      rowHeight = 0;
    }
    children.push(group({ transform: `translate(${x} ${y})`, "data-type-key-entry": name }, [
      ...paint(lines[0]!),
      ...lines.slice(1).map((line, i) => textShape(line, { x: markWidth, y: 19 + (i + 1) * leading })),
    ]));
    x += itemWidth;
    rowHeight = Math.max(rowHeight, lines.length * leading + 8);
  }
  for (const name of archimateMarkerNames) {
    if (!types.has(name)) continue;
    add(archimateMarkerLabel(name, locale), label => [
      typeGlyph(name, 1, 2, 20)!, textShape(label, { x: markWidth, y: 19 }),
    ], name);
  }
  if (colours.length) {
    x = inset;
    y += rowHeight;
    rowHeight = 0;
    for (const item of colours) add(item.label, label => {
      const swatch = guideShape({ role: "legend", at: { x: 0, y: 12 }, items: [{ ...item, label }] });
      return [{ ...swatch, attrs: { ...swatch.attrs, "font-size": font } }];
    });
  }
  const height = y + rowHeight + 4;
  return { tag: "svg", attrs: {
    width, height, viewBox: `0 0 ${width} ${height}`, "aria-label": title,
    "font-size": font, "font-family": "var(--st-font-sans, system-ui, sans-serif)", fill: TEXT,
    "data-type-key": "",
  }, children };
}
