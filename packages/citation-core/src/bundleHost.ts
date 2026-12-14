import type {
  CitationPolicyInfo,
  QueueItem,
  ResolvedCitation,
  ResolveSource,
  SourceProvenance,
  ValidatorEntity,
  ValidatorField,
  ValidatorHost,
  VerdictAction,
  VerdictIntent,
  VerdictResult,
} from "./contract.js";
import { INTENT_KEYS, judgedTarget, queueOf, validateIntent, type VerdictDraft, type VerdictInput } from "./validator.js";

/**
 * Bundle host (DESIGN cited-viewer §2.6, lot 12b): a client-side `ValidatorHost`
 * for a host with no server. A pure state machine: no DOM, no storage, no clock,
 * no digest. It does not reduce a ledger: it applies the closed six-row
 * projection below, and on reload Engram replays the ledger and its result wins.
 */

/**
 * The closed six-row projection of field state after an accepted intent
 * (§2.6, S:714-723). `revision` is the revision the intent was accepted at.
 * A value written offline is selected as `{ revision }` only: nothing is sealed
 * here, so it carries no digest. A confirm keeps the judged target as it is.
 */
export function projectField(field: ValidatorField, intent: VerdictIntent, revision: number): ValidatorField {
  const canCorrect = !field.readOnly && field.groupRole !== "presence";
  const afterValue: VerdictAction[] = canCorrect ? ["correct", "reject"] : ["reject"];
  const decided = { ...field, expectedRevision: revision, humanDecisionRevision: revision, status: "decided" as const };
  const written = { value: intent.value ?? null, valueRef: { revision }, by: "human" as const };
  switch (intent.action) {
    case "confirm": {
      const target = judgedTarget(field);
      if (target === null) return field;
      const by = field.humanSelectedValueRef !== null && field.effective !== null ? field.effective.by : "ai";
      return {
        ...decided,
        humanSelectedValueRef: target.valueRef,
        effective: { value: target.value, valueRef: target.valueRef, by },
        allowedActions: afterValue,
      };
    }
    case "correct":
      return { ...decided, humanSelectedValueRef: written.valueRef, effective: written, allowedActions: afterValue };
    case "reject":
      return { ...decided, humanSelectedValueRef: null, effective: null, allowedActions: ["enter-value"] };
    case "enter-value": {
      const allowedActions: VerdictAction[] = field.proposed === "not-shown" ? ["enter-value"] : afterValue;
      return { ...decided, humanSelectedValueRef: written.valueRef, effective: written, allowedActions };
    }
    case "uncertain":
    case "ask":
      return {
        ...field,
        expectedRevision: revision,
        humanDecisionRevision: null,
        humanSelectedValueRef: null,
        effective: null,
        status: "open-inquiry",
      };
  }
}

/** The index a "next unreviewed" jump lands on: after `index` first, then wrapping; never `index` itself. */
export function nextUnreviewedIndex(queue: readonly QueueItem[], index: number): number | null {
  const open = queue.flatMap((item, at) => (item.status === "reviewed" ? [] : [at]));
  return [...open.filter((at) => at > index), ...open.filter((at) => at < index)][0] ?? null;
}

