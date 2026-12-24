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
 * `controls` is a box that holds the bottom of the container, such as the
 * buttons of the layer: the pins of its columns stay clear above it.
 */
export function spreadPins(
  rects: PinRect[],
  container: { width: number; height: number },
  slotHeight: number = PIN_SLOT_HEIGHT_PX,
  controls: PinRect | null = null,
): void {
  const bottom =
    container.height > 0
      ? Math.max(0, container.height - slotHeight - PIN_CORNER_INSET_PX)
      : Number.POSITIVE_INFINITY;
  const maxTop = (rect: PinRect): number =>
    controls !== null &&
    rect.left < controls.left + controls.width &&
    controls.left < rect.left + rect.width
      ? Math.max(0, Math.min(bottom, controls.top - slotHeight - PIN_CORNER_INSET_PX - PIN_GAP_PX))
      : bottom;
  if (controls !== null) {
    for (const rect of rects) rect.top = Math.min(rect.top, maxTop(rect));
  }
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
      if (hit.top + slotHeight <= maxTop(rect)) {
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

// Floating surface placement (composer, thread, clustered threads): one surface
// at a time, beside its anchor, always inside the available area.

export const SURFACE_INSET_PX = 8;
export const SURFACE_GAP_PX = 8;
export const SURFACE_WIDTH_PX = 360;
/**
 * Least width beside the anchor: a page column centred in a common desktop
 * window leaves about 300px, and a thread reads better there than over the text.
 */
export const SURFACE_BESIDE_MIN_PX = 280;
/** Height a side must offer; a taller surface scrolls inside itself. */
export const SURFACE_REQUIRED_HEIGHT_PX = 240;
/** Under this width the surface takes the whole width of the area. */
export const SURFACE_BAND_BELOW_PX = 480;
export const SURFACE_MIN_AREA_PX = { width: 240, height: 160 } as const;

export type SurfaceSide = "below" | "above" | "right" | "over";

/** Edges in frame pixels. */
export interface SurfaceArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SurfacePlacement {
  side: SurfaceSide;
  /** Distance from each edge of the frame to the slot of the surface. */
  insets: SurfaceArea;
  align: "start" | "end";
  band: boolean;
}

export function isSurfaceAreaUsable(area: SurfaceArea | null): area is SurfaceArea {
  return (
    area !== null &&
    area.right - area.left >= SURFACE_MIN_AREA_PX.width &&
    area.bottom - area.top >= SURFACE_MIN_AREA_PX.height
  );
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/**
 * Slot of the surface: the first side that fits, or the side it already has
 * while that one still fits. `naturalHeight` is 0 before the first measure.
 */
export function placeSurface(
  anchor: PinPlacementSourceBox | null,
  area: SurfaceArea,
  frame: { width: number; height: number },
  kind: "composer" | "thread",
  naturalHeight = 0,
  current: SurfaceSide | null = null,
): SurfacePlacement {
  const areaWidth = area.right - area.left;
  const band = areaWidth < SURFACE_BAND_BELOW_PX;
  const width = band ? areaWidth : Math.min(SURFACE_WIDTH_PX, areaWidth);
  const required = Math.min(naturalHeight || SURFACE_REQUIRED_HEIGHT_PX, SURFACE_REQUIRED_HEIGHT_PX);
  const slots: Partial<Record<SurfaceSide, SurfaceArea>> = {};
  if (anchor !== null) {
    const beside = anchor.left + anchor.width + SURFACE_GAP_PX;
    const under = Math.max(area.top, anchor.top + anchor.height + SURFACE_GAP_PX);
    const over = Math.min(area.bottom, anchor.top - SURFACE_GAP_PX);
    const left = clamp(anchor.left, area.left, area.right - width);
    if (area.bottom - under >= required) slots.below = { ...area, left, top: under };
    if (over - area.top >= required) slots.above = { ...area, left, bottom: over };
    const start = Math.max(area.left, beside);
    if (!band && area.right - start >= SURFACE_BESIDE_MIN_PX && area.bottom - area.top >= required) {
      slots.right = { ...area, left: start, top: clamp(anchor.top, area.top, area.bottom - required) };
    }
  }
  const order: SurfaceSide[] =
    kind === "composer" ? ["below", "above", "right"] : ["right", "below", "above"];
  const kept = current !== null && slots[current] !== undefined ? current : null;
  const side = kept ?? order.find((candidate) => slots[candidate] !== undefined) ?? "over";
  const slot = slots[side] ?? {
    ...area,
    left: clamp(anchor?.left ?? area.left, area.left, area.right - width),
  };
  return {
    side,
    insets: {
      left: Math.round(slot.left),
      top: Math.round(slot.top),
      right: Math.round(frame.width - slot.right),
      bottom: Math.round(frame.height - slot.bottom),
    },
    align: side === "above" || side === "over" ? "end" : "start",
    band,
  };
}
