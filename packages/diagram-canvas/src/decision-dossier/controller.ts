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
  readonly comments: Readonly<Record<string, string>>;
  readonly generalComment: string;
  readonly unanswered: number;
  /** Questions answered with another option than the recommended one. */
  readonly offRecommendation: number;
  readonly storageStatus: DossierStorageStatus;
}

export interface DossierControllerOptions {
  readonly document: unknown;
  /** Kinds the host added to the renderer registry. */
  readonly visualKinds?: readonly string[];
  readonly storage?: DossierStorage | undefined;
  /** Defaults to a key made of the dossier reference and round. */
  readonly storageKey?: string | undefined;
  readonly readOnly?: boolean | undefined;
  /** `recommended` (default) starts on the recommended options; `none` starts empty. */
  readonly initialChoice?: "recommended" | "none" | undefined;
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
  setComment(questionId: string, comment: string): void;
  setGeneralComment(comment: string): void;
  /** Puts every question that has a recommendation back on it. */
  resetToRecommended(): void;
  setReadOnly(readOnly: boolean): void;
  answer(): DossierAnswer;
  yaml(): string;
  /** Emits `onAnswer`. Returns `undefined` in read-only mode. */
  submit(): DossierAnswerIntent | undefined;
  destroy(): void;
}

const GENERAL = "general";
const isPromise = <T>(value: T | Promise<T>): value is Promise<T> =>
  typeof (value as { then?: unknown } | null | undefined)?.then === "function";
const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null ? (value as Readonly<Record<string, unknown>>) : {};

export function dossierStorageKey(document: DossierDocument): string {
  return `sentropic:dossier:${document.ref}:${document.cursor ?? ""}`;
}

export function createDecisionDossierController(options: DossierControllerOptions): DossierController {
  const validation = validateDossier(options.document, options.visualKinds === undefined ? {} : { visualKinds: options.visualKinds });
  if (!validation.ok) throw new DossierStructureError(validation.issues);
  const { document } = validation;
  const { storage, onAnswer } = options;
  const storageKey = options.storageKey ?? dossierStorageKey(document);
  const questions = new Map(document.questions.map((question) => [question.id, question] as const));
  const listeners = new Set<(state: DossierState) => void>();
  /** Choices the reader made. A default stays a default and is not stored. */
  const chosen = new Map<string, string>();
  const comments = new Map<string, string>();
  let generalComment = "";
  let readOnly = options.readOnly ?? false;
  let storageStatus: DossierStorageStatus = storage === undefined ? "none" : "idle";
  let restored = false;
  let destroyed = false;
  /** Fields edited before the stored draft arrived. */
  const edited = new Set<string>();
  let queued: string | undefined;
  let saving = false;

  const choiceOf = (questionId: string): string | null =>
    chosen.get(questionId) ??
    (options.initialChoice === "none" ? undefined : questions.get(questionId)?.recommendedOptionId) ?? null;

  const snapshot = (): DossierState => {
    const choices = document.questions.map(({ id }) => [id, choiceOf(id)] as const);
    return Object.freeze({
      readOnly,
      choices: Object.freeze(Object.fromEntries(choices)),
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
    for (const listener of [...listeners]) listener(state);
  };
  const setStatus = (status: DossierStorageStatus): void => {
    if (storageStatus === status) return;
    storageStatus = status;
    publish();
  };

  /** One save at a time; only the latest draft waits. */
  const flush = (): void => {
    while (storage !== undefined && queued !== undefined && !saving) {
      const value = queued;
      queued = undefined;
      try {
        const result = storage.save(storageKey, value);
        if (isPromise(result)) {
          saving = true;
          const settle = (status: DossierStorageStatus) => (): void => {
            saving = false;
            setStatus(status);
            flush();
          };
          result.then(settle("ready"), settle("failed"));
        } else setStatus("ready");
      } catch {
        setStatus("failed");
      }
    }
  };
  const persist = (): void => {
    if (storage === undefined || !restored) return;
    queued = JSON.stringify({ version: 1, choices: Object.fromEntries(chosen), comments: Object.fromEntries(comments), generalComment });
    flush();
  };

  const applyDraft = (raw: string | null): void => {
    if (raw !== null) {
      const draft = fieldsOf(JSON.parse(raw));
      for (const [id, optionId] of Object.entries(fieldsOf(draft["choices"]))) {
        // The dossier may have changed since: an unknown option is ignored.
        const option = questions.get(id)?.options.find((candidate) => candidate.id === optionId);
        if (option !== undefined && !edited.has(`choice:${id}`)) chosen.set(id, option.id);
      }
      for (const [id, comment] of Object.entries(fieldsOf(draft["comments"]))) {
        if (questions.has(id) && typeof comment === "string" && !edited.has(`comment:${id}`)) comments.set(id, comment);
      }
      if (typeof draft["generalComment"] === "string" && !edited.has(GENERAL)) generalComment = draft["generalComment"];
    }
  };
  const finishRestore = (raw: string | null, failed: boolean): void => {
    if (destroyed || restored) return;
    let status: DossierStorageStatus = failed ? "failed" : "ready";
    try {
      applyDraft(raw);
    } catch {
      status = "failed";
    }
    restored = true;
    storageStatus = status;
    publish();
    if (edited.size > 0) persist();
  };
  const restore = (): void => {
    if (storage === undefined || storageStatus !== "idle" || readOnly || destroyed) return;
    storageStatus = "loading";
    try {
      const result = storage.load(storageKey);
      if (isPromise(result)) {
        publish();
        result.then((raw) => finishRestore(raw, false), () => finishRestore(null, true));
      } else finishRestore(result, false);
    } catch {
      finishRestore(null, true);
    }
  };

  const edit = (field: string, apply: () => void): void => {
    if (readOnly || destroyed) return;
    apply();
    if (storage !== undefined && !restored) edited.add(field);
    // The stored draft is read before the first save, so that no save erases it.
    if (storageStatus === "idle") {
      restore();
      return;
    }
    publish();
    persist();
  };
  const questionOf = (questionId: string) => {
    const question = questions.get(questionId);
    if (question === undefined) throw new RangeError(`Unknown question "${questionId}"`);
    return question;
  };

  const answer = (): DossierAnswer => ({
    ref: document.ref,
    ...(document.cursor === undefined ? {} : { cursor: document.cursor }),
    questions: document.questions.map(({ id }) => ({ questionId: id, optionId: choiceOf(id), comment: comments.get(id) ?? "" })),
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
      if (!questionOf(questionId).options.some(({ id }) => id === optionId)) {
        throw new RangeError(`Unknown option "${optionId}" for question "${questionId}"`);
      }
      edit(`choice:${questionId}`, () => { chosen.set(questionId, optionId); });
    },
    setComment(questionId, comment) {
      questionOf(questionId);
      edit(`comment:${questionId}`, () => { comments.set(questionId, comment); });
    },
    setGeneralComment(comment) {
      edit(GENERAL, () => { generalComment = comment; });
    },
    resetToRecommended() {
      for (const { id, recommendedOptionId } of document.questions) {
        if (recommendedOptionId !== undefined) edit(`choice:${id}`, () => { chosen.set(id, recommendedOptionId); });
      }
    },
    setReadOnly(next) {
      if (readOnly === next || destroyed) return;
      readOnly = next;
      publish();
    },
    answer,
    yaml,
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
