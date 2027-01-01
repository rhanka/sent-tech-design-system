/**
 * Offline comment drafts (owner OD3, review P2-8 and P2-9).
 *
 * The rule is narrower than "offline support": draft text never leaves the page
 * unless the reader explicitly exports it. So the store below is memory only —
 * no `localStorage`, no cookie, no `fetch`, no `sendBeacon`. Reload, and the
 * drafts are gone; export is the only way out, and it produces one of the two
 * committed text formats.
 *
 * ALWAYS ACCEPT (owner decision « Toujours accepter »)
 * A draft is stored verbatim: empty, whitespace-only, 1 MiB, leading and
 * trailing spaces, and any number of them. The store never trims and never
 * refuses a body — a reviewer who typed a space and hit enter gets the draft
 * back, not an error. The only bounded resource is memory, and it is bounded by
 * a documented ceiling (`COMMENT_CEILING`) that WARNS instead of refusing: the
 * draft is kept, the result carries `warning`, and `overflowing` stays true
 * until drafts are removed. Refusal is reserved for a structural mistake: an
 * anchor the dossier does not declare, or an anchor over the id bound (the
 * anchor is document data, not draft text).
 *
 * WHY THE YAML EMITTER IS LOCAL
 * The export shape is closed and small, and its bytes must be reproducible, so
 * the emitter lives here rather than in a dependency. Review P2-9 requires that
 * every string — value and key — is quoted and escaped, so this emitter never
 * guesses at a plain scalar: `"42"`, `"null"`, `"a, b"` and `"plain"` all come
 * out double-quoted, and control characters come out as `\u00XX`. A YAML 1.2
 * reader therefore cannot turn comment text into a number, a boolean or a null.
 * `tests/comments.test.ts` checks the JSON and YAML exports against an
 * independent parser and asserts structural equality with the JSON value.
 */

import type { JsonValue } from "./canonical.js";
import { utf8Encode } from "./canonical.js";
import type { Refusal, RefusalCode } from "./codes.js";

export const COMMENTS_FORMAT = "focus-comments/v1";

/**
 * Admitted bound on an anchored id. This is document data, not reader text:
 * every declared anchor of the dossier is far below it.
 */
export const COMMENT_ANCHOR_MAX = 128;

/**
 * The one bound the store applies to memory, documented so an integrator can
 * size it: 4 MiB of retained draft text per store. Crossing it is not an error
 * — the owner decision is to accept every draft — the store keeps the draft and
 * reports `warning` / `overflowing` so the UI can tell the reader.
 */
export const COMMENT_CEILING = { bytes: 4 * 1024 * 1024 } as const;

export interface DraftInput {
  readonly anchor: string;
  readonly body: string;
  /** Component id the anchor resolves to, for a readable export. */
  readonly component?: string;
}

export interface CommentDraft {
  readonly seq: number;
  readonly anchor: string;
  readonly component: string | null;
  readonly body: string;
  readonly at: string;
}

export type DraftResult =
  | { readonly ok: true; readonly draft: CommentDraft; readonly warning?: string }
  | { readonly ok: false; readonly refusal: Refusal };

export interface CommentStoreOptions {
  /** Anchors the document actually declares: an unknown anchor is refused. */
  readonly anchors: readonly string[];
  /** Injected clock so a test can pin the export bytes. */
  readonly clock?: () => string;
  /** Component of each anchor, if known. */
  readonly components?: { readonly [anchor: string]: string };
}

function refuse(code: RefusalCode, path: string, detail: string): { ok: false; refusal: Refusal } {
  return { ok: false, refusal: { code, path, detail } };
}

export class CommentStore {
  private drafts: CommentDraft[] = [];
  private nextSeq = 1;
  private readonly allowed: Set<string>;
  private readonly clock: () => string;
  private readonly components: { readonly [anchor: string]: string };

  constructor(options: CommentStoreOptions) {
    this.allowed = new Set(options.anchors);
    this.clock = options.clock ?? (() => new Date().toISOString());
    this.components = options.components ?? {};
  }

  get size(): number {
    return this.drafts.length;
  }

  list(): CommentDraft[] {
    return this.drafts.map((draft) => ({ ...draft }));
  }

