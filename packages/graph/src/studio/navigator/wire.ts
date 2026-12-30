import type {
  Assertion, Evidence, Field, FieldValue, Link, LinkGroup, ObjectHead, ObjectRecord,
  Page, PageRequest, Passage, Row, SearchQuery, Start, State, TableQuery, NeighboursQuery,
} from "./contract.js";
import { StudioDataError } from "./errors.js";

type Decode<T> = (input: unknown) => T;

export function invalid(): never {
  throw new StudioDataError("invalid");
}
export function dictionary(input: unknown): Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown> : invalid();
}
export const string: Decode<string> = input => typeof input === "string" ? input : invalid();
const number: Decode<number> = input => typeof input === "number" && Number.isFinite(input) ? input : invalid();
const natural: Decode<number> = input => {
  const value = number(input);
  return Number.isSafeInteger(value) && value >= 0 ? value : invalid();
};
const boolean: Decode<boolean> = input => typeof input === "boolean" ? input : invalid();
export const optional = <T>(decode: Decode<T>): Decode<T | undefined> =>
  input => input === undefined ? undefined : decode(input);
const nullable = <T>(decode: Decode<T>): Decode<T | null> =>
  input => input === null ? null : decode(input);
export const list = <T>(decode: Decode<T>): Decode<T[]> =>
  input => Array.isArray(input) ? input.map(decode) : invalid();
const map = <T>(decode: Decode<T>): Decode<Record<string, T>> =>
  input => Object.fromEntries(Object.entries(dictionary(input)).map(([key, value]) => [key, decode(value)]));
const shape = <T extends object>(fields: { [K in keyof T]-?: Decode<T[K]> }): Decode<T> => input => {
  const source = dictionary(input);
  return Object.fromEntries(Object.entries<Decode<unknown>>(fields).flatMap(([key, decode]) => {
    const value = decode(Object.hasOwn(source, key) ? source[key] : undefined);
    return value === undefined ? [] : [[key, value]];
  })) as T;
};
const oneOf = <const T extends readonly (string | true)[]>(...choices: T): Decode<T[number]> =>
  input => choices.includes(input as T[number]) ? input as T[number] : invalid();

const str = optional(string);
const num = optional(number);
const flag = optional(boolean);
const strings = list(string);
const text = (input: unknown) => typeof input === "string" ? input : shape({ fr: string, en: string })(input);
const count = shape({ value: natural, exact: boolean });
export const states = ["written", "deduced", "unknown", "contested", "replaced"] as const;
const state = oneOf(...states);
export function normalizeState(input: { state?: string; rawState?: string }): { state: State; rawState?: string } {
  const word = input.state;
  if (word === undefined) return { state: "unknown" };
  if (!states.includes(word as State)) return { state: "unknown", rawState: word };
  return { state: word as State, ...(word === "unknown" && input.rawState !== undefined && { rawState: input.rawState }) };
}
const readHead = shape<Omit<ObjectHead, "state"> & { state?: string }>({
  id: string, name: string, types: strings, state: str, rawState: str, hint: optional(text),
});
export const head: Decode<ObjectHead> = input => {
  const { state, rawState, ...value } = readHead(input);
  return { ...value, ...normalizeState({ state, rawState }) };
};
const gap = shape<{ reason?: NonNullable<Assertion<unknown>["gap"]>["reason"]; question?: string; to?: string }>({
  reason: optional(oneOf("not-found", "not-searched", "not-supplied")), question: str, to: str,
});
const decision = shape({ action: oneOf("confirmed", "rejected", "corrected"), by: str, at: string, reason: str, version: string });

function assertion<T>(value: Decode<T>): Decode<Assertion<T>> {
  type Input = Omit<Assertion<T>, "state" | "gap"> & { state?: string; gap?: ReturnType<typeof gap> };
  const read: Decode<Assertion<T>> = input => {
    const { state, rawState, gap: reason, ...rest } = fields(input);
    const status = normalizeState({ state, rawState });
    return { ...rest, ...status, ...(status.state === "unknown" && { gap: { ...reason, reason: reason?.reason ?? "not-supplied" } }) };
  };
  const fields = shape<Input>({
    value: nullable(value), state: str, rawState: str, gap: optional(gap), evidence: strings,
    reality: str, why: optional(text), others: optional(list(read)), decision: optional(decision),
    computed: optional(shape({ formula: string, inputs: strings })), outOfDate: optional(text),
  });
  return read;
}

function scalar(input: unknown): string | number | boolean | null {
  if (input === null || typeof input === "string" || typeof input === "boolean") return input;
  return number(input);
}
function fieldValue(input: unknown): FieldValue {
  if (input === null || typeof input !== "object") return scalar(input) ?? invalid();
  const value = dictionary(input);
  return Object.hasOwn(value, "object") ? shape({ object: head })(value) : shape({ value: number, unit: string })(value);
}
const fieldAssertion = assertion(fieldValue);
const field: Decode<Field> = input => {
  const value = dictionary(input);
  if (value.assertion !== undefined) return { assertion: fieldAssertion(value.assertion) };
  oneOf(true)(value.inherited);
  return { value: nullable(fieldValue)(value.value), inherited: true };
};
const linkAssertion = assertion(head);
export const link: Decode<Link> = input => ({ id: string(dictionary(input).id), ...linkAssertion(input) });
const group = shape<LinkGroup>({
  id: string, kind: string, direction: oneOf("out", "in"), otherType: str, count: natural,
  objects: optional(natural), hidden: natural, next: str, first: list(link),
  byState: shape<Partial<Record<State, number>>>({
    written: optional(natural), deduced: optional(natural), unknown: optional(natural),
    contested: optional(natural), replaced: optional(natural),
  }),
});
export const record = shape<ObjectRecord>({
  head, version: string, fields: map(field), evidence: optional(strings), groups: list(group),
});
export const row = shape<Row>({ head, cells: map(field) });
export const page = <T>(item: Decode<T>) =>
  shape<Page<T>>({ items: list(item), total: count, version: string, next: str });
