/**
 * Offline comment drafts (owner OD3).
 *
 * The rule is narrower than "offline support": draft text never leaves the page
 * unless the reader explicitly exports it. So the store below is memory only —
 * no `localStorage`, no cookie, no `fetch`, no `sendBeacon`. Reload, and the
 * drafts are gone; export is the only way out, and it produces one of the two
 * committed text formats.
 *
 * Both formats are deterministic: same drafts, same clock value, same bytes.
 * The YAML emitter is written here rather than pulled from a dependency because
 * the export shape is closed, small, and must stay byte-stable; `yaml` happens
 * to be installed in the workspace, but a serializer whose output moves with a
 * patch release cannot back a reproducible artifact.
 */

import type { JsonValue } from "./canonical.js";
import type { Refusal, RefusalCode } from "./codes.js";

export const COMMENTS_FORMAT = "focus-comments/v1";

/** Bounds of one draft: a comment box, not a document editor. */
export const COMMENT_LIMITS = {
  drafts: 500,
  body: 8_192,
  anchor: 128,
} as const;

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

export type DraftResult = { readonly ok: true; readonly draft: CommentDraft } | { readonly ok: false; readonly refusal: Refusal };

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

  add(input: DraftInput): DraftResult {
    if (!this.allowed.has(input.anchor)) {
      return refuse("COMMENT_ANCHOR_UNKNOWN", `/drafts/${this.drafts.length}/anchor`, `${input.anchor} is not an anchor of this dossier`);
    }
    if (input.anchor.length > COMMENT_LIMITS.anchor) {
      return refuse("COMMENT_BODY_INVALID", `/drafts/${this.drafts.length}/anchor`, `${input.anchor.length} characters exceed ${COMMENT_LIMITS.anchor}`);
    }
    const body = input.body.trim();
    if (body === "") return refuse("COMMENT_BODY_INVALID", `/drafts/${this.drafts.length}/body`, "an empty draft is not stored");
    if (body.length > COMMENT_LIMITS.body) {
      return refuse("COMMENT_BODY_INVALID", `/drafts/${this.drafts.length}/body`, `${body.length} characters exceed ${COMMENT_LIMITS.body}`);
    }
    if (this.drafts.length >= COMMENT_LIMITS.drafts) {
      return refuse("COMMENT_LIMIT_EXCEEDED", `/drafts/${this.drafts.length}`, `${this.drafts.length} drafts exceed ${COMMENT_LIMITS.drafts}`);
    }
    const draft: CommentDraft = {
      seq: this.nextSeq,
      anchor: input.anchor,
      component: input.component ?? this.components[input.anchor] ?? null,
      body,
      at: this.clock(),
    };
    this.nextSeq += 1;
    this.drafts = [...this.drafts, draft];
    return { ok: true, draft: { ...draft } };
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

const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9_-]*$/;
const SAFE_PLAIN =
  /^[A-Za-z0-9](?:[A-Za-z0-9 .,:;/%_+=<>()[\]-]*[A-Za-z0-9.%)\]])?$/;
const RESERVED = new Set(["true", "false", "null", "yes", "no", "on", "off", "~", ""]);
/**
 * Strings a reader could retype as numbers. A comment body of "42" must come
 * back as the string "42", so every numeric-looking shape is quoted: decimal,
 * exponent, hex/octal/binary prefixes, `.inf`/`.nan`, and the YAML 1.1
 * sexagesimal form ("1:30") that older readers still parse as a number.
 */
const NUMERIC_LIKE = /^[+-]?(?:(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|0[xob][0-9a-f_]+|\d[\d_]*(?::[0-5]?\d)+|\.(?:inf|nan))$/i;

function quote(text: string): string {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t")}"`;
}

/** A scalar is left plain only when no YAML 1.2 reader could see another type. */
export function yamlScalar(value: JsonValue): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : String(value);
  if (typeof value === "string") {
    if (value === "" || RESERVED.has(value.toLowerCase()) || NUMERIC_LIKE.test(value)) return quote(value);
    if (!SAFE_PLAIN.test(value) || value.startsWith("-") || value.startsWith("?") || value.startsWith(":")) return quote(value);
    return value;
  }
  throw new Error("yamlScalar received a non-scalar");
}

function keyOf(key: string): string {
  return PLAIN_KEY.test(key) ? key : quote(key);
}

/**
 * Deterministic block-style YAML for the closed export shape: mapping keys in
 * insertion order, sequences with `- ` items, no anchors, no flow style, no
 * wrapping, and a scalar quoting rule strict enough for YAML 1.2.
 */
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
 * line wrapping, and a scalar quoting rule strict enough for YAML 1.2 readers.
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