  /** UTF-8 bytes of the retained draft text: the quantity the ceiling bounds. */
  retainedBytes(): number {
    return this.drafts.reduce((total, draft) => total + utf8Encode(draft.body).length, 0);
  }

  /** True once the retained text is over `COMMENT_CEILING`: report, never refuse. */
  get overflowing(): boolean {
    return this.retainedBytes() > COMMENT_CEILING.bytes;
  }

  add(input: DraftInput): DraftResult {
    if (!this.allowed.has(input.anchor)) {
      return refuse("COMMENT_ANCHOR_UNKNOWN", `/drafts/${this.drafts.length}/anchor`, `${input.anchor} is not an anchor of this dossier`);
    }
    if (input.anchor.length > COMMENT_ANCHOR_MAX) {
      return refuse("COMMENT_ANCHOR_UNKNOWN", `/drafts/${this.drafts.length}/anchor`, `${input.anchor.length} characters exceed ${COMMENT_ANCHOR_MAX}`);
    }
    // Verbatim: no trim, no emptiness test, no length test, no count test.
    const draft: CommentDraft = {
      seq: this.nextSeq,
      anchor: input.anchor,
      component: input.component ?? this.components[input.anchor] ?? null,
      body: input.body,
      at: this.clock(),
    };
    this.nextSeq += 1;
    this.drafts = [...this.drafts, draft];
    const warning = this.overflowing
      ? `retained draft text is ${this.retainedBytes()} bytes, over the documented ${COMMENT_CEILING.bytes}-byte ceiling (drafts are still accepted)`
      : undefined;
    return { ok: true, draft: { ...draft }, ...(warning === undefined ? {} : { warning }) };
  }

  remove(seq: number): boolean {
    const before = this.drafts.length;
    this.drafts = this.drafts.filter((draft) => draft.seq !== seq);
    return this.drafts.length !== before;
  }

  clear(): void {
    this.drafts = [];
    this.nextSeq = 1;
  }

  /** The export document, as a plain JSON value: the single source of both formats. */
  toValue(snapshot?: { id: string; version: string; digest: string }): JsonValue {
    const drafts: JsonValue = this.drafts.map((draft) => ({
      seq: draft.seq,
      anchor: draft.anchor,
      component: draft.component,
      at: draft.at,
      body: draft.body,
    }));
    return {
      format: COMMENTS_FORMAT,
      ...(snapshot === undefined ? {} : { contractSnapshot: { id: snapshot.id, version: snapshot.version, digest: snapshot.digest } }),
      count: this.drafts.length,
      drafts,
    };
  }

  toJson(snapshot?: { id: string; version: string; digest: string }): string {
    return `${JSON.stringify(this.toValue(snapshot), null, 2)}\n`;
  }

  toYaml(snapshot?: { id: string; version: string; digest: string }): string {
    return emitYaml(this.toValue(snapshot));
  }
}

/**
 * Double-quote a string and escape everything a YAML reader could reinterpret.
 * Short escapes for the common controls, `\u00XX` for the rest (C0, DEL, C1,
 * NEL, the Unicode line/paragraph separators and the BOM).
 *
 * WHY THE NONCHARACTERS ARE ESCAPED TOO
 * YAML's `c-printable` production stops at U+FFFD: U+FFFE and U+FFFF are outside
 * every printable range, so a reader is entitled to refuse the document, and a
 * BOM-less UTF-8 encoder has no reason to keep them literal. The same is true of
 * the other noncharacters (U+FDD0–U+FDEF and every plane-final U+xFFFE/U+xFFFF):
 * they are legal JSON, illegal-ish YAML, and carry no meaning in a comment body.
 * `\U` takes eight hex digits, so an astral noncharacter round-trips exactly.
 */
function isNonCharacter(code: number): boolean {
  return (code >= 0xfdd0 && code <= 0xfdef) || (code & 0xfffe) === 0xfffe;
}

