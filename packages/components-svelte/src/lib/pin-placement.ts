// Shared pin placement (direct overlay and virtual frame): a pin sits just
// outside its anchor box when the container has room, otherwise in the
// corner below the box — always fully inside the container, never cut by
// the frame/page edge and never centred on the anchor text.

export const PIN_GAP_PX = 4;
// Kept on every side so the active ring (4px), the active focus outline
// (7px out), the cluster sheet (4.5px, 7.5px when active) and the resolved
// badge overflow are never clipped by the frame edge.
export const PIN_CORNER_INSET_PX = 8;
export const PIN_SLOT_HEIGHT_PX = 28;
/** Slot side on coarse pointers: the drawn pin keeps its size, its target grows. */
export const PIN_TOUCH_SLOT_PX = 44;

/** Conservative drawn-pin width: glyph + optional count, plus badge overflow. */
export function estimatePinWidth(count: number, isCluster: boolean): number {
  const digits = String(Math.max(1, count)).length;
  const content = count > 1 ? 32 + 7 * digits : 29;
  return content + (isCluster ? 4 : 0) + 6;
}

export interface PinPlacementSourceBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PinPlacementBox {
  left: number;
  top: number;
  width: number;
  placement: "outside" | "corner";
}

export function layoutPinBox(
  box: PinPlacementSourceBox,
  count: number,
  isCluster: boolean,
  container: { width: number; height: number },
  slotHeight: number = PIN_SLOT_HEIGHT_PX,
): PinPlacementBox {
  const drawnWidth = estimatePinWidth(count, isCluster);
  const width = slotHeight > PIN_SLOT_HEIGHT_PX ? Math.max(drawnWidth, slotHeight) : drawnWidth;
  const right = box.left + box.width;
  // The drawn pin is centred in its slot and starts a quarter of its height above the block.
  const lift = Math.floor(PIN_SLOT_HEIGHT_PX / 4) + (slotHeight - PIN_SLOT_HEIGHT_PX) / 2;
  if (container.width <= 0) {
    return {
      left: right,
      top: Math.max(PIN_CORNER_INSET_PX, box.top - lift),
      width,
      placement: "outside",
    };
  }
  if (right + PIN_GAP_PX + width + PIN_CORNER_INSET_PX <= container.width) {
    let top = Math.max(PIN_CORNER_INSET_PX, box.top - lift);
    if (container.height > 0) {
      top = Math.min(top, Math.max(0, container.height - slotHeight - PIN_CORNER_INSET_PX));
    }
    return { left: right + PIN_GAP_PX, top, width, placement: "outside" };
  }
  const left = Math.max(0, container.width - width - PIN_CORNER_INSET_PX);
  const below = box.top + box.height + 2;
  const above = box.top - slotHeight - 2;
  let top = below;
  if (container.height > 0 && top + slotHeight > container.height && above >= 0) {
    top = above;
  }
  if (container.height > 0) {
    top = Math.min(
      Math.max(0, container.height - slotHeight - PIN_CORNER_INSET_PX),
      Math.max(PIN_CORNER_INSET_PX, top),
    );
  } else {
    top = Math.max(PIN_CORNER_INSET_PX, top);
  }
  return { left, top, width, placement: "corner" };
}

export interface PinRect {
  left: number;
  top: number;
  width: number;
}

/**
 * Deterministic de-overlap, in place: in (top, left) order, a pin that would
 * land on an earlier pin drops to just below that pin (kept inside the
 * container), then moves one pin-width left, until it is clear or the
 * container is full. Movement is monotonic, so this terminates without any
 * layout reads, and a pin never travels farther than the overlap forces.
 */
export function spreadPins(
  rects: PinRect[],
  container: { width: number; height: number },
  slotHeight: number = PIN_SLOT_HEIGHT_PX,
): void {
  const maxTop =
    container.height > 0
      ? Math.max(0, container.height - slotHeight - PIN_CORNER_INSET_PX)
      : Number.POSITIVE_INFINITY;
  const placed: PinRect[] = [];
  const sorted = [...rects].sort((a, b) => a.top - b.top || a.left - b.left);
  for (const rect of sorted) {
    const overlaps = (): PinRect | undefined =>
      placed.find(
        (p) =>
          rect.left < p.left + p.width &&
          p.left < rect.left + rect.width &&
          rect.top < p.top + slotHeight &&
          p.top < rect.top + slotHeight,
      );
    let hit: PinRect | undefined;
    while ((hit = overlaps()) !== undefined) {
      if (hit.top + slotHeight <= maxTop) {
        rect.top = hit.top + slotHeight;
      } else if (rect.left > PIN_CORNER_INSET_PX) {
        rect.left = Math.max(PIN_CORNER_INSET_PX, rect.left - rect.width - PIN_GAP_PX);
      } else {
        break;
      }
    }
    placed.push(rect);
  }
}
