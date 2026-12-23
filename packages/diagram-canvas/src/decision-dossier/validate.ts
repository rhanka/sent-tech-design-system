/**
 * Structural validation. Structure is mandatory; lengths are advice and never
 * block a dossier (owner decision, 21/12).
 */

import { isSafeImageUrl } from "./sanitize.js";
import type { DossierBuiltInVisualKind, DossierDocument } from "./types.js";

export type DossierIssueCode =
  | "not-an-object"
  | "not-a-list"
  | "missing-text"
  | "invalid-text"
  | "invalid-id"
  | "duplicate-id"
  | "no-question"
  | "no-option"
  | "unknown-recommendation"
  | "unknown-visual"
  | "invalid-scene"
  | "unsafe-url"
  | "invalid-size";

export interface DossierIssue {
  readonly code: DossierIssueCode;
  /** JSON path of the faulty value, for example `questions[0].options[1].label`. */
  readonly path: string;
  readonly message: string;
}

export interface DossierAdvice {
  readonly code: "long-text" | "single-option" | "no-visual";
  readonly path: string;
  readonly message: string;
}

export type DossierValidation =
  | { readonly ok: true; readonly document: DossierDocument; readonly issues: readonly []; readonly advice: readonly DossierAdvice[] }
  | { readonly ok: false; readonly issues: readonly DossierIssue[]; readonly advice: readonly DossierAdvice[] };

export interface DossierValidationOptions {
  /** Kinds the host added to the renderer registry, besides the built-in ones. */
  readonly visualKinds?: readonly string[];
}

export const DOSSIER_VISUAL_KINDS: readonly DossierBuiltInVisualKind[] = ["diagram", "chart", "image", "component"];

/** Advised lengths, in characters. */
export const DOSSIER_ADVISED_LENGTHS = { title: 120, question: 200, label: 100, body: 1200 } as const;

/** Thrown by the controller when the structure of a document is invalid. */
export class DossierStructureError extends Error {
  readonly issues: readonly DossierIssue[];
  constructor(issues: readonly DossierIssue[]) {
    super(`Invalid decision dossier: ${issues.map(({ path, message }) => `${path}: ${message}`).join("; ")}`);
    this.name = "DossierStructureError";
    this.issues = issues;
  }
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
type Fields = { readonly [key: string]: unknown };
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);

