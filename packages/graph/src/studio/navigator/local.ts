import type {
  Assertion, Count, Evidence, EvidenceId, Field, FieldId, FieldValue, Filter, Gap, GroupId, Link,
  LinkGroup, LinkKind, NeighboursQuery, ObjectHead, ObjectId, ObjectRecord, Page, PageRequest,
  Row, SearchQuery, Start, State, StudioDataSource, TableQuery, Text, TypeId,
} from "./contract.js";
import { StudioDataError } from "./errors.js";
import { normalizeState } from "./states.js";

type InputState = { state?: string; rawState?: string };
export type LocalAssertion<T> = Omit<Assertion<T>, "state" | "others" | "gap"> & InputState & {
  others?: LocalAssertion<T>[];
  gap?: Omit<Gap, "reason"> & { reason?: Gap["reason"] };
};
type LocalValue = Exclude<FieldValue, { object: ObjectHead }> | { object: ObjectId };
export type LocalField =
  | { value: LocalValue | null; assertion?: never }
  | { assertion: LocalAssertion<LocalValue>; value?: never };
export interface LocalObject {
  head: Omit<ObjectHead, "state"> & InputState;
  evidence?: EvidenceId[];
  aliases?: string[];
  code?: string;
  fields: Record<FieldId, LocalField>;
  groups: LocalGroup[];
}
export interface LocalLink extends LocalAssertion<ObjectId> {
  id: Link["id"];
  /** Known neighbour of a link with no single asserted value. */
  endpoint?: ObjectId;
}
export interface LocalGroup {
  id: GroupId;
  kind: LinkKind;
  direction: "out" | "in";
  otherType?: TypeId;
  links: LocalLink[];
}

/** In-memory draft format. The exporter must cut the data before supplying it. */
export interface LocalStudioData {
  schema: Start["schema"];
  version: Start["version"];
  made: Start["made"];
  audience: Text;
  filters: FieldId[];
  leftOut: Text[];
  objects: LocalObject[];
  evidence: Evidence[];
}

let readerSequence = 0;

function assertion<T, U>(input: LocalAssertion<T>, resolve: (value: T) => U): Assertion<U> {
  const { value, evidence, reality, why, computed, decision, outOfDate, gap, others } = input;
  const status = normalizeState(input);
  return {
    ...status,
    value: value === null ? null : resolve(value),
    evidence,
    ...(reality !== undefined && { reality }),
    ...(why !== undefined && { why }),
    ...(computed && { computed }),
    ...(decision && { decision }),
    ...(outOfDate !== undefined && { outOfDate }),
    ...(status.state === "unknown" && { gap: { ...gap, reason: gap?.reason ?? "not-supplied" } }),
    ...(others && { others: others.map(other => assertion(other, resolve)) }),
  };
}

