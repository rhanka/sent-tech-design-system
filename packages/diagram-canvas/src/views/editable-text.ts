import type { Shape } from "./model.js";
import type { ViewPlan } from "./scene.js";
import { textWidth, wrapText } from "./text.js";

/** Grow short card and zone names at fit scale when their existing box has
 * room. The drawing still has a single camera and a single coordinate space. */
export function fitEditableText(plan: ViewPlan, width: number, notation: string): ViewPlan {
  const floor = Math.ceil(12.2 / Math.min(width / plan.width, plan.maxDisplayScale));
  const boxes = new Map(plan.facts.boxes.map(box => [box.id, box]));
  const resize = (line: Shape, size: number, x: number, y: number, anchor = line.attrs["text-anchor"]): Shape =>
    ({ ...line, attrs: { ...line.attrs, "font-size": size, "text-anchor": anchor, x, y,
      ...(String(line.attrs.transform).startsWith("rotate(-90 ") && { transform: `rotate(-90 ${x} ${y})` }) } });
  const children = (plan.root.children ?? []).map(shape => {
    const card = boxes.get(String(shape.attrs["data-card"]));
    if (!card || !shape.children) return shape;
    const viewport = shape.children.find(child => child.tag === "svg");
    const face = viewport ?? shape;
    const parts = face.children ?? [];
    const names = parts.filter(child => child.attrs["data-slot"] === "title" && child.content);
    const type = parts.find(child => child.attrs["data-slot"] === "kicker" && child.content);
    const name = names[0];
    if (names.length !== 1 || !name?.content || parts.some(child => child.attrs["data-slot"] &&
        child !== name && child !== type && child.content)) return shape;
    const current = Number(name.attrs["font-size"]);
    if (floor <= current && (!type || floor <= Number(type.attrs["font-size"]))) return shape;
    const { width: w, height: h } = card.rect;
    const vertical = String(name.attrs.transform).startsWith("rotate(-90 ");
    const x = Number(name.attrs.x), y = Number(name.attrs.y);
    const middle = name.attrs["text-anchor"] === "middle";
    const side = card.headerSide === "left" && !vertical;
    const boundary = side ? parts.find(part => part.tag === "line" && part.attrs.x1 === part.attrs.x2) : undefined;
    const room = vertical ? h - 94 : (boundary ? Number(boundary.attrs.x1) : w) - 16;
    const textSize = (line: Shape, role: "title" | "kicker", available: number) => {
      const base = Number(line.attrs["font-size"]);
      return Math.max(base, Math.min(floor, Math.floor(available * base / textWidth(line.content!, role, base))));
    };
    const size = textSize(name, "title", room - (!middle && card.container ? x : 0));
    const glyph = (notation === "atlas" || notation === "simple") && parts.find(part => part.attrs["data-icon"]);
    const placement = glyph && /translate\([^ ]+ ([^)]+)\) scale\(([^)]+)\)/.exec(String(glyph.attrs.transform));
    const avatar = glyph && glyph.children?.find(part => part.tag === "circle");
    const iconBottom = placement ? Number(placement[1]) + 64 * Number(placement[2])
      : avatar ? Number(avatar.attrs.cy) + Number(avatar.attrs.r) + 1 : 0;
    const stackedIcon = glyph && (!card.container || side);
    const titleTop = stackedIcon ? iconBottom + size + 4 : size * .87 + 4;
    let title = resize(name, size, x, vertical ? y : Math.max(y, titleTop));
    let types: Shape[] = type ? [type] : [];
    let tab: Shape | undefined, nextTab: Shape | undefined;
    if (!card.container && !vertical) {
      const center = w / 2;
      const typeRoom = w - (notation === "archimate" ? 64 : 40);
      const typeCenter = notation === "archimate" ? center - 20 : center;
      const longest = type ? Math.max(...type.content!.split(/\s+/).map(word => textWidth(word, "kicker", floor))) : 0;
      const kickerSize = type ? Math.max(Number(type.attrs["font-size"]),
        Math.min(floor, Math.floor(h / 4), Math.floor(floor * typeRoom / longest))) : 0;
      const lines = type ? wrapText(type.content!, "kicker", kickerSize, typeRoom) : [];
      const heading = lines.length * kickerSize * 1.08;
      if (type && heading + size * 1.2 < h - 12) {
        types = lines.map((line, i) => ({ ...resize(type, kickerSize, typeCenter, kickerSize * (.88 + i * 1.08) + 5, "middle"), content: line }));
      }
      const bottom = h - size * .25 - 4;
      const baseline = Math.max(titleTop, Math.min(bottom, Math.max((h + size * .65) / 2, heading + size + 9)));
      title = resize(name, size, center, baseline, "middle");
    } else if (type && notation === "archimate" && !vertical && !side) {
      tab = parts.find(part => part.attrs["data-grouping-tab"] !== undefined);
      const nextSize = textSize(type, "kicker", w - 72);
      const top = nextSize * .88 + 4, bottom = top + size * 1.04;
      types = [resize(type, nextSize, Number(type.attrs.x), top)];
      title = resize(name, size, x, bottom);
      if (tab) nextTab = { ...tab, attrs: { ...tab.attrs,
        width: Math.max(Number(tab.attrs.width), textWidth(type.content!, "kicker", nextSize) * 1.1 + x + 16,
          textWidth(name.content, "title", size) + x + 16),
        height: Math.max(Number(tab.attrs.height), bottom + 8),
      } };
    }
    const next = { ...face, children: parts.flatMap(part => part === name ? [title] : part === type ? types : [part === tab ? nextTab! : part]) };
    return viewport ? { ...shape, children: shape.children.map(part => part === viewport ? next : part) } : next;
  });
  return { ...plan, root: { ...plan.root, children } };
}