export function validateDossier(input: unknown, options: DossierValidationOptions = {}): DossierValidation {
  const issues: DossierIssue[] = [];
  const advice: DossierAdvice[] = [];
  const ids = new Set<string>();
  const customKinds = new Set(options.visualKinds ?? []);
  const issue = (code: DossierIssueCode, path: string, message: string): void => { issues.push({ code, path, message }); };

  const text = (owner: Fields, key: string, path: string, required: boolean, advised?: number): void => {
    const value = owner[key];
    const at = path === "" ? key : `${path}.${key}`;
    if (value === undefined && !required) return;
    if (value !== undefined && typeof value !== "string") issue("invalid-text", at, "must be text");
    else if (required && (value === undefined || value.trim() === "")) issue("missing-text", at, "is required");
    else if (advised !== undefined && value !== undefined && value.length > advised) {
      advice.push({ code: "long-text", path: at, message: `${value.length} characters; ${advised} or fewer read better` });
    }
  };
  const identify = (owner: Fields, path: string, scope: Set<string> = ids): void => {
    const { id } = owner;
    if (typeof id !== "string" || !ID.test(id)) issue("invalid-id", `${path}.id`, "must start with a letter or a digit and use only letters, digits and . _ : -");
    else if (scope.has(id)) issue("duplicate-id", `${path}.id`, `"${id}" is already used`);
    else scope.add(id);
  };
  const each = (value: unknown, path: string, visit: (entry: Fields, path: string) => void): number => {
    if (value === undefined) return 0;
    if (!Array.isArray(value)) {
      issue("not-a-list", path, "must be a list");
      return 0;
    }
    value.forEach((entry: unknown, index) => {
      if (isObject(entry)) visit(entry, `${path}[${index}]`);
      else issue("not-an-object", `${path}[${index}]`, "must be an object");
    });
    return value.length;
  };
  const optionalObject = (owner: Fields, key: string, path: string): void => {
    if (owner[key] !== undefined && !isObject(owner[key])) issue("not-an-object", `${path}.${key}`, "must be an object");
  };

  const visual = (entry: Fields, path: string): void => {
    identify(entry, path);
    text(entry, "caption", path, false);
    const { kind } = entry;
    text(entry, "title", path, kind === "diagram" || kind === "chart");
    if (kind === "diagram") {
      const { scene, collapsed } = entry;
      if (!isObject(scene) || !Array.isArray(scene["profileRefs"]) || !isObject(scene["entities"]) || !isObject(scene["relations"])) {
        issue("invalid-scene", `${path}.scene`, "must be a semantic document with profileRefs, entities and relations");
      }
      for (const key of ["view", "presentation", "hints"]) optionalObject(entry, key, path);
      if (collapsed !== undefined && (!Array.isArray(collapsed) || collapsed.some((id) => typeof id !== "string"))) {
        issue("not-a-list", `${path}.collapsed`, "must be a list of occurrence ids");
      }
    } else if (kind === "chart") {
      text(entry, "chart", path, true);
      if (!isObject(entry["props"])) issue("not-an-object", `${path}.props`, "must be an object");
    } else if (kind === "image") {
      text(entry, "src", path, true);
      text(entry, "alt", path, true);
      const { src } = entry;
      if (typeof src === "string" && src.trim() !== "" && !isSafeImageUrl(src)) {
        issue("unsafe-url", `${path}.src`, "must be an http(s), blob, relative or base64 raster image URL");
      }
      for (const key of ["width", "height"]) {
        const size = entry[key];
        if (size !== undefined && !(typeof size === "number" && Number.isFinite(size) && size > 0)) {
          issue("invalid-size", `${path}.${key}`, "must be a positive number");
        }
      }
    } else if (kind === "component") {
      text(entry, "name", path, true);
      optionalObject(entry, "props", path);
    } else if (typeof kind !== "string" || !customKinds.has(kind)) {
      issue("unknown-visual", `${path}.kind`, `no renderer is registered for ${JSON.stringify(kind) ?? "a missing kind"}`);
    }
  };
  /** Validates the block and returns its number of visuals. */
  const block = (owner: Fields, path: string): number => {
    text(owner, "body", path, false, DOSSIER_ADVISED_LENGTHS.body);
    return each(owner["visuals"], path === "" ? "visuals" : `${path}.visuals`, visual);
  };

  if (!isObject(input)) {
    issue("not-an-object", "", "the dossier must be an object");
    return { ok: false, issues, advice };
  }
  text(input, "ref", "", true);
  text(input, "cursor", "", false);
  text(input, "title", "", true, DOSSIER_ADVISED_LENGTHS.title);
  text(input, "subject", "", false, DOSSIER_ADVISED_LENGTHS.body);
  if (input["context"] !== undefined) {
    if (isObject(input["context"])) block(input["context"], "context");
    else issue("not-an-object", "context", "must be an object");
  }

  const questions = each(input["questions"], "questions", (question, path) => {
    identify(question, path);
    text(question, "question", path, true, DOSSIER_ADVISED_LENGTHS.question);
    text(question, "shortTitle", path, false, DOSSIER_ADVISED_LENGTHS.label);
    text(question, "recommendation", path, false, DOSSIER_ADVISED_LENGTHS.body);
    let visuals = block(question, path);
    const optionIds = new Set<string>();
    const count = each(question["options"], `${path}.options`, (option, optionPath) => {
      identify(option, optionPath, optionIds);
      text(option, "label", optionPath, true, DOSSIER_ADVISED_LENGTHS.label);
      text(option, "consequence", optionPath, false, DOSSIER_ADVISED_LENGTHS.body);
      visuals += block(option, optionPath);
    });
    if (count === 0) issue("no-option", `${path}.options`, "needs at least one option");
    else if (count === 1) advice.push({ code: "single-option", path: `${path}.options`, message: "a single option leaves nothing to decide" });
    if (visuals === 0) advice.push({ code: "no-visual", path, message: "a visual under the question or its options helps the reader" });
    const recommended = question["recommendedOptionId"];
    if (recommended !== undefined && !(typeof recommended === "string" && optionIds.has(recommended))) {
      issue("unknown-recommendation", `${path}.recommendedOptionId`, "must name an option of this question");
    }
  });
  if (questions === 0) issue("no-question", "questions", "needs at least one question");

  each(input["annexes"], "annexes", (annex, path) => {
    identify(annex, path);
    text(annex, "title", path, true, DOSSIER_ADVISED_LENGTHS.title);
    block(annex, path);
  });

  return issues.length > 0
    ? { ok: false, issues, advice }
    : { ok: true, document: input as unknown as DossierDocument, issues: [], advice };
}
