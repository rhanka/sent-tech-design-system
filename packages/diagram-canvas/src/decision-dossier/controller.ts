/**
 * The headless decision dossier. It has no DOM and no framework: a wrapper
 * subscribes, renders `getState()` and calls the setters. Each state is a new
 * frozen object, which suits a Svelte rune, a Vue `shallowRef` or a signal.
 */

import type { DossierAnswer, DossierDocument } from "./types.js";
import { DossierStructureError, validateDossier } from "./validate.js";
import { dossierAnswerYaml } from "./yaml.js";

/** Where the host keeps the draft. Both methods may be asynchronous. */
export interface DossierStorage {
  load(key: string): string | null | Promise<string | null>;
  save(key: string, value: string): void | Promise<void>;
}

/** `none`: no storage. `idle`: not restored yet. `failed`: the draft is only in memory. */
export type DossierStorageStatus = "none" | "idle" | "loading" | "ready" | "failed";

export interface DossierAnswerIntent {
  readonly answer: DossierAnswer;
  readonly yaml: string;
}

export interface DossierState {
  readonly readOnly: boolean;
  /** The current option of every question; `null` without a choice. */
  readonly choices: Readonly<Record<string, string | null>>;
  /** Questions that sit on a default the reader has not confirmed. */
  readonly preselected: readonly string[];
  readonly comments: Readonly<Record<string, string>>;
  readonly generalComment: string;
  readonly unanswered: number;
  /** Questions answered with another option than the recommended one. */
  readonly offRecommendation: number;
  readonly storageStatus: DossierStorageStatus;
}

/** What the reader entered, to hand over to the controller that replaces this one. */
export interface DossierDraft {
  readonly ref: string;
  /** `null` is a choice the reader cleared. */
  readonly choices: Readonly<Record<string, string | null>>;
  readonly comments: Readonly<Record<string, string>>;
  readonly generalComment: string;
  /** Fields the reader edited here. They win over a stored draft. */
  readonly touched: readonly string[];
}

export interface DossierControllerOptions {
  readonly document: unknown;
  /** Kinds the host added to the renderer registry. */
  readonly visualKinds?: readonly string[];
  readonly storage?: DossierStorage | undefined;
  /** Defaults to a key made of the dossier reference and round. */
  readonly storageKey?: string | undefined;
  readonly readOnly?: boolean | undefined;
  /**
   * `none` (default) starts without a choice. `recommended` preselects the
   * recommended options, and the answer marks each one the reader left as is.
   */
  readonly initialChoice?: "recommended" | "none" | undefined;
  /**
   * The `draft()` of the controller this one replaces. It is applied when both
   * dossiers have the same `ref`, for the questions and options that remain.
   */
  readonly draft?: DossierDraft | undefined;
  /** The reader hands the answer over. Never called in read-only mode. */
  readonly onAnswer?: ((intent: DossierAnswerIntent) => void) | undefined;
}

export interface DossierController {
  readonly document: DossierDocument;
  getState(): DossierState;
  /** Calls the listener after each change, not at subscription. */
  subscribe(listener: (state: DossierState) => void): () => void;
  /** Loads the stored draft once. Values the reader already edited are kept. */
  restore(): void;
  choose(questionId: string, optionId: string): void;
  /** Puts the question back to unanswered. */
  clearChoice(questionId: string): void;
  setComment(questionId: string, comment: string): void;
  setGeneralComment(comment: string): void;
  /** Puts every question that has a recommendation back on it. */
  resetToRecommended(): void;
  /** Read-only mode ignores every change. The stored draft is still read, to show the choices. */
  setReadOnly(readOnly: boolean): void;
  answer(): DossierAnswer;
  yaml(): string;
  draft(): DossierDraft;
  /** Emits `onAnswer`. Returns `undefined` in read-only mode. */
  submit(): DossierAnswerIntent | undefined;
  destroy(): void;
}

const GENERAL = "general";
const DRAFT_VERSION = 1;
const isPromise = <T>(value: T | Promise<T>): value is Promise<T> =>
  typeof (value as { then?: unknown } | null | undefined)?.then === "function";
const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null ? (value as Readonly<Record<string, unknown>>) : {};

export function dossierStorageKey(document: DossierDocument): string {
  return `sentropic:dossier:${document.ref}:${document.cursor ?? ""}`;
}

interface SaveLane {
  queued: { readonly value: string; settled(status: "ready" | "failed", late: boolean): void } | undefined;
  saving: boolean;
}

/** Shared by the controllers of one draft: after a replacement, an older save cannot land on a newer one. */
const lanes = new WeakMap<DossierStorage, Map<string, SaveLane>>();
function laneOf(storage: DossierStorage, key: string): SaveLane {
  const byKey = lanes.get(storage) ?? new Map<string, SaveLane>();
  lanes.set(storage, byKey);
  const lane = byKey.get(key) ?? { queued: undefined, saving: false };
  byKey.set(key, lane);
  return lane;
}

