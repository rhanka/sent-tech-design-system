// Shared pin placement (direct overlay and virtual frame): a pin sits just
// outside its anchor box when the container has room, otherwise in the
// corner below the box — always fully inside the container, never cut by
// the frame/page edge and never centred on the anchor text.

export const PIN_GAP_PX = 4;
export const PIN_CORNER_INSET_PX = 2;
export const PIN_SLOT_HEIGHT_PX = 28;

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
): PinPlacementBox {
  const width = estimatePinWidth(count, isCluster);
  const right = box.left + box.width;
  if (container.width <= 0) {
    return { left: right, top: box.top, width, placement: "outside" };
  }
  if (right + PIN_GAP_PX + width <= container.width) {
    return { left: right + PIN_GAP_PX, top: box.top, width, placement: "outside" };
  }
  const left = Math.max(0, container.width - width - PIN_CORNER_INSET_PX);
  const below = box.top + box.height + 2;
  const above = box.top - PIN_SLOT_HEIGHT_PX - 2;
  let top = below;
  if (container.height > 0 && top + PIN_SLOT_HEIGHT_PX > container.height && above >= 0) {
    top = above;
  }
  if (container.height > 0) {
    top = Math.min(Math.max(0, container.height - PIN_SLOT_HEIGHT_PX), Math.max(0, top));
  } else {
    top = Math.max(0, top);
  }
  return { left, top, width, placement: "corner" };
}
