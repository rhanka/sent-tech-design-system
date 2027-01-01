import type { EntityRef, LayoutCell, LayoutGrid, LayoutPeripheralColumn } from "@sentropic/diagram-core";
import { seatShelves, type PackBox, type PackOrientation, type SeatedShelves } from "./pack.js";

// A frame with multiple cards needs both columns, even through nested frames.
export function spansPortraitRow(id: EntityRef, childrenOf: (id: EntityRef) => readonly EntityRef[]): boolean {
  const children = childrenOf(id);
  return children.length > 1 || (children.length === 1 && spansPortraitRow(children[0]!, childrenOf));
}

export function restackPortraitGrid(
  grid: LayoutGrid,
  order: () => readonly EntityRef[],
  spansRow: (id: EntityRef) => boolean,
): LayoutGrid {
  const bands = grid.transverse_bands;
  const loneCard = (band: LayoutGrid["transverse_bands"][number]) =>
    band.items.length === 1 && !spansRow(band.items[0]!);
  const splitPair = bands.slice(1).some((band, index) => loneCard(band) && loneCard(bands[index]!));
  if (Array.isArray(grid.stage_columns) && grid.stage_columns.length === 2 &&
      !splitPair && bands.every(band => band.items.length <= 2 && (band.items.length === 1 || !band.items.some(spansRow)))) {
    return grid;
  }

  const children = order();
  if (children.length === 0) return grid;
  const columns = ["phone-left", "phone-right"] as const;
  const restacked = [];
  const cells = {} as Record<EntityRef, LayoutCell>;
  for (let index = 0; index < children.length;) {
    const first = children[index]!;
    const span = spansRow(first);
    const next = children[index + 1];
    const items = !span && next !== undefined && !spansRow(next) ? [first, next] : [first];
    index += items.length;
    restacked.push({ id: `n${restacked.length}`, items });
    items.forEach((entity, seat) => {
      cells[entity] = { column: columns[seat]!, ...(span ? { to_column: columns[1] } : {}) };
    });
  }
  // Peripheral items restart at the top because the authored bands are replaced.
  const peripherals = grid.peripheral_columns?.map(({ from_band: _from, ...column }): LayoutPeripheralColumn => column);
  return {
    stage_columns: columns,
    transverse_bands: restacked,
    ...(peripherals === undefined ? {} : { peripheral_columns: peripherals }),
    cells,
  };
}

/** Pair adjacent portrait cards. An infinite gap gives a frame its own row. */
export function portraitRows(boxes: readonly PackBox[], gapOf: (index: number) => number): number[][] {
  const rows: number[][] = [];
  for (let index = 0; index < boxes.length; index += 1) {
    const next = boxes[index + 1];
    const gap = next === undefined ? Infinity : gapOf(index);
    if (next !== undefined && gap !== Infinity && boxes[index]!.width + gap + next.width <= Infinity) {
      rows.push([index, index + 1]);
      index += 1;
    } else {
      rows.push([index]);
    }
  }
  return rows;
}

export function seatPortraitShelves(
  boxes: readonly PackBox[],
  shelves: readonly (readonly number[])[],
  orientation: PackOrientation,
  alongGap: (shelf: number, slot: number) => number,
  acrossGap: (shelf: number) => number,
  alignSlots = false,
): SeatedShelves {
  const seated = seatShelves(boxes, shelves, orientation, alongGap, acrossGap, alignSlots);
  const positions = seated.positions.slice();
  const rows = orientation === "rows";
  const crossSize = (index: number) => rows ? boxes[index]!.height : boxes[index]!.width;
  for (const shelf of shelves) {
    const thickness = Math.max(0, ...shelf.map(crossSize));
    for (const index of shelf) {
      const { x, y } = positions[index]!;
      const offset = (thickness - crossSize(index)) / 2;
      positions[index] = rows ? { x, y: y + offset } : { x: x + offset, y };
    }
  }
  return { ...seated, positions };
}