/** One save at a time; only the latest draft waits. */
function flush(storage: DossierStorage, key: string, lane: SaveLane): void {
  while (lane.queued !== undefined && !lane.saving) {
    const { value, settled } = lane.queued;
    lane.queued = undefined;
    try {
      const result = storage.save(key, value);
      if (isPromise(result)) {
        lane.saving = true;
        const settle = (status: "ready" | "failed") => (): void => {
          lane.saving = false;
          flush(storage, key, lane);
          settled(status, true);
        };
        result.then(settle("ready"), settle("failed"));
      } else settled("ready", false);
    } catch {
      settled("failed", false);
    }
  }
}

/** The questions and options are copied: a host that edits its document later cannot desynchronize the answer. */
const ownCopy = (source: DossierDocument): DossierDocument => ({
  ...source,
  questions: source.questions.map((question) => ({ ...question, options: question.options.map((option) => ({ ...option })) })),
});

export function createDecisionDossierController(options: DossierControllerOptions): DossierController {
  const validation = validateDossier(options.document, options.visualKinds === undefined ? {} : { visualKinds: options.visualKinds });
  if (!validation.ok) throw new DossierStructureError(validation.issues);
  const document = ownCopy(validation.document);
  const { storage, onAnswer } = options;
  const storageKey = options.storageKey ?? dossierStorageKey(document);
  const questions = new Map(document.questions.map((question) => [question.id, question] as const));
  const listeners = new Set<(state: DossierState) => void>();
  /** Choices the reader made, `null` once cleared. A default stays a default and is not stored. */
  const chosen = new Map<string, string | null>();
  const comments = new Map<string, string>();
  let generalComment = "";
  let readOnly = options.readOnly ?? false;
  let storageStatus: DossierStorageStatus = storage === undefined ? "none" : "idle";
  let restored = false;
  let destroyed = false;
  /** Fields the reader edited: a stored draft that arrives later does not replace them. */
  const touched = new Set<string>();
  /** A newer version of this module wrote the stored draft: never overwrite it. */
  let locked = false;

  const choiceOf = (questionId: string): string | null => {
    const choice = chosen.get(questionId);
    if (choice !== undefined) return choice;
    return (options.initialChoice === "recommended" ? questions.get(questionId)?.recommendedOptionId : undefined) ?? null;
  };
  const isPreselected = (questionId: string): boolean => !chosen.has(questionId) && choiceOf(questionId) !== null;

  /** Copies the entries that still fit this document, except those `skip` names. */
  const adopt = (draft: Readonly<Record<string, unknown>>, skip: ReadonlySet<string>): void => {
    for (const [id, optionId] of Object.entries(fieldsOf(draft["choices"]))) {
      const question = questions.get(id);
      if (question === undefined || skip.has(`choice:${id}`)) continue;
      const option = question.options.find((candidate) => candidate.id === optionId);
      if (option !== undefined || optionId === null) chosen.set(id, option?.id ?? null);
    }
    for (const [id, comment] of Object.entries(fieldsOf(draft["comments"]))) {
      if (questions.has(id) && typeof comment === "string" && !skip.has(`comment:${id}`)) comments.set(id, comment);
    }
    if (typeof draft["generalComment"] === "string" && !skip.has(GENERAL)) generalComment = draft["generalComment"];
  };
  if (options.draft !== undefined && options.draft.ref === document.ref) {
    adopt(fieldsOf(options.draft), touched);
    for (const field of options.draft.touched) {
      const [kind, id] = [field.slice(0, field.indexOf(":")), field.slice(field.indexOf(":") + 1)];
      if (field === GENERAL || (kind === "choice" ? chosen.has(id) : comments.has(id))) touched.add(field);
    }
  }

  const snapshot = (): DossierState => {
    const choices = document.questions.map(({ id }) => [id, choiceOf(id)] as const);
    return Object.freeze({
      readOnly,
      choices: Object.freeze(Object.fromEntries(choices)),
      preselected: Object.freeze(choices.filter(([id]) => isPreselected(id)).map(([id]) => id)),
      comments: Object.freeze(Object.fromEntries(document.questions.map(({ id }) => [id, comments.get(id) ?? ""]))),
      generalComment,
      unanswered: choices.filter(([, choice]) => choice === null).length,
      offRecommendation: choices.filter(([id, choice]) => {
        const recommended = questions.get(id)?.recommendedOptionId;
        return choice !== null && recommended !== undefined && choice !== recommended;
      }).length,
      storageStatus,
    });
  };
  let state = snapshot();
  const publish = (): void => {
    if (destroyed) return;
    state = snapshot();
    // Every listener hears the change, then the first error reaches the caller.
    const errors: unknown[] = [];
    for (const listener of [...listeners]) {
      try {
        listener(state);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) throw errors[0];
  };

  const persist = (): void => {
    if (storage === undefined || !restored || locked) return;
    const lane = laneOf(storage, storageKey);
    lane.queued = {
      value: JSON.stringify({ version: DRAFT_VERSION, choices: Object.fromEntries(chosen), comments: Object.fromEntries(comments), generalComment }),
      // The caller publishes a synchronous result itself.
      settled(status, late) {
        const changed = storageStatus !== status;
        storageStatus = status;
        if (late && changed) publish();
      },
    };
    flush(storage, storageKey, lane);
  };

  /** `false` when the stored text is not a draft this version can read. */
  const applyStored = (raw: string | null): boolean => {
    if (raw === null) return true;
    try {
      const draft = fieldsOf(JSON.parse(raw));
      const version = draft["version"];
      locked = typeof version === "number" && version > DRAFT_VERSION;
      if (version !== DRAFT_VERSION) return false;
      adopt(draft, touched);
      return true;
    } catch {
      return false;
    }
  };
  const finishRestore = (raw: string | null, loaded: boolean): void => {
    if (destroyed || restored) return;
    storageStatus = applyStored(raw) && loaded ? "ready" : "failed";
    restored = true;
    // Saved before the listeners run: one that throws cannot cost the reader a comment.
    if (touched.size > 0) persist();
    publish();
  };
  const restore = (): void => {
    if (storage === undefined || storageStatus !== "idle" || destroyed) return;
    storageStatus = "loading";
    let result: string | null | Promise<string | null>;
    try {
      result = storage.load(storageKey);
    } catch {
      finishRestore(null, false);
      return;
    }
    if (!isPromise(result)) {
      finishRestore(result, true);
      return;
    }
    result.then((raw) => finishRestore(raw, true), () => finishRestore(null, false));
    publish();
  };

  const accepts = (): boolean => !readOnly && !destroyed;
  const edit = (fields: readonly string[], apply: () => void): void => {
    if (fields.length === 0) return;
    apply();
    for (const field of fields) touched.add(field);
    // The stored draft is read before the first save, so that no save erases it.
    if (storageStatus === "idle") {
      restore();
      return;
    }
    persist();
    publish();
  };
  const questionOf = (questionId: string) => {
    const question = questions.get(questionId);
    if (question === undefined) throw new RangeError(`Unknown question "${questionId}"`);
    return question;
  };

  const answer = (): DossierAnswer => ({
    ref: document.ref,
    ...(document.cursor === undefined ? {} : { cursor: document.cursor }),
    questions: document.questions.map(({ id }) => ({
      questionId: id,
      optionId: choiceOf(id),
      ...(isPreselected(id) ? { preselected: true as const } : {}),
      comment: comments.get(id) ?? "",
    })),
    generalComment,
  });
  const yaml = (): string => dossierAnswerYaml(document, answer());

  return {
    document,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    restore,
    choose(questionId, optionId) {
      if (!accepts()) return;
      if (!questionOf(questionId).options.some(({ id }) => id === optionId)) {
        throw new RangeError(`Unknown option "${optionId}" for question "${questionId}"`);
      }
      edit([`choice:${questionId}`], () => { chosen.set(questionId, optionId); });
    },
    clearChoice(questionId) {
      if (!accepts()) return;
      questionOf(questionId);
      edit([`choice:${questionId}`], () => { chosen.set(questionId, null); });
    },
    setComment(questionId, comment) {
      if (!accepts()) return;
      questionOf(questionId);
      edit([`comment:${questionId}`], () => { comments.set(questionId, comment); });
    },
    setGeneralComment(comment) {
      if (accepts()) edit([GENERAL], () => { generalComment = comment; });
    },
    resetToRecommended() {
      if (!accepts()) return;
      const recommended = document.questions.flatMap(({ id, recommendedOptionId }) =>
        recommendedOptionId === undefined ? [] : [[id, recommendedOptionId] as const]);
      edit(recommended.map(([id]) => `choice:${id}`), () => {
        for (const [id, optionId] of recommended) chosen.set(id, optionId);
      });
    },
    setReadOnly(next) {
      if (readOnly === next || destroyed) return;
      readOnly = next;
      publish();
    },
    answer,
    yaml,
    draft: () => ({
      ref: document.ref,
      choices: Object.fromEntries(chosen),
      comments: Object.fromEntries(comments),
      generalComment,
      touched: [...touched],
    }),
    submit() {
      if (readOnly || destroyed) return undefined;
      const intent = { answer: answer(), yaml: yaml() };
      onAnswer?.(intent);
      return intent;
    },
    destroy() {
      destroyed = true;
      listeners.clear();
    },
  };
}