function quote(text: string): string {
  let out = '"';
  for (const character of text) {
    const code = character.codePointAt(0) as number;
    if (character === '"') out += '\\"';
    else if (character === "\\") out += "\\\\";
    else if (character === "\n") out += "\\n";
    else if (character === "\r") out += "\\r";
    else if (character === "\t") out += "\\t";
    else if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029 || code === 0xfeff) {
      out += `\\u${code.toString(16).padStart(4, "0")}`;
    } else if (isNonCharacter(code)) {
      out += code > 0xffff ? `\\U${code.toString(16).padStart(8, "0")}` : `\\u${code.toString(16).padStart(4, "0")}`;
    } else out += character;
  }
  return `${out}"`;
}

/**
 * A scalar, as YAML. Numbers, booleans and null keep their type — they are not
 * strings — and every string is quoted, keys included, so no reader can turn a
 * comment body into another type.
 */
export function yamlScalar(value: JsonValue): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return quote(value);
  throw new Error("yamlScalar received a non-scalar");
}

function keyOf(key: string): string {
  return quote(key);
}

function isMapping(node: JsonValue): node is { [key: string]: JsonValue } {
  return node !== null && typeof node === "object" && !Array.isArray(node);
}

function isEmptyContainer(node: JsonValue): boolean {
  if (Array.isArray(node)) return node.length === 0;
  if (isMapping(node)) return Object.keys(node).length === 0;
  return false;
}

function emptyMarker(node: JsonValue): string {
  return Array.isArray(node) ? "[]" : "{}";
}

/**
 * Deterministic block-style YAML for the closed export shape: mapping keys in
 * insertion order, sequences with `- ` items, no anchors, no flow style, no
 * line wrapping, and every string quoted and escaped (review P2-9).
 */
export function emitYaml(value: JsonValue): string {
  const lines: string[] = [];

  const writeMapping = (node: { [key: string]: JsonValue }, indent: number): void => {
    const pad = " ".repeat(indent);
    for (const [key, child] of Object.entries(node)) {
      if (child !== null && typeof child === "object") {
        if (isEmptyContainer(child)) {
          lines.push(`${pad}${keyOf(key)}: ${emptyMarker(child)}`);
          continue;
        }
        lines.push(`${pad}${keyOf(key)}:`);
        writeNode(child, indent + 2);
        continue;
      }
      lines.push(`${pad}${keyOf(key)}: ${yamlScalar(child)}`);
    }
  };

  const writeSequence = (node: JsonValue[], indent: number): void => {
    const pad = " ".repeat(indent);
    for (const item of node) {
      if (item !== null && typeof item === "object") {
        if (isEmptyContainer(item)) {
          lines.push(`${pad}- ${emptyMarker(item)}`);
          continue;
        }
        if (isMapping(item)) {
          const entries = Object.entries(item);
          const [firstKey, firstValue] = entries[0] as [string, JsonValue];
          if (firstValue !== null && typeof firstValue === "object") {
            lines.push(`${pad}- ${keyOf(firstKey)}:${isEmptyContainer(firstValue) ? ` ${emptyMarker(firstValue)}` : ""}`);
            if (!isEmptyContainer(firstValue)) writeNode(firstValue, indent + 4);
          } else {
            lines.push(`${pad}- ${keyOf(firstKey)}: ${yamlScalar(firstValue)}`);
          }
          for (const [key, child] of entries.slice(1)) {
            if (child !== null && typeof child === "object") {
              lines.push(`${pad}  ${keyOf(key)}:${isEmptyContainer(child) ? ` ${emptyMarker(child)}` : ""}`);
              if (!isEmptyContainer(child)) writeNode(child, indent + 4);
            } else {
              lines.push(`${pad}  ${keyOf(key)}: ${yamlScalar(child)}`);
            }
          }
          continue;
        }
        lines.push(`${pad}-`);
        writeNode(item, indent + 2);
        continue;
      }
      lines.push(`${pad}- ${yamlScalar(item)}`);
    }
  };

  const writeNode = (node: JsonValue, indent: number): void => {
    if (Array.isArray(node)) writeSequence(node, indent);
    else if (isMapping(node)) writeMapping(node, indent);
    else lines.push(`${" ".repeat(indent)}${yamlScalar(node)}`);
  };

  if (Array.isArray(value)) writeSequence(value, 0);
  else if (isMapping(value)) writeMapping(value, 0);
  else lines.push(yamlScalar(value));

  return `${lines.join("\n")}\n`;
}