export const start: Decode<Start> = input => {
  const value = readStart(input);
  return /^studio-data\/0(?:\.\d+)?$/.test(value.schema) ? value : invalid();
};
const readStart = shape<Start>({
  schema: string, version: string, made: string, kind: oneOf("local", "service"), audience: text,
  types: map(count), links: map(count), leftOut: list(text),
  can: shape({ fullText: boolean, filters: strings, passages: boolean }),
});

const quote = optional(shape({ exact: string, prefix: str, suffix: str, segments: optional(strings) }));
const span = optional(shape({
  projection: shape({ name: string, version: string, artifactSha256: string }), start: natural, end: natural,
}));
function bbox(input: unknown): [number, number, number, number] {
  const values = list(number)(input);
  return values.length === 4 ? [values[0]!, values[1]!, values[2]!, values[3]!] : invalid();
}
type Citation = Passage["citation"];
type Anchor = NonNullable<Citation["citedAnchor"]>;
function anchor(input: unknown): Anchor {
  const { kind } = dictionary(input);
  switch (kind) {
    case "pdf": return shape<Extract<Anchor, { kind: "pdf" }>>({ kind: oneOf("pdf"), page: num, bbox: optional(bbox), quote, span })(input);
    case "markdown":
    case "text": return { kind, ...shape<Omit<Extract<Anchor, { kind: "markdown" | "text" }>, "kind">>({
      section: str, paragraphId: str, quote, span,
    })(input) };
    case "html": return { kind, ...shape<Omit<Extract<Anchor, { kind: "html" }>, "kind">>({
      section: str, paragraphId: str, quote, span,
      jsonLd: optional(shape({ blockIndex: natural, start: natural, end: natural })),
    })(input) };
    case "docx": return { kind, ...shape<Omit<Extract<Anchor, { kind: "docx" }>, "kind">>({
      part: str, paragraphId: str, paragraphOrdinal: optional(natural), quote,
    })(input) };
    default: return invalid();
  }
}
const citation = shape<Citation>({
  citationId: string, locatorKey: string, sourceId: nullable(string), citedAnchor: nullable(anchor), displayAnchor: optional(anchor), groupId: str,
  locator: shape({
    source_file: string, page: optional(input => typeof input === "string" ? input : number(input)),
    section: str, paragraph_id: str, bbox: optional(bbox),
  }),
  evidence: shape({
    grounding: oneOf("verbatim", "matched-terms", "metadata-only", "unverified"),
    groundingStatus: optional(oneOf("exact", "normalized", "jsonld", "elided", "unverified", "missing-snapshot")),
    confidence: optional(oneOf("EXTRACTED", "INFERRED")),
    matches: optional(list(shape({
      matchedTerm: string, matcher: oneOf("label", "alias", "surname", "reference-marker", "acronym", "content-word", "image-context"),
    }))),
  }),
});
export const evidence: Decode<Evidence> = input => {
  const value = shape({
    id: string, place: optional(text), precision: oneOf("zone", "cell", "shape", "paragraph", "page", "document"),
    excerpt: oneOf("included", "from-host", "withheld"),
  })(input);
  const { excerpt, ...details } = value;
  if (excerpt !== "included") return { ...details, excerpt };
  const resolved = citation(dictionary(input).citation);
  return { ...details, excerpt, citation: resolved };
};

function bytes(input: unknown): Uint8Array {
  return Uint8Array.from(list(value => {
    const byte = natural(value);
    return byte <= 255 ? byte : invalid();
  })(input));
}
function source(input: unknown): Passage["source"] {
  const { kind } = dictionary(input);
  switch (kind) {
    case "markdown":
    case "text": return { kind, text: string(dictionary(input).text) };
    case "pdf":
    case "docx": return { kind, bytes: bytes(dictionary(input).bytes) };
    case "html": return { kind, ...shape<Omit<Extract<Passage["source"], { kind: "html" }>, "kind">>({
      bytes, charset: str, plainText: str, jsonLdBlocks: optional(strings), truncated: flag,
      projection: optional(shape({ name: oneOf("engram.html.sanitized"), version: oneOf("1") })),
      assets: optional(map(shape({ mediaType: oneOf("image/png", "image/jpeg", "image/gif", "image/webp"), bytes }))),
    })(input) };
    default: return shape({
      code: oneOf("missing", "corrupt", "digest-mismatch", "unsupported", "aborted"), message: string,
    })(input);
  }
}
export const passage = shape<Passage>({ citation, source });

export const pageRequest = optional(shape<PageRequest>({ size: optional(natural), after: str, version: str }));
export const searchQuery = shape<SearchQuery>({ text: string, types: optional(strings), states: optional(list(state)) });
export const tableQuery = shape<TableQuery>({
  type: string, columns: strings, text: str, sort: optional(shape({ by: string, down: flag })),
  filters: optional(list(shape({ by: string, in: list(scalar) }))),
});
export const neighboursQuery = shape<NeighboursQuery>({
  id: string, group: string, state: optional(state), text: str, hidden: optional(oneOf(true)),
});
