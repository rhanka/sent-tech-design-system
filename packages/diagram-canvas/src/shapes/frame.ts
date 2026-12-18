import { isFiniteRect, rectContainsRect } from "../geometry.js";
import type { Rect, Vec2 } from "../transform.js";
import { check } from "./check.js";
import { rules, type Side } from "./contract.js";

const { grid, padding } = rules;

export function outward(bounds: Rect): Rect {
  const { x, y, width, height } = bounds;
  check(isFiniteRect(bounds) && width > 0 && height > 0 && x + width > x && y + height > y &&
    [x, y, x + width, y + height].every(n => Math.abs(n * grid * 2) < Number.MAX_SAFE_INTEGER),
  "shapes.body.contentBounds", "Unsafe scene bounds");
  const left = Math.floor(x * grid) / grid;
  const top = Math.floor(y * grid) / grid;
  return { x: left, y: top, width: Math.ceil((x + width) * grid) / grid - left,
    height: Math.ceil((y + height) * grid) / grid - top };
}

/** Pure scene-unit fit. Only the deck writer can place this in an EMU slot. */
export function slideFrame16x9(content: Rect): Rect {
  const b = outward(content);
  const n = Math.ceil(grid * Math.max((b.width + 2 * padding) / 16, (b.height + 2 * padding) / 9));
  const width = 16 * n / grid;
  const height = 9 * n / grid;
  const scene = { x: b.x + (b.width - width) / 2, y: b.y + (b.height - height) / 2, width, height };
  check(Number.isSafeInteger(16 * n) && 9 * width === 16 * height &&
    [scene.x, scene.y, scene.x + width, scene.y + height].every(v => Number.isSafeInteger(v * grid * 2)) &&
    rectContainsRect(scene, { x: b.x - padding, y: b.y - padding, width: b.width + 2 * padding, height: b.height + 2 * padding }),
  "shapes.body.placement.scene", "Unsafe slide frame");
  return scene;
}

export function dock(box: Rect, point: Vec2, path: string, evidence?: Side): Side {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const hits: Side[] = [];
  if (point.x >= box.x && point.x <= right) {
    if (point.y === box.y) hits.push("top");
    if (point.y === bottom) hits.push("bottom");
  }
  if (point.y >= box.y && point.y <= bottom) {
    if (point.x === box.x) hits.push("left");
    if (point.x === right) hits.push("right");
  }
  check(evidence === undefined ? hits.length === 1 : hits.includes(evidence), path, "Ambiguous or inconsistent dock");
  return evidence ?? hits[0]!;
}
