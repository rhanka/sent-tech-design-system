/**
 * Order of a sheet placed on a grid: which band stands over which, which group stands beside
 * which, which card takes which cell of its group.
 *
 * A host that fills its grid in the order of its data puts two related cards wherever that order
 * drops them. Every relation then travels the rows between its two ends, in the gaps between the
 * columns — and a sheet fitted to the width of a page has no room to give those gaps: twenty
 * relations past one row are twenty lines in a gap that holds three. No track allocation repairs
 * that; only the placement does.
 *
 * The channel demand of a placement is what its relations ask of the gaps: the relations that
 * pass each row (they need a track in a column gap beside it), squared because n lines in one gap
 * face each other n(n-1)/2 times, plus the length every relation travels. `orderSheetCells` lowers
 * it by moving what the host says may move, and nothing else:
 * - a band — the rows no group straddles — moves over or under another band;
 * - a group moves beside another group of its band;
 * - a card takes the cell of another card of its group.
 * Cards never leave their group, groups never leave their band, the cells of a group stay the
 * cells of that group: the sheet keeps its shape, its columns and its frames.
 *
 * A card the host pins (`pinned`) keeps its cell whatever moves round it: a band, a group or a
 * trade that would take it off that cell is not made, and the other cards are ordered round it.
 *
 * The search is a bounded descent: each move is kept only when it lowers the demand, so the
 * result is never worse than the placement it was given by this measure, and the same input gives
 * the same output whatever the order of its records. It orders, it does not route: the routes of
 * the ordered sheet are still `routeEdges`'.
 */

/** A cell of the host grid. */
export interface SheetCell {
  readonly col: number;
  readonly row: number;
}

/** The cells a group of cards spans: `cols` columns from `col`, `rows` rows from `row`. */
export interface SheetSpan extends SheetCell {
  readonly cols: number;
  readonly rows: number;
  /** True when the cards of the group keep the cells the host gave them in it (stages in time). */
  readonly fixed?: boolean;
}

export interface SheetOrderInput {
  /** The cell of every card, by id. */
  readonly cells: ReadonlyMap<string, SheetCell>;
  /**
   * The groups the host frames. A card belongs to the first outer group in reading order that
   * spans its cell; a card in no group stands alone. Without any group the whole grid is one
   * group: every card may take the cell of any other.
   */
  readonly groups?: readonly SheetSpan[];
  readonly relations: readonly { readonly source: string; readonly target: string }[];
  /**
   * What keeps the order the host gave it: the bands one over the other, the groups of a band
   * side by side, the cards inside their group.
   */
  readonly keep?: { readonly bands?: boolean; readonly groups?: boolean; readonly cards?: boolean };
  /**
   * The cards that keep the cell they were given (a cell somebody wrote): no move takes one off
   * it — not a trade with another card, not a move of its group or of its band. An id that is not
   * in `cells` is ignored.
   */
  readonly pinned?: Iterable<string>;
  /**
   * Weight of one crossing between two relations drawn straight from card to card, in the unit of
   * the demand (0 when absent: the demand alone orders the sheet).
   */
  readonly crossings?: number;
}

export interface SheetOrder {
  /** The cell of every card of the input, by id. */
  readonly cells: ReadonlyMap<string, SheetCell>;
  /** The span of every group of the input, at the same index. */
  readonly groups: readonly SheetSpan[];
  /** False when the placement is returned as it was given. */
  readonly moved: boolean;
  /** The channel demand of the placement as given and as returned, with the crossings `crossings` weighs. */
  readonly demand: { readonly before: number; readonly after: number };
}

/** Cost evaluations one sheet may spend: the descent stops there, on the best placement found. */
const ORDER_BUDGET = 400_000;
/** Pair comparisons available to score crossings. Dense sheets can afford fewer candidates. */
const CROSSING_PAIR_BUDGET = 4_000_000;
/** Full rounds of band, group and card moves. */
const ORDER_ROUNDS = 12;