/** The recorded intents as ledger text: a JSON array, one intent per element, keys in contract order. */
export function serializeLedger(intents: readonly VerdictIntent[]): string {
  const ordered = intents.map((intent) =>
    Object.fromEntries(INTENT_KEYS.flatMap((key) => (intent[key] === undefined ? [] : [[key, intent[key]]]))),
  );
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/** What a host with no server is given: entities already ordered, in the §2 shapes. */
export interface ValidatorBundle {
  entities: readonly ValidatorEntity[];
  sources: SourceProvenance[];
  citations: ResolvedCitation[];
  policy?: CitationPolicyInfo;
}

/** One draft of the journal: the frozen draft and what the reviewer entered so far. */
export interface JournalDraft {
  draft: VerdictDraft;
  input: VerdictInput;
}

/** What a reload needs: plain JSON, so the caller stores it where it likes. */
export interface BundleJournal {
  entityId: string | null;
  intents: VerdictIntent[];
  drafts: JournalDraft[];
}

export interface BundleHostOptions {
  resolveSource: ResolveSource;
  /** A journal saved by an earlier session over the same bundle. */
  journal?: BundleJournal;
  /** Called after every change of the journal. */
  onChange?: (journal: BundleJournal) => void;
}

export interface BundleHost extends ValidatorHost {
  /** Keeps a draft, one per field. It stays until its intent is accepted or it is discarded. */
  saveDraft(draft: VerdictDraft, input: VerdictInput): void;
  discardDraft(entityId: string, fieldKey: string): void;
  draftOf(entityId: string, fieldKey: string): JournalDraft | null;
  /** The accepted intents, in acceptance order. */
  recordedIntents(): VerdictIntent[];
  journal(): BundleJournal;
  /** `serializeLedger` over the recorded intents. */
  serializeLedger(): string;
}

/**
 * Builds the host. A journal is replayed over the bundle through the same
 * projection: recorded intents first, then drafts. It throws when a recorded
 * intent is refused, since the journal then belongs to another bundle.
 */
export function createBundleHost(bundle: ValidatorBundle, options: BundleHostOptions): BundleHost {
  const entities = bundle.entities.map((entity) => structuredClone(entity));
  const intents: VerdictIntent[] = [];
  const drafts = new Map<string, JournalDraft>();
  let index = 0;
  let queue = queueOf(entities);
  const slot = (entityId: string, fieldKey: string): string => JSON.stringify([entityId, fieldKey]);
  const journal = (): BundleJournal =>
    structuredClone({ entityId: entities[index]?.entityId ?? null, intents, drafts: [...drafts.values()] });
  const changed = (): void => options.onChange?.(journal());

  /** Applies one intent to the entities, or says why not. Never touches the journal. */
  const apply = (intent: VerdictIntent): VerdictResult => {
    const entity = entities.find((candidate) => candidate.entityId === intent.entityId);
    const group = entity?.groups.find((candidate) => candidate.fields.some((f) => f.fieldKey === intent.fieldKey));
    const at = group?.fields.findIndex((f) => f.fieldKey === intent.fieldKey) ?? -1;
    const field = group?.fields[at];
    if (entity === undefined || group === undefined || field === undefined) {
      return { status: "failed", message: "intent: no such field in the bundle" };
    }
    if (intent.expectedRevision !== field.expectedRevision) {
      return { status: "conflict", currentRevision: field.expectedRevision };
    }
    const check = validateIntent(field, intent, { entityId: entity.entityId, citations: bundle.citations });
    if (!check.ok) return { status: "failed", message: check.problems.join("; ") };
    const revision = field.expectedRevision + 1;
    group.fields[at] = projectField(field, intent, revision);
    intents.push(structuredClone(intent));
    queue = queueOf(entities);
    return { status: "accepted", revision };
  };

  for (const intent of options.journal?.intents ?? []) {
    const result = apply(intent);
    if (result.status !== "accepted") throw new Error("bundle host: the journal does not replay over this bundle");
  }
  for (const entry of options.journal?.drafts ?? []) {
    drafts.set(slot(entry.draft.entityId, entry.draft.fieldKey), structuredClone(entry));
  }
  index = Math.max(0, entities.findIndex((entity) => entity.entityId === options.journal?.entityId));

  return {
    get entity(): ValidatorEntity {
      const entity = entities[index];
      if (entity === undefined) throw new Error("bundle host: the bundle has no entity");
      return entity;
    },
    get queue(): QueueItem[] {
      return queue;
    },
    sources: bundle.sources,
    citations: bundle.citations,
    ...(bundle.policy === undefined ? {} : { policy: bundle.policy }),
    resolveSource: options.resolveSource,
    async submitVerdict(intent: VerdictIntent, signal: AbortSignal): Promise<VerdictResult> {
      if (signal.aborted) return { status: "failed", message: "aborted" };
      const result = apply(intent);
      if (result.status !== "accepted") return result; // the draft is kept (§2.6)
      const key = slot(intent.entityId, intent.fieldKey);
      const own = drafts.get(key)?.draft;
      // Only the draft this intent was built from is done; a draft of another moment stays.
      if (own?.action === intent.action && own.expectedRevision === intent.expectedRevision) drafts.delete(key);
      changed();
      return result;
    },
    navigate(target): void {
      const to =
        target === "previous"
          ? index - 1
          : target === "next"
            ? index + 1
            : target === "next-unreviewed"
              ? (nextUnreviewedIndex(queue, index) ?? index)
              : entities.findIndex((entity) => entity.entityId === target.entityId);
      if (to < 0 || to >= entities.length || to === index) return;
      index = to;
      changed();
    },
    saveDraft(draft, input): void {
      drafts.set(slot(draft.entityId, draft.fieldKey), structuredClone({ draft, input }));
      changed();
    },
    discardDraft(entityId, fieldKey): void {
      if (drafts.delete(slot(entityId, fieldKey))) changed();
    },
    draftOf: (entityId, fieldKey) => structuredClone(drafts.get(slot(entityId, fieldKey)) ?? null),
    recordedIntents: () => structuredClone(intents),
    journal,
    serializeLedger: () => serializeLedger(intents),
  };
}
