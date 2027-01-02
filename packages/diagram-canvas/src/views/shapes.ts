import { FOLD_TOGGLE_MINUS_PATH, FOLD_TOGGLE_PLUS_PATH } from "../presentation/foldToggle.js";
import { haloWidth } from "./fileLabel.js";
import type { Attrs, CardPlan, Guide, LabelStyle, Rect, Shape, TextLine, Toggle } from "./model.js";
import { drawArrow, path, rect, toneInk, RAISED, SUBTLE, BORDER, TEXT, TEXT_MUTED, HAIRLINE } from "./notations/shared.js";

export const group = (attrs: Attrs, children: readonly Shape[]): Shape => ({ tag: "g", attrs, children });
export const textShape = (content: string, attrs: Attrs): Shape => ({ tag: "text", attrs, content });
const circle = (cx: number, cy: number, r: number, attrs: Attrs): Shape => ({ tag: "circle", attrs: { cx, cy, r, ...attrs } });
const translate = (x: number, y: number) => `translate(${x} ${y})`;

function lineShape(line: TextLine): Shape {
  return textShape(line.text, {
    "data-slot": line.slot, x: line.x, y: line.y, "text-anchor": line.anchor ?? "start", "font-size": line.size,
    "font-weight": line.weight, "letter-spacing": line.spacing, fill: line.fill, "fill-opacity": line.opacity,
    transform: line.shift ? translate(line.shift.x, line.shift.y) : line.rotate === undefined ? undefined : `rotate(${line.rotate} ${line.x} ${line.y})`,
    style: line.upper ? "text-transform:uppercase" : undefined,
  });
}