function exact(value: number): Count {
  return { value, exact: true };
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function setKey<T>(items: readonly T[]): string[] {
  return [...new Set(items.map(item => JSON.stringify(item)))].sort(compare);
}

function filterKey(filters: Filter[]) {
  return setKey(filters.map(filter => [filter.by, setKey(filter.in)]));
}

function cellValues(row: IndexedObject, cells: Field[]): ReturnType<typeof scalar>[] {
  return cells.length ? cells.map(cell => cellValue(cell, row.head.state)) : [null];
}

function matchesFilters(row: IndexedObject, filters: Filter[], values: (key: string) => ReturnType<typeof scalar>[]) {
  return filters.every(filter => {
    if (filter.by === "name") {
      return filter.in.some(value => typeof value === "string"
        && row.matchTerms.some(term => term.includes(folded(value.trim()))));
    }
    if (filter.by === "state") return filter.in.includes(row.head.state);
    return values(filter.by).some(value => filter.in.includes(value));
  });
}

function folded(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function compareHeads(left: ObjectHead, right: ObjectHead): number {
  return compare(folded(left.name), folded(right.name)) || compare(left.name, right.name) || compare(left.id, right.id);
}

function compareLinks(left: Link, right: Link): number {
  if (left.value && right.value) return compareHeads(left.value, right.value) || compare(left.id, right.id);
  if (left.value || right.value) return left.value ? -1 : 1;
  return compare(left.id, right.id);
}

function visible(link: Link): boolean {
  return link.decision?.action !== "rejected";
}

function scalar(value: FieldValue | null): string | number | boolean | null {
  if (value === null || typeof value !== "object") return value;
  return "object" in value ? value.object.name : value.value;
}

function cellValue(cell: Field, inherited: State): ReturnType<typeof scalar> {
  if (cell.assertion) return cell.assertion.state === "unknown" ? null : scalar(cell.assertion.value);
  return inherited === "unknown" ? null : scalar(cell.value);
}

function compareValues(left: ReturnType<typeof scalar>, right: ReturnType<typeof scalar>, down: boolean): number {
  if (left === right) return 0;
  if (left === null || right === null) return left === null ? 1 : -1;
  const order = typeof left === "number" && typeof right === "number"
    ? left - right
    : compare(folded(String(left)), folded(String(right))) || compare(String(left), String(right));
  return down ? -order : order;
}

interface IndexedGroup extends Omit<LocalGroup, "links"> {
  visible: Link[];
  hidden: Link[];
  names: Map<string, string[]>;
  summary: Omit<LinkGroup, "first" | "next">;
}

interface IndexedObject {
  head: ObjectHead;
  fields: ObjectRecord["fields"];
  matchTerms: string[];
  states: Set<State>;
  groups: Map<GroupId, IndexedGroup>;
  evidence?: EvidenceId[];
}

function addCount(counts: Map<string, number>, key: string, amount: number): void {
  counts.set(key, (counts.get(key) ?? 0) + amount);
}

function countsOf(counts: Map<string, number>): Record<string, Count> {
  return Object.fromEntries(Array.from(counts, ([key, value]) => [key, exact(value)]));
}

function notFound<T>(value: T | undefined): T {
  if (value === undefined) throw new StudioDataError("not-found");
  return value;
}

function indexGroup(input: LocalGroup, resolve: (id: ObjectId) => ObjectHead): IndexedGroup {
  const { id, kind, direction, otherType } = input;
  const lines = input.links.map(link => ({ ...assertion(link, resolve), id: link.id })).sort(compareLinks);
  const shown = lines.filter(visible);
  const hidden = lines.filter(link => !visible(link));
  const byState: LinkGroup["byState"] = {};
  const destinations = new Set<ObjectId>();
  const names = new Map<string, string[]>();
  function valueIds(assertion: LocalAssertion<ObjectId>): ObjectId[] {
    return [...(assertion.value === null ? [] : [assertion.value]), ...(assertion.others?.flatMap(valueIds) ?? [])];
  }
  for (const link of shown) {
    byState[link.state] = (byState[link.state] ?? 0) + 1;
  }
  for (const link of input.links) {
    const ids = new Set([...(link.endpoint === undefined ? [] : [link.endpoint]), ...valueIds(link)]);
    names.set(link.id, [...ids].map(id => folded(resolve(id).name)));
    if (link.decision?.action === "rejected") continue;
    const destination = link.value ?? link.endpoint;
    if (destination !== undefined && destination !== null) destinations.add(resolve(destination).id);
  }
  return {
    id, kind, direction, otherType, visible: shown, hidden, names,
    summary: {
      id, kind, direction, ...(otherType !== undefined && { otherType }),
      count: shown.length, byState, hidden: hidden.length,
      ...(destinations.size !== shown.length && { objects: destinations.size }),
    },
  };
}

function neighbourKey({ id, group, state, text, hidden }: NeighboursQuery): string {
  return JSON.stringify(["neighbours", id, group, state, folded(text?.trim() ?? ""), hidden === true]);
}

function missingCell(): Field {
  return { assertion: { value: null, state: "unknown", evidence: [], gap: { reason: "not-supplied" } } };
}

function linkCell({ id: _id, value, others, ...rest }: Assertion<ObjectHead> & { id?: Link["id"] }): Assertion<FieldValue> {
  return {
    ...rest,
    value: value === null ? null : { object: value },
    ...(others && { others: others.map(linkCell) }),
  };
}

function columnCells(row: IndexedObject, column: FieldId | LinkKind): Field[] {
  if (column === "name") return [{ value: row.head.name, inherited: true }];
  if (column === "state") return [{ value: row.head.state, inherited: true }];
  if (Object.hasOwn(row.fields, column)) return [row.fields[column]!];
  const links = Array.from(row.groups.values())
    .filter(group => group.kind === column)
    .flatMap(group => group.visible)
    .sort(compareLinks);
  return links.map(link => ({ assertion: linkCell(link) }));
}

/** Read one immutable, already audience-filtered snapshot. */
export function createLocalSource(data: LocalStudioData): StudioDataSource {
  const snapshot = structuredClone(data);
  const version = snapshot.version;
  const reader = ++readerSequence;
  const allowed = new Set(snapshot.filters);
  const heads = new Map<ObjectId, ObjectHead>();
  for (const { head: { id, types, name, hint, ...status } } of snapshot.objects) {
    heads.set(id, { id, types, name, ...(hint !== undefined && { hint }), ...normalizeState(status) });
  }
  function resolve(id: ObjectId): ObjectHead {
    const head = heads.get(id);
    if (!head) throw new StudioDataError("invalid");
    return head;
  }
  function resolveValue(value: LocalValue): FieldValue {
    return typeof value === "object" && "object" in value ? { object: resolve(value.object) } : value;
  }

  const objects = new Map<ObjectId, IndexedObject>();
  const typeCounts = new Map<TypeId, number>();
  const linkCounts = new Map<LinkKind, number>();
  const evidence = new Map(snapshot.evidence.map(item => [
    item.id, item.excerpt === "included" ? item : {
      id: item.id, ...(item.place !== undefined && { place: item.place }),
      precision: item.precision, excerpt: "withheld" as const,
    },
  ]));

  for (const entry of snapshot.objects) {
    const head = resolve(entry.head.id);
    const groups = new Map<GroupId, IndexedGroup>();
    const objectStates = new Set([head.state]);
    for (const type of new Set(head.types)) addCount(typeCounts, type, 1);
    for (const input of entry.groups) {
      const group = indexGroup(input, resolve);
      groups.set(group.id, group);
      allowed.add(group.kind);
      for (const link of group.visible) objectStates.add(link.state);
      if (group.direction === "out") addCount(linkCounts, group.kind, group.visible.length);
    }
    const fields: ObjectRecord["fields"] = Object.fromEntries(Object.entries(entry.fields).map(([key, field]) => {
      if (field.assertion) {
        const normalized = assertion(field.assertion, resolveValue);
        objectStates.add(normalized.state);
        return [key, { assertion: normalized }];
      }
      return [key, { value: field.value === null ? null : resolveValue(field.value), inherited: true }];
    }));
    objects.set(head.id, {
      head, fields, groups, states: objectStates, evidence: entry.evidence,
      matchTerms: [head.name, entry.code ?? "", ...(entry.aliases ?? [])].map(folded),
    });
  }

  const ordered = Array.from(objects.values()).sort((left, right) => compareHeads(left.head, right.head));
  const start: Start = {
    schema: snapshot.schema, version, made: snapshot.made, audience: snapshot.audience, kind: "local",
    types: countsOf(typeCounts), links: countsOf(linkCounts), leftOut: snapshot.leftOut,
    can: { fullText: true, filters: [...allowed].sort(compare), passages: snapshot.evidence.some(item => item.excerpt === "included") },
  };
  const cursors = new Map<string, { key: string; offset: number }>();
  const positions = new Map<string, string>();
  let closed = false;

  async function answer<T>(signal: AbortSignal | undefined, read: () => T): Promise<T> {
    await Promise.resolve();
    signal?.throwIfAborted();
    if (closed) throw new StudioDataError("refused");
    if (!/^studio-data\/0(?:\.\d+)?$/.test(start.schema)) throw new StudioDataError("invalid");
    const result = read();
    signal?.throwIfAborted();
    return structuredClone(result);
  }

  function cursorAt(key: string, offset: number): string {
    const position = JSON.stringify([key, offset]);
    const previous = positions.get(position);
    if (previous !== undefined) return previous;
    const cursor = `local-${reader}-${cursors.size + 1}`;
    cursors.set(cursor, { key, offset });
    positions.set(position, cursor);
    return cursor;
  }

  function page<T>(key: string, rows: T[], request: PageRequest = {}): Page<T> {
    const { size = 50, after, version: expectedVersion } = request;
    if (after !== undefined && cursors.get(after)?.key !== key) throw new StudioDataError("refused");
    if (expectedVersion !== undefined && expectedVersion !== version) throw new StudioDataError("version-changed");
    if (!Number.isInteger(size) || size < 1) throw new StudioDataError("invalid");
    const offset = after === undefined ? 0 : cursors.get(after)!.offset;
    const end = offset + Math.min(size, 200);
    return {
      version, items: rows.slice(offset, end), total: exact(rows.length),
      ...(end < rows.length && { next: cursorAt(key, end) }),
    };
  }

  function table(query: TableQuery, request?: PageRequest): Page<Row> {
    const { type, columns, sort, filters = [] } = query;
    if (!typeCounts.has(type)) throw new StudioDataError("not-found");
    const keys = new Set([...columns, ...filters.map(filter => filter.by)]);
    if (sort) keys.add(sort.by);
    checkKeys(keys);
    const candidates = ordered.filter(row => row.head.types.includes(type)).map(row => {
      const cells = new Map(Array.from(keys, key => [key, columnCells(row, key)]));
      const values = (key: string) => {
        if (key === "state") return [row.head.state];
        if (key === "name") return [row.head.name];
        return cellValues(row, cells.get(key) ?? []);
      };
      return { row, cells, values };
    }).filter(({ row, values }) => matchesFilters(row, filters, values));
    if (sort) {
      candidates.sort((left, right) => compareValues(
        left.values(sort.by)[0] ?? null, right.values(sort.by)[0] ?? null, sort.down === true,
      ));
    }
    const rows = candidates.map(({ row, cells }) => ({
      head: row.head,
      cells: Object.fromEntries(columns.map(column => [column, cells.get(column)?.[0] ?? missingCell()])),
    }));
    return page(JSON.stringify(["table", type, columns, sort?.by, sort?.down === true, filterKey(filters)]), rows, request);
  }

  function search(query: SearchQuery, request?: PageRequest): Page<ObjectHead> {
    const text = folded(query.text.trim());
    const words = text.split(/\s+/u).filter(Boolean);
    const filters = query.filters ?? [];
    checkKeys(filters.map(filter => filter.by));
    const matches = ordered.flatMap(row => {
      const { head, states: objectStates, matchTerms } = row;
      if (query.types?.length && !query.types.some(type => head.types.includes(type))) return [];
      if (query.states?.length && !query.states.some(state => objectStates.has(state))) return [];
      if (!words.every(word => matchTerms.some(term => term.includes(word)))) return [];
      if (!matchesFilters(row, filters, key => cellValues(row, columnCells(row, key)))) return [];
      const rank = matchTerms.includes(text) ? 0 : matchTerms.some(term => term.startsWith(text)) ? 1 : 2;
      return [{ head, rank }];
    });
    matches.sort((left, right) => left.rank - right.rank);
    return page(JSON.stringify(["search", text, setKey(query.types ?? []), setKey(query.states ?? []), filterKey(filters)]),
      matches.map(({ head }) => head), request);
  }

  function checkKeys(keys: Iterable<string>) {
    for (const key of keys) {
      if (key !== "name" && key !== "state" && !allowed.has(key)) throw new StudioDataError("invalid");
    }
  }

  return {
    open: signal => answer(signal, () => start),
    search: (query, request, signal) => answer(signal, () => search(query, request)),
    table: (query, request, signal) => answer(signal, () => table(query, request)),
    read: (id, signal) => answer(signal, () => {
      const entry = notFound(objects.get(id));
      return {
        head: entry.head, fields: entry.fields, version,
        ...(entry.evidence !== undefined && { evidence: entry.evidence }),
        groups: Array.from(entry.groups.values(), group => {
          const first = page(neighbourKey({ id, group: group.id }), group.visible, { size: 10 });
          return { ...group.summary, first: first.items, ...(first.next && { next: first.next }) };
        }),
      };
    }),
    neighbours: (query, request, signal) => answer(signal, () => {
      const group = notFound(notFound(objects.get(query.id)).groups.get(query.group));
      const text = folded(query.text?.trim() ?? "");
      const lines = query.hidden ? group.hidden : group.visible;
      return page(neighbourKey(query), lines.filter(link =>
        (query.state === undefined || query.state === link.state)
        && (!text || group.names.get(link.id)?.some(name => name.includes(text)))), request);
    }),
    evidence: (ids, signal) => answer(signal, () => ids.map(id => notFound(evidence.get(id)))),
    passage: (id, signal) => answer(signal, () => {
      const item = notFound(evidence.get(id));
      if (item.excerpt !== "included") throw new StudioDataError("refused");
      if (!item.citation) throw new StudioDataError("invalid");
      return { citation: item.citation, source: { code: "missing", message: "Missing source" } };
    }),
    close() {
      closed = true;
      cursors.clear();
      positions.clear();
    },
  };
}