interface ModelGroup {
  /** Index in the input groups, -1 for an implicit group (a card alone, or the whole grid). */
  readonly source: number;
  readonly col: number;
  readonly row: number;
  readonly cols: number;
  readonly rows: number;
  /** Cards in reading order, and the cell each one holds, from the origin of the group. */
  readonly cards: readonly number[];
  readonly slots: readonly (readonly [number, number])[];
  readonly free: boolean;
}

interface Band {
  readonly from: number;
  readonly rows: number;
  /** Model groups of the band, left to right. */
  readonly groups: readonly number[];
  /** True when the groups stand side by side: they may trade places. */
  readonly sideBySide: boolean;
  /** Column of the first group, and the empty columns after each place. */
  readonly start: number;
  readonly holes: readonly number[];
}

const byString = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

export function orderSheetCells(input: SheetOrderInput): SheetOrder {
  const ids = [...input.cells.keys()].sort(byString);
  const spans = input.groups ?? [];
  const same: SheetOrder = { cells: new Map(ids.map((id) => [id, input.cells.get(id)!])), groups: spans, moved: false, demand: { before: 0, after: 0 } };
  if (ids.length < 2) return same;
  const indexOf = new Map(ids.map((id, index) => [id, index]));
  const col0 = ids.map((id) => input.cells.get(id)!.col);
  const row0 = ids.map((id) => input.cells.get(id)!.row);
  const pinnedIds = new Set(input.pinned ?? []);
  const pinned = ids.map((id) => pinnedIds.has(id));
  const held = ids.map((_, card) => card).filter((card) => pinned[card] === true);

  // ---- groups: the outer ones hold the cards, the nested ones ride with them ---------------
  const holds = (outer: SheetSpan, inner: SheetSpan): boolean =>
    inner.col >= outer.col && inner.row >= outer.row && inner.col + inner.cols <= outer.col + outer.cols && inner.row + inner.rows <= outer.row + outer.rows;
  const sameSpan = (left: SheetSpan, right: SheetSpan): boolean => left.col === right.col && left.row === right.row && left.cols === right.cols && left.rows === right.rows;
  const orderedSpans = spans.map((_, index) => index).sort((left, right) => {
    const a = spans[left]!, b = spans[right]!;
    return a.row - b.row || a.col - b.col || b.rows - a.rows || b.cols - a.cols || Number(b.fixed === true) - Number(a.fixed === true) || left - right;
  });
  const rank = new Map(orderedSpans.map((index, position) => [index, position]));
  const parentOf = spans.map((span, index) => orderedSpans.find((at) => {
    const other = spans[at]!;
    return at !== index && holds(other, span) && (!sameSpan(other, span) || rank.get(at)! < rank.get(index)!);
  }) ?? -1);
  const outer = spans.map((_, index) => parentOf[index] === -1);
  const rootOf = (index: number): number => {
    let current = index;
    for (let guard = 0; guard < spans.length && parentOf[current]! >= 0; guard += 1) current = parentOf[current]!;
    return current;
  };
  const owner = ids.map((_, card) => orderedSpans.find((index) => {
    const span = spans[index]!;
    return outer[index] === true
      && col0[card]! >= span.col && col0[card]! < span.col + span.cols && row0[card]! >= span.row && row0[card]! < span.row + span.rows;
  }) ?? -1);
  const reading = (left: number, right: number): number => row0[left]! - row0[right]! || col0[left]! - col0[right]! || left - right;
  const model: ModelGroup[] = [];
  const build = (source: number, span: SheetSpan, cards: number[], free: boolean): void => {
    cards.sort(reading);
    // Two cards at least must be free to trade their cells.
    const tradable = cards.filter((card) => pinned[card] !== true).length > 1;
    model.push({ source, col: span.col, row: span.row, cols: span.cols, rows: span.rows, cards, slots: cards.map((card) => [col0[card]! - span.col, row0[card]! - span.row] as const), free: free && tradable });
  };
  if (spans.length === 0) {
    const left = Math.min(...col0), top = Math.min(...row0);
    build(-1, { col: left, row: top, cols: Math.max(...col0) - left + 1, rows: Math.max(...row0) - top + 1 }, ids.map((_, card) => card), input.keep?.cards !== true);
  } else {
    orderedSpans.forEach((index) => {
      if (outer[index] !== true) return;
      const cards = ids.map((_, card) => card).filter((card) => owner[card] === index);
      // A group that frames other groups moves as one block: its cards keep their cells in it.
      const nests = parentOf.some((parent) => parent === index);
      const span = spans[index]!;
      build(index, span, cards, input.keep?.cards !== true && !nests && span.fixed !== true);
    });
    ids.forEach((_, card) => {
      if (owner[card] === -1) build(-1, { col: col0[card]!, row: row0[card]!, cols: 1, rows: 1 }, [card], false);
    });
  }

  // ---- bands: the rows no group straddles -------------------------------------------------
  const top = Math.min(...model.map((group) => group.row));
  const bottom = Math.max(...model.map((group) => group.row + group.rows - 1));
  const straddled = new Set<number>();
  for (const group of model) for (let row = group.row; row < group.row + group.rows - 1; row += 1) straddled.add(row);
  const bands: Band[] = [];
  for (let from = top, row = top; row <= bottom; row += 1) {
    if (straddled.has(row)) continue;
    const members = model.map((_, index) => index).filter((index) => model[index]!.row >= from && model[index]!.row <= row)
      .sort((left, right) => model[left]!.col - model[right]!.col || model[left]!.row - model[right]!.row || left - right);
    const sideBySide = members.every((member, at) => at === 0 || model[member]!.col >= model[members[at - 1]!]!.col + model[members[at - 1]!]!.cols);
    bands.push({
      from, rows: row - from + 1, groups: members, sideBySide,
      start: members.length === 0 ? 0 : model[members[0]!]!.col,
      holes: members.map((member, at) => (at + 1 < members.length && sideBySide ? model[members[at + 1]!]!.col - model[member]!.col - model[member]!.cols : 0)),
    });
    from = row + 1;
  }

  // ---- relations ---------------------------------------------------------------------------
  const ends: (readonly [number, number])[] = [];
  for (const relation of input.relations) {
    const source = indexOf.get(relation.source), target = indexOf.get(relation.target);
    if (source !== undefined && target !== undefined && source !== target) ends.push([source, target]);
  }
  ends.sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  if (ends.length === 0) return same;

  // ---- a placement and its demand -----------------------------------------------------------
  interface State {
    readonly bands: readonly number[];
    readonly groups: readonly (readonly number[])[];
    readonly cards: readonly (readonly number[])[];
  }
  const col = new Int32Array(ids.length);
  const row = new Int32Array(ids.length);
  const originCol = new Int32Array(model.length);
  const originRow = new Int32Array(model.length);
  const realize = (state: State): void => {
    let at = top;
    for (const index of state.bands) {
      const band = bands[index]!;
      let next = band.start;
      state.groups[index]!.forEach((member, place) => {
        const group = model[member]!;
        originCol[member] = band.sideBySide ? next : group.col;
        originRow[member] = at + group.row - band.from;
        next += group.cols + band.holes[place]!;
        const cards = state.cards[member]!;
        for (let slot = 0; slot < cards.length; slot += 1) {
          col[cards[slot]!] = originCol[member]! + group.slots[slot]![0];
          row[cards[slot]!] = originRow[member]! + group.slots[slot]![1];
        }
      });
      at += band.rows;
    }
  };
  const levels = bottom - top + 2;
  const passing = new Int32Array(levels + 1);
  const weight = Math.max(0, input.crossings ?? 0);
  const pairs = ends.length * (ends.length - 1) / 2;
  const budget = weight > 0 && pairs > 0
    ? Math.max(1, Math.min(ORDER_BUDGET, Math.floor(CROSSING_PAIR_BUDGET / pairs)))
    : ORDER_BUDGET;
  const side = (a: number, b: number, c: number): number => Math.sign((col[b]! - col[a]!) * (row[c]! - row[a]!) - (row[b]! - row[a]!) * (col[c]! - col[a]!));
  let spent = 0;
  const demand = (state: State): number => {
    spent += 1;
    realize(state);
    // A placement that takes a pinned card off its cell is no placement of this sheet.
    for (const card of held) if (col[card] !== col0[card] || row[card] !== row0[card]) return Number.POSITIVE_INFINITY;
    passing.fill(0);
    let length = 0;
    for (const [source, target] of ends) {
      const low = Math.min(row[source]!, row[target]!) - top, high = Math.max(row[source]!, row[target]!) - top;
      // The rows strictly between the two ends: one track in a column gap beside each.
      if (high - low > 1) {
        passing[low + 1]! += 1;
        passing[high]! -= 1;
      }
      length += Math.abs(col[source]! - col[target]!) + high - low;
    }
    let total = length;
    for (let level = 0, running = 0; level < levels; level += 1) {
      running += passing[level]!;
      total += running * running;
    }
    if (weight > 0) {
      let crossed = 0;
      for (let first = 0; first < ends.length; first += 1) for (let second = first + 1; second < ends.length; second += 1) {
        const [a, b] = ends[first]!, [c, d] = ends[second]!;
        if (a === c || a === d || b === c || b === d) continue;
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) crossed += 1;
      }
      total += weight * crossed;
    }
    return total;
  };

  let state: State = {
    bands: bands.map((_, index) => index),
    groups: bands.map((band) => [...band.groups]),
    cards: model.map((group) => [...group.cards]),
  };
  const before = demand(state);
  let best = before;
  const attempt = (next: State): boolean => {
    if (spent >= budget) return false;
    const value = demand(next);
    if (value >= best - 1e-9) return false;
    best = value;
    state = next;
    return true;
  };
  /** Every list one element of `list` moved to another place gives; a kept move restarts the scan. */
  const reinsert = (read: () => readonly number[], write: (list: number[]) => State): boolean => {
    let any = false;
    for (let again = true; again && spent < budget;) {
      again = false;
      const list = read();
      for (let from = 0; from < list.length && !again && spent < budget; from += 1) for (let to = 0; to < list.length && !again && spent < budget; to += 1) {
        if (from === to) continue;
        const next = [...list];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved!);
        if (attempt(write(next))) again = any = true;
      }
    }
    return any;
  };
  for (let round = 0, improved = true; improved && round < ORDER_ROUNDS && spent < budget; round += 1) {
    improved = false;
    if (input.keep?.bands !== true && bands.length > 1) {
      if (reinsert(() => state.bands, (list) => ({ ...state, bands: list }))) improved = true;
    }
    if (input.keep?.groups !== true) {
      bands.forEach((band, index) => {
        if (!band.sideBySide || band.groups.length < 2) return;
        if (reinsert(() => state.groups[index]!, (list) => ({ ...state, groups: state.groups.map((kept, at) => (at === index ? list : kept)) }))) improved = true;
      });
    }
    model.forEach((group, member) => {
      if (!group.free || group.cards.length < 2) return;
      // Two cards trade cells; the scan goes on from a kept trade and is run again until none is kept.
      for (let again = true; again && spent < budget;) {
        again = false;
        for (let first = 0; first < group.cards.length && spent < budget; first += 1) for (let second = first + 1; second < group.cards.length && spent < budget; second += 1) {
          if (pinned[state.cards[member]![first]!] === true || pinned[state.cards[member]![second]!] === true) continue;
          const list = [...state.cards[member]!];
          [list[first], list[second]] = [list[second]!, list[first]!];
          if (attempt({ ...state, cards: state.cards.map((kept, at) => (at === member ? list : kept)) })) again = improved = true;
        }
      }
    });
  }
  if (best >= before - 1e-9) return { ...same, demand: { before, after: before } };

  realize(state);
  const moved = new Map<number, readonly [number, number]>();
  model.forEach((group, member) => {
    if (group.source >= 0) moved.set(group.source, [originCol[member]! - group.col, originRow[member]! - group.row]);
  });
  return {
    cells: new Map(ids.map((id, card) => [id, { col: col[card]!, row: row[card]! }])),
    groups: spans.map((span, index) => {
      const shift = moved.get(rootOf(index)) ?? [0, 0];
      return { ...span, col: span.col + shift[0], row: span.row + shift[1] };
    }),
    moved: true,
    demand: { before, after: best },
  };
}