function toggleShape({ x, y, size, ink, kind }: NonNullable<CardPlan["toggle"]>, { collapsed, label }: Toggle): Shape {
  const c = size / 2, arm = size * 0.27, marker = kind === "marker";
  return group({
    class: "st-diagramCard-toggle", "data-toggle": "true", "data-collapsed": String(collapsed), role: "button",
    ...(marker ? {} : { "data-fold-button": "" }),
    tabindex: 0, "aria-expanded": String(!collapsed), "aria-label": label, transform: translate(x, y),
    color: ink ?? "var(--st-component-iconButton-text, var(--st-semantic-text-primary))",
  }, [
    { tag: "title", attrs: {}, content: label },
    marker ? rect(0, 0, size, size, { fill: "transparent", stroke: "currentColor", "stroke-width": 2.4 })
      : rect(c - 12, c - 12, 24, 24, { rx: 4, fill: "transparent" }),
    marker ? path(`M${c - arm} ${c}H${c + arm}${collapsed ? `M${c} ${c - arm}V${c + arm}` : ""}`, { stroke: "currentColor", "stroke-width": 2.6, fill: "none" })
      : group({ transform: translate(c - 12, c - 12), fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" },
        [path(FOLD_TOGGLE_MINUS_PATH), ...(collapsed ? [path(FOLD_TOGGLE_PLUS_PATH)] : [])]),
    { tag: "rect", attrs: { class: "hit", x: c, y: c, ...(marker ? {} : { width: 44, height: 44, fill: "transparent" }) } },
  ]);
}

function localIds(shape: Shape, prefix: string): Shape {
  const attrs = Object.fromEntries(Object.entries(shape.attrs).map(([key, value]) => [key,
    typeof value === "string" && value.startsWith("url(#") ? value.replace("url(#", () => "url(#" + prefix) : value]));
  return { ...shape, attrs, ...(shape.children && { children: shape.children.map(child => localIds(child, prefix)) }) };
}

export function cardShape(plan: CardPlan, box: Rect, id: string, prefix: string, toggle?: Toggle): Shape {
  const defs: Shape[] = (plan.gradients ?? []).map(g => ({
    tag: "linearGradient", attrs: { id: prefix + g.id },
    children: [g.from, g.to].map((color, offset) => ({ tag: "stop", attrs: { offset, "stop-color": color } })),
  }));
  const control = toggle && plan.toggle && toggleShape(plan.toggle, toggle);
  const foldButton = plan.toggle?.kind === "button";
  const body = [
    ...plan.shapes, ...(control && foldButton ? [control] : []), ...(plan.glyph ? [plan.glyph] : []),
    ...plan.text.map(lineShape), ...plan.rules, ...(control && !foldButton ? [control] : []),
  ];
  const children = defs.length ? body.map(s => localIds(s, prefix)) : body;
  return group({
    "data-card": id, "data-container": toggle && (toggle.collapsed ? "folded" : "open"),
    transform: translate(box.x, box.y), "font-family": plan.font,
  }, [
    ...(defs.length ? [{ tag: "defs" as const, attrs: {}, children: defs }] : []),
    ...(plan.clip ? [{ tag: "svg" as const, attrs: { width: plan.width, height: plan.height, viewBox: `0 0 ${plan.width} ${plan.height}` }, children }] : children),
  ]);
}

export function labelShape(id: string, box: Rect, lines: readonly string[], style: LabelStyle, size: number, halo = false): Shape {
  const line = Math.round(22 * size / 18), first = (box.height - lines.length * line) / 2 + 16 * size / 18;
  return group({ "data-label": id, transform: translate(box.x, box.y), "font-size": size, fill: style.ink,
    ...(halo && { stroke: style.surface, "stroke-width": haloWidth(size), "stroke-linejoin": "round", "paint-order": "stroke fill" }),
  }, [
    ...(halo ? [] : [rect(0, 0, box.width, box.height, { rx: lines.length > 1 ? 10 : box.height / 2, fill: style.surface, stroke: style.border, "stroke-width": style.borderWidth })]),
    ...lines.map((text, i) => textShape(text, { x: box.width / 2, y: first + i * line, "text-anchor": "middle" })),
  ]);
}

export function guideShape(guide: Guide): Shape {
  const hook = { "data-guide": guide.role };
  switch (guide.role) {
    case "lifeline": case "axis": case "tick": case "grid": case "stem":
      return path(`M${guide.from.x} ${guide.from.y}L${guide.to.x} ${guide.to.y}`, {
        ...hook, stroke: guide.role === "stem" ? TEXT : guide.role === "grid" ? HAIRLINE : BORDER,
        "stroke-width": guide.role === "stem" ? 3.5 : guide.role === "axis" || guide.role === "tick" ? 2.5 : 2,
        "stroke-dasharray": guide.role === "lifeline" ? "8 7" : guide.role === "grid" ? "4 8" : undefined, fill: "none",
      });
    case "arrow": {
      const arrow = drawArrow({ link: { id: "", from: "", to: "", type: "" }, points: [guide.from, guide.to] }, { stroke: TEXT, width: 3.5, radius: 0, end: "arrow" });
      return group(hook, [...arrow.shaft, ...arrow.heads]);
    }
    case "dot": return circle(guide.at.x, guide.at.y, 11, { ...hook, fill: toneInk(guide.tone) ?? TEXT, stroke: RAISED, "stroke-width": 4 });
    case "initial": return circle(guide.at.x, guide.at.y, 16, { ...hook, fill: TEXT });
    case "final": return group(hook, [circle(guide.at.x, guide.at.y, 19, { fill: RAISED, stroke: TEXT, "stroke-width": 3 }), circle(guide.at.x, guide.at.y, 11, { fill: TEXT })]);
    case "activation": return { tag: "rect", attrs: { ...hook, ...guide.rect, rx: 3, fill: SUBTLE, stroke: TEXT, "stroke-width": 2 } };
    case "band": return { tag: "rect", attrs: { ...hook, ...guide.rect, fill: SUBTLE } };
    case "phase": return group(hook, [
      { tag: "rect", attrs: { ...guide.rect, rx: 12, fill: "none", stroke: BORDER, "stroke-width": 2, "stroke-dasharray": "10 7" } },
      textShape(guide.label ?? "", { x: guide.rect.x + 16, y: guide.rect.y + 27, "font-size": 20, "font-weight": 600, fill: TEXT_MUTED }),
    ]);
    case "legend": {
      let x = guide.at.x;
      return group({ ...hook, "font-size": 20, fill: TEXT_MUTED }, guide.items.flatMap(item => {
        const at = x, color = toneInk(item.tone) ?? TEXT;
        x += 68 + item.label.length * 10.6;
        const mark = item.line === undefined
          ? rect(at, guide.at.y - 9, 22, 18, { rx: 4, fill: item.fill ?? `color-mix(in srgb, ${color} 18%, ${RAISED})`, stroke: item.stroke ?? color, "stroke-width": 2.5 })
          : path(`M${at} ${guide.at.y}h26`, { stroke: color, "stroke-width": 3.5, "stroke-dasharray": item.line === "dashed" ? "8 6" : undefined });
        return [mark, textShape(item.label, { x: at + 34, y: guide.at.y + 7 })];
      }));
    }
    case "text": return textShape(guide.text, { ...hook, ...guide.at, "text-anchor": guide.anchor, "font-size": guide.size, "font-weight": guide.strong ? 700 : 400, fill: guide.muted ? TEXT_MUTED : TEXT });
  }
}
