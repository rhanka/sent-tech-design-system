/**
 * Shared types for the chat "code mode" surfaces (ChatToolCall,
 * ChatPermissionRequest, ChatTerminalOutput, ChatSessionList,
 * ChatCodeWorkspace and the `blocks` API of ChatMessage).
 *
 * The shapes extend the normalized `ChatMessageBlock` of
 * `docs/chat-ui-contract.md` (text / tool-call / permission) with the
 * optional presentation fields the code-mode surfaces render. Every extra
 * field is optional, so a contract-only payload stays valid.
 */
export type ChatMessageStatus = "pending" | "processing" | "completed" | "failed";
export type ChatMessageRole = "user" | "assistant" | "system" | "tool";
export type ChatMessageVariant = "bubble" | "code";

/** Tool-call lifecycle shown by ChatToolCall. */
export type ChatToolCallStatus = "pending" | "running" | "completed" | "failed";

/** Accepts both the tool-call vocabulary and the contract message status. */
export type ChatToolCallStatusInput = ChatToolCallStatus | ChatMessageStatus;

/** Visual weight of a permission choice button. */
export type ChatPermissionChoiceVariant = "primary" | "secondary" | "ghost" | "danger";

/**
 * Native consequence of a choice. `deny` lets the turn continue; `interrupt`
 * refuses and stops the turn (Codex `cancel`). Any other value is unsupported.
 */
export type ChatPermissionEffect = "allow" | "deny" | "interrupt";

/**
 * How long a choice applies. `once` covers this call only; every other
 * lifetime is reusable and goes through the terms review step.
 * `persistent` covers future sessions (a durable rule or a recorded denial).
 */
export type ChatPermissionLifetime = "once" | "turn" | "session" | "persistent";

/**
 * Delivery of the emitted answer. `pending` follows HTTP 202. `applied` means
 * the device delivered the answer (a delivered denial is `applied`), `denied`
 * means the broker or device refused the delivery, `uncertain` means the
 * result is unknown and must be reconciled on the device.
 */
export type ChatPermissionOutcome = "pending" | "applied" | "denied" | "uncertain";

/** What the CLI actually saved, reported separately from delivery. Only a verified readback is `saved`. */
export type ChatPermissionPersistence = "saved" | "not_saved" | "uncertain" | "not_applicable";

/**
 * One entry of `approval_required.choices[]`, in CLI order. A structured entry
 * carries an opaque `choiceId`; legacy entries carry `value` (contract
 * `choices: string[]`).
 */
export interface ChatPermissionChoice {
  /** Opaque request-local id. Emitted unchanged; never interpreted. */
  choiceId?: string;
  /** Legacy value, used only when `choiceId` is absent. */
  value?: string;
  /** CLI label. Always displayed when present; the DS label table only fills a missing label. */
  label?: string;
  effect?: ChatPermissionEffect;
  lifetime?: ChatPermissionLifetime;
  /** Scope summary from the CLI ("this command", "all tools of server x"). */
  scope?: string;
  /** Exact commands, prefixes, paths, tools or patterns a reusable choice covers. */
  subjects?: string[];
  /** Account, workspace or space the rule applies to. */
  account?: string;
  /** Where the rule lives (session memory, project settings, user policy file…). */
  destination?: string;
  /** Effect on other pending requests, as reported by the adapter. */
  affects?: string;
  variant?: ChatPermissionChoiceVariant;
}

/** A choice ready to render: `value` is the emitted id, `label` the displayed text. */
export interface ChatPermissionResolvedChoice extends ChatPermissionChoice {
  value: string;
  label: string;
  /** Any lifetime other than `once`: opens the terms review first. */
  reusable: boolean;
}

/** Why a request is left to the device. `host` is a host-supplied reason. */
export type ChatPermissionFallbackReason =
  | "host" | "no-choices" | "invalid-choice" | "missing-detail" | "missing-scope" | "no-responder";

/** FR or EN copy for ChatPermissionRequest / st-chat-permission-request. */
export interface ChatPermissionLabels {
  title: string;
  tool: string;
  decision: string;
  choices: string;
  pending: string;
  expired: string;
  /** Read-only action shown when the request cannot be answered here. */
  fallbackAction: string;
  fallbackReasons: {
    "no-choices": string; "invalid-choice": string; "missing-detail": string; "missing-scope": string; "no-responder": string;
  };
  reviewTitle: string;
  confirm: string;
  back: string;
  device: string;
  session: string;
  operation: string;
  target: string;
  subjects: string;
  account: string;
  destination: string;
  lifetime: string;
  affects: string;
  notReported: string;
  lifetimes: { once: string; turn: string; session: string; persistent: string };
  outcomes: { applied: string; denied: string; uncertain: string };
  persistence: { saved: string; not_saved: string; uncertain: string };
  /** Fallback labels keyed `effect:lifetime`, used only when the CLI sent no label. */
  choiceLabels: ChatPermissionChoiceLabels;
}

/** DS fallback label per `effect:lifetime`. A missing pair leaves an unlabelled choice unsupported. */
export interface ChatPermissionChoiceLabels {
  "allow:once"?: string;
  "allow:turn"?: string;
  "allow:session"?: string;
  "allow:persistent"?: string;
  "deny:once"?: string;
  "deny:turn"?: string;
  "deny:session"?: string;
  "deny:persistent"?: string;
  "interrupt:once"?: string;
  "interrupt:turn"?: string;
  "interrupt:session"?: string;
  "interrupt:persistent"?: string;
}

/** Partial copy (for example `PERMISSION_LABELS_FR`). Nested tables merge key by key. */
export interface ChatPermissionLabelOverrides {
  title?: string;
  tool?: string;
  decision?: string;
  choices?: string;
  pending?: string;
  expired?: string;
  fallbackAction?: string;
  fallbackReasons?: {
    "no-choices"?: string; "invalid-choice"?: string; "missing-detail"?: string; "missing-scope"?: string; "no-responder"?: string;
  };
  reviewTitle?: string;
  confirm?: string;
  back?: string;
  device?: string;
  session?: string;
  operation?: string;
  target?: string;
  subjects?: string;
  account?: string;
  destination?: string;
  lifetime?: string;
  affects?: string;
  notReported?: string;
  lifetimes?: { once?: string; turn?: string; session?: string; persistent?: string };
  outcomes?: { applied?: string; denied?: string; uncertain?: string };
  persistence?: { saved?: string; not_saved?: string; uncertain?: string };
  choiceLabels?: ChatPermissionChoiceLabels;
}

/** Tone vocabulary shared with Tag / StatusDot. */
export type ChatCodeTone = "neutral" | "info" | "success" | "warning" | "error";

/**
 * Session status keys. The DS ships tones and English labels for the
 * listed keys; any other string is accepted and rendered with
 * `statusLabels[key] ?? key` and the `neutral` tone unless `statusTones`
 * maps it.
 */
export type ChatSessionStatus =
  | "working"
  | "blocked"
  | "waiting"
  | "idle"
  | "completed"
  | "failed"
  | (string & {});

export interface ChatSession {
  id: string;
  title: string;
  /** Agent key (for example `claude`, `codex`, `gemini`); label via `agentLabels`. */
  agent?: string;
  status?: ChatSessionStatus;
  /** Preformatted relative time ("3 min ago"). Wins over `updatedAt`. */
  relativeTime?: string;
  /** Timestamp formatted with Intl.RelativeTimeFormat when `relativeTime` is absent. */
  updatedAt?: string | number | Date;
  /** Renders the row as a link instead of a button. */
  href?: string;
  disabled?: boolean;
}

export interface ChatSessionGroup {
  id: string;
  /** Group heading (for example a machine name). */
  label: string;
  /** Secondary heading text (for example "online"). */
  description?: string;
  /** Optional dot tone next to the heading. */
  tone?: ChatCodeTone;
  sessions: ChatSession[];
}

/** Host-owned resolution. A choice is only an intent until value arrives. */
export interface ChatApprovalState {
  /** Required for an actionable controlled request. Omitted on legacy display blocks. */
  approvalId?: string;
  scope?: string;
  /** ISO timestamp or milliseconds since the epoch. */
  expiresAt?: string | number;
  disabled?: boolean;
  pending?: boolean;
  error?: string;
  value?: string;
  controlled?: boolean;
  cancelValue?: null;
}

export interface ChatPermissionProperties extends ChatApprovalState {
  toolCallId: string;
  toolName?: string;
  reason?: string;
  detail?: string;
  choices: Array<string | ChatPermissionChoice>;
  /** Operation the CLI asks for ("Run a shell command"). Defaults to the tool name. */
  operation?: string;
  /** Exact target of this call (path, host, server). */
  target?: string;
  /** Workstation and session shown in the terms review. */
  device?: string;
  session?: string;
  /** Opaque revision of the exact offer. A change cancels an open review. */
  offerRevision?: string;
  /** Host reason to leave the whole request on the device (capability, responder…). */
  fallbackReason?: string;
  outcome?: ChatPermissionOutcome;
  persistence?: ChatPermissionPersistence;
}

export interface ChatToolCallProperties {
  toolCallId: string;
  toolName: string;
  status: ChatToolCallStatusInput;
  summary?: string;
  args?: unknown;
  result?: unknown;
  duration?: string | number;
  expanded?: boolean;
  truncated?: boolean;
}

export interface ChatTerminalProperties {
  command?: string;
  output: string;
  exitCode?: number | null;
  maxLines?: number;
  expanded?: boolean;
  truncated?: boolean;
  copyable?: boolean;
  locale?: string;
}

/** Supply a stable id for blocks that can move within a turn. */
export type ChatMessageBlock = { id?: string } & (
  | { type: "text"; text: string }
  | { type: "code"; code: string; language?: string }
  | ({ type: "tool-call" } & ChatToolCallProperties)
  | ({ type: "permission" } & ChatPermissionProperties)
  | ({ type: "terminal" } & ChatTerminalProperties)
);

export interface ChatMessageProperties {
  id: string;
  role: ChatMessageRole;
  status?: ChatMessageStatus;
  variant?: ChatMessageVariant;
  content?: string;
  blocks?: ChatMessageBlock[];
}

export interface ChatThreadProperties {
  label: string;
  autoScroll?: boolean;
}

export interface ChatSessionListProperties {
  groups?: ChatSessionGroup[];
  sessions?: ChatSession[];
  activeId?: string;
  controlled?: boolean;
  statusLabels?: Record<string, string>;
  statusTones?: Record<string, ChatCodeTone>;
  agentLabels?: Record<string, string>;
  locale?: string;
  emptyLabel?: string;
}

export type ChatCodePane = "conversation" | "terminal";
export interface ChatCodeWorkspaceProperties extends ChatSessionListProperties {
  layout?: "standalone" | "embedded";
  mainId?: string;
  title?: string;
  labels?: Record<string, string>;
  compactBreakpoint?: number;
  wideBreakpoint?: number;
  sidePaneOpen?: boolean;
  activePane?: ChatCodePane;
  terminalOpen?: boolean;
  sessionActionLabel?: string;
  sessionActionKind?: ChatCodeIntentMap["st-session-action"]["action"];
  sessionActionDisabled?: boolean;
  sessionActionBusy?: boolean;
  pendingCount?: number;
}

export interface ChatComposerProperties {
  value?: string;
  disabled?: boolean;
  busy?: boolean;
  placeholder?: string;
  inputAriaLabel?: string;
  sendLabel?: string;
  stoppable?: boolean;
  clearOnSubmit?: boolean;
  preserveWhitespace?: boolean;
  error?: string;
}

/** Why an open review closed without an answer. */
export type ChatPermissionReviewCancel = "back" | "escape" | "expired" | "control" | "changed";

/** Detail payloads only. Hosts own dispatch, authorization and effects. */
export interface ChatCodeIntentMap {
  "st-session-select": { id: string };
  "st-session-action": { id: string; action: "take" | "release" };
  "st-pane-change": { pane: ChatCodePane | "sessions"; open: boolean };
  "st-tool-toggle": { toolCallId: string; expanded: boolean };
  /** `value` is the choiceId, unchanged. `reviewed` is true after an explicit terms confirmation. */
  "st-permission-choice": {
    approvalId: string; toolCallId: string; value: string; choiceId?: string; offerRevision?: string; reviewed?: true;
  };
  /** Terms review opened or cancelled. Never an answer: the CLI receives nothing. */
  "st-permission-review": {
    approvalId: string; toolCallId: string; choiceId: string; offerRevision?: string; open: boolean;
    reason?: ChatPermissionReviewCancel;
  };
  "st-draft-change": { value: string };
  "st-submit": { message: string; source: "submit" | "keyboard" };
  "st-stop": void;
}

export const DEFAULT_TOOL_CALL_STATUS_LABELS: Record<ChatToolCallStatus, string> = {
  pending: "Pending",
  running: "Running",
  completed: "Completed",
  failed: "Failed"
};

export const TOOL_CALL_STATUS_TONES: Record<ChatToolCallStatus, ChatCodeTone> = {
  pending: "neutral",
  running: "info",
  completed: "success",
  failed: "error"
};

/** Legacy string ids (contract `choices: string[]`). Used only for an entry with no label. */
export const DEFAULT_PERMISSION_CHOICES: Array<ChatPermissionChoice & { value: string; label: string }> = [
  { value: "allow-once", label: "Allow once", variant: "primary" },
  { value: "allow-always", label: "Always allow", variant: "secondary" },
  { value: "deny", label: "Deny", variant: "ghost" }
];

export const DEFAULT_PERMISSION_LABELS: ChatPermissionLabels = {
  title: "Permission requested",
  tool: "Tool",
  decision: "Decision",
  choices: "Permission choices",
  pending: "Waiting for the agent",
  expired: "Request expired",
  fallbackAction: "Answer on the device",
  fallbackReasons: {
    "no-choices": "The CLI sent no choice for this request.",
    "invalid-choice": "A choice from the CLI is missing or not supported here.",
    "missing-detail": "The request detail is missing.",
    "missing-scope": "The scope, destination or device of a reusable choice is missing.",
    "no-responder": "No responder can deliver an answer for this request."
  },
  reviewTitle: "Review the terms before confirming",
  confirm: "Confirm",
  back: "Back",
  device: "Device",
  session: "Session",
  operation: "Operation",
  target: "Target",
  subjects: "Covers",
  account: "Account or space",
  destination: "Rule destination",
  lifetime: "Lifetime",
  affects: "Other pending requests",
  notReported: "Not reported",
  lifetimes: { once: "This call only", turn: "This turn", session: "This session", persistent: "Future sessions" },
  outcomes: { applied: "Applied", denied: "Delivery refused", uncertain: "Result unknown" },
  persistence: { saved: "Rule saved", not_saved: "Rule not saved", uncertain: "Rule save unverified" },
  choiceLabels: {
    "allow:once": "Allow once",
    "allow:turn": "Allow for this turn",
    "allow:session": "Allow for this session",
    "allow:persistent": "Allow in future sessions",
    "deny:once": "Deny",
    "deny:turn": "Deny for this turn",
    "deny:session": "Deny for this session",
    "deny:persistent": "Always deny",
    "interrupt:once": "Deny and stop the turn"
  }
};

export const PERMISSION_LABELS_FR: ChatPermissionLabels = {
  title: "Autorisation demandée",
  tool: "Outil",
  decision: "Décision",
  choices: "Choix d’autorisation",
  pending: "En attente de l’agent",
  expired: "Demande expirée",
  fallbackAction: "Réponds sur le poste",
  fallbackReasons: {
    "no-choices": "La CLI n’a envoyé aucun choix pour cette demande.",
    "invalid-choice": "Un choix de la CLI manque ou n’est pas pris en charge ici.",
    "missing-detail": "Le détail de la demande manque.",
    "missing-scope": "La portée, la destination ou le poste d’un choix réutilisable manque.",
    "no-responder": "Aucun répondeur ne peut transmettre de réponse pour cette demande."
  },
  reviewTitle: "Vérifie les conditions avant de confirmer",
  confirm: "Confirmer",
  back: "Retour",
  device: "Poste",
  session: "Session",
  operation: "Opération",
  target: "Cible",
  subjects: "Couvre",
  account: "Compte ou espace",
  destination: "Destination de la règle",
  lifetime: "Durée",
  affects: "Autres demandes en attente",
  notReported: "Non communiqué",
  lifetimes: { once: "Cet appel seulement", turn: "Ce tour", session: "Cette session", persistent: "Prochaines sessions" },
  outcomes: { applied: "Appliqué", denied: "Envoi refusé", uncertain: "Résultat inconnu" },
  persistence: { saved: "Règle enregistrée", not_saved: "Règle non enregistrée", uncertain: "Enregistrement non vérifié" },
  choiceLabels: {
    "allow:once": "Autoriser une fois",
    "allow:turn": "Autoriser pour ce tour",
    "allow:session": "Autoriser pour cette session",
    "allow:persistent": "Autoriser pour les prochaines sessions",
    "deny:once": "Refuser",
    "deny:turn": "Refuser pour ce tour",
    "deny:session": "Refuser pour cette session",
    "deny:persistent": "Toujours refuser",
    "interrupt:once": "Refuser et interrompre le tour"
  }
};


export const DEFAULT_SESSION_STATUS_LABELS: Record<string, string> = {
  working: "Working",
  blocked: "Blocked",
  waiting: "Waiting",
  idle: "Idle",
  completed: "Completed",
  failed: "Failed"
};

export const DEFAULT_SESSION_STATUS_TONES: Record<string, ChatCodeTone> = {
  working: "info",
  blocked: "warning",
  waiting: "neutral",
  idle: "neutral",
  completed: "success",
  failed: "error"
};

/** Maps the contract message status onto the tool-call vocabulary. */
export function normalizeToolCallStatus(status: ChatToolCallStatusInput | undefined): ChatToolCallStatus {
  if (status === "processing") return "running";
  if (status === "pending" || status === "running" || status === "completed" || status === "failed") {
    return status;
  }
  return "pending";
}

/** Formats a duration: numbers are milliseconds, strings pass through. */
export function formatChatDuration(duration: string | number | undefined): string | undefined {
  if (duration === undefined || duration === null || duration === "") return undefined;
  if (typeof duration === "string") return duration;
  if (!Number.isFinite(duration) || duration < 0) return undefined;
  if (duration < 1000) return `${Math.round(duration)} ms`;
  const seconds = duration / 1000;
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** Strings pass through; anything else is pretty-printed JSON. */
export function stringifyChatPayload(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

const PERMISSION_EFFECTS: readonly string[] = ["allow", "deny", "interrupt"];
const PERMISSION_LIFETIMES: readonly string[] = ["once", "turn", "session", "persistent"];
const filled = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** Merges partial labels over a base (EN by default), one level deep for the keyed tables. */
export function resolvePermissionLabels(
  partial?: ChatPermissionLabelOverrides, base: ChatPermissionLabels = DEFAULT_PERMISSION_LABELS
): ChatPermissionLabels {
  if (!partial) return base;
  return {
    ...base, ...partial,
    fallbackReasons: { ...base.fallbackReasons, ...partial.fallbackReasons } as ChatPermissionLabels["fallbackReasons"],
    lifetimes: { ...base.lifetimes, ...partial.lifetimes } as ChatPermissionLabels["lifetimes"],
    outcomes: { ...base.outcomes, ...partial.outcomes } as ChatPermissionLabels["outcomes"],
    persistence: { ...base.persistence, ...partial.persistence } as ChatPermissionLabels["persistence"],
    choiceLabels: { ...base.choiceLabels, ...partial.choiceLabels }
  };
}

function structuredChoice(entry: unknown, labels: ChatPermissionLabels): ChatPermissionResolvedChoice | undefined {
  if (!entry || typeof entry !== "object") return undefined;
  const choice = entry as ChatPermissionChoice;
  if (!filled(choice.choiceId) || !PERMISSION_EFFECTS.includes(choice.effect as string)
    || !PERMISSION_LIFETIMES.includes(choice.lifetime as string)) return undefined;
  if (choice.label !== undefined && typeof choice.label !== "string") return undefined;
  // The CLI label always wins; the table only fills a missing one.
  const label = filled(choice.label) ? choice.label
    : labels.choiceLabels[`${choice.effect}:${choice.lifetime}` as keyof ChatPermissionChoiceLabels];
  if (!filled(label)) return undefined;
  const variant = choice.variant
    ?? (choice.effect === "interrupt" ? "danger" : choice.effect === "deny" ? "ghost" : "secondary");
  return { ...choice, value: choice.choiceId, label, variant, reusable: choice.lifetime !== "once" };
}

function legacyChoice(entry: unknown): ChatPermissionResolvedChoice | undefined {
  if (typeof entry === "string") {
    if (!filled(entry)) return undefined;
    const known = DEFAULT_PERMISSION_CHOICES.find((item) => item.value === entry);
    return { ...(known ?? { value: entry, label: entry, variant: "secondary" }), reusable: false };
  }
  if (!entry || typeof entry !== "object") return undefined;
  const choice = entry as ChatPermissionChoice;
  if (!filled(choice.value)) return undefined;
  const label = filled(choice.label) ? choice.label
    : DEFAULT_PERMISSION_CHOICES.find((item) => item.value === choice.value)?.label ?? choice.value;
  return { ...choice, value: choice.value, label, reusable: false };
}

function resolveChoices(raw: unknown, labels: ChatPermissionLabels) {
  const list: unknown[] = Array.isArray(raw) ? raw : [];
  const structured = list.some((entry) => !!entry && typeof entry === "object"
    && (entry as ChatPermissionChoice).choiceId !== undefined);
  const choices: ChatPermissionResolvedChoice[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    const choice = structured ? structuredChoice(entry, labels) : legacyChoice(entry);
    if (!choice || seen.has(choice.value)) return { structured, choices: undefined };
    seen.add(choice.value);
    choices.push(choice);
  }
  return { structured, choices };
}

/** Normalizes contract `choices: string[]` and rich choices, in order. Any invalid entry yields `[]`. */
export function normalizePermissionChoices(
  choices: Array<string | ChatPermissionChoice> | undefined, labels: ChatPermissionLabels = DEFAULT_PERMISSION_LABELS
): ChatPermissionResolvedChoice[] {
  return resolveChoices(choices, labels).choices ?? [];
}

export interface ChatPermissionRequestInput {
  choices?: Array<string | ChatPermissionChoice> | undefined;
  detail?: string | undefined;
  device?: string | undefined;
  approvalId?: string | undefined;
  toolCallId?: string | undefined;
  fallbackReason?: string | undefined;
  /** `false` when nothing can receive the answer. */
  responder?: boolean | undefined;
}

export interface ChatPermissionAnalysis {
  /** True for an `approval_required` request (entries carry `choiceId`). */
  structured: boolean;
  /** CLI order and count, unchanged. Empty whenever `fallback` is set. */
  choices: ChatPermissionResolvedChoice[];
  fallback?: ChatPermissionFallbackReason;
}

/**
 * Decides whether a request can be answered here. Fallback covers the whole
 * request: no subset, no default choice. Legacy string choices keep their
 * historical rendering; structured requests also need a detail, a verified
 * scope and destination for every reusable choice, and a live responder.
 */
export function analyzePermissionRequest(
  input: ChatPermissionRequestInput, labels: ChatPermissionLabels = DEFAULT_PERMISSION_LABELS
): ChatPermissionAnalysis {
  const { structured, choices } = resolveChoices(input.choices, labels);
  const fail = (fallback: ChatPermissionFallbackReason): ChatPermissionAnalysis => ({ structured, choices: [], fallback });
  if (filled(input.fallbackReason)) return fail("host");
  if (!Array.isArray(input.choices) || input.choices.length === 0) return fail("no-choices");
  if (!choices) return fail("invalid-choice");
  if (structured) {
    if (!filled(input.detail)) return fail("missing-detail");
    const reusable = choices.filter((choice) => choice.reusable);
    if (reusable.length && !filled(input.device)) return fail("missing-scope");
    if (reusable.some((choice) => !Array.isArray(choice.subjects) || choice.subjects.length === 0
      || !choice.subjects.every(filled) || !filled(choice.destination))) return fail("missing-scope");
    if (!filled(input.approvalId) || !filled(input.toolCallId) || input.responder === false) return fail("no-responder");
  }
  return { structured, choices };
}

/** Delivery and persistence lines. `saved` is shown only for a verified saved state. */
export function permissionOutcomeText(
  outcome: ChatPermissionOutcome | undefined, persistence: ChatPermissionPersistence | undefined,
  labels: ChatPermissionLabels
) {
  const delivery = outcome === "applied" || outcome === "denied" || outcome === "uncertain"
    ? labels.outcomes[outcome] : undefined;
  const saved = persistence === "saved" || persistence === "not_saved" || persistence === "uncertain"
    ? labels.persistence[persistence] : undefined;
  return { delivery, saved, final: delivery !== undefined };
}


const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1]
];

/** Intl relative time ("3 minutes ago") for a timestamp, against `now`. */
export function formatRelativeTime(
  value: string | number | Date | undefined,
  locale?: string,
  now: number = Date.now()
): string | undefined {
  if (value === undefined) return undefined;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(time)) return undefined;
  const deltaSeconds = Math.round((time - now) / 1000);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, seconds] of RELATIVE_UNITS) {
    if (Math.abs(deltaSeconds) >= seconds || unit === "second") {
      return formatter.format(Math.round(deltaSeconds / seconds), unit);
    }
  }
  return undefined;
}

// ─────────────────────────────────────────────────────────────────────────────
// Questions (ChatQuestion / st-chat-question).
//
// A `question_required` request carries ONE form: ordered fields, ordered
// options and the actions the CLI authorizes. Every id is opaque and is echoed
// unchanged. A form is never a permission: an option labelled "Always" is an
// ordinary answer. Kept in its own section so the permission types can evolve
// independently.
// ─────────────────────────────────────────────────────────────────────────────

/** Field kinds the DS can render faithfully. Any other string triggers the fallback. */
export type ChatQuestionFieldType = "single-choice" | "multiple-choice" | "text";

export interface ChatQuestionOption {
  /** Opaque id, emitted unchanged. */
  optionId: string;
  label: string;
  description?: string;
  /** Informational only. Never selects the option on the user's behalf. */
  recommended?: boolean;
}

export interface ChatQuestionField {
  /** Opaque id, emitted unchanged. */
  fieldId: string;
  type: ChatQuestionFieldType | (string & {});
  prompt: string;
  /** Short context shown before the prompt (for example a Claude `header`). */
  header?: string;
  description?: string;
  /** Ordered options. Required and non-empty for choice fields, absent for text. */
  options?: ChatQuestionOption[];
  required?: boolean;
  /** Multiple choice only: selection limits. */
  minSelected?: number;
  maxSelected?: number;
  /** Text only: length limits, in characters. */
  minLength?: number;
  maxLength?: number;
  multiline?: boolean;
  placeholder?: string;
  /**
   * Native default supplied by the CLI: an optionId (single), optionIds
   * (multiple) or text. Shown as the initial value, never submitted on the
   * user's behalf. Without it nothing is preset.
   */
  default?: string | readonly string[];
}

/** Action kinds. Only `submit` carries answers. Any other kind triggers the fallback. */
export type ChatQuestionActionKind = "submit" | "cancel" | "decline" | "skip";

export interface ChatQuestionAction {
  /** Opaque id, emitted unchanged. */
  actionId: string;
  kind: ChatQuestionActionKind | (string & {});
  label: string;
  variant?: ChatPermissionChoiceVariant;
}

/** One ordered answer entry, tagged by kind (entries keep the form order). */
export type ChatQuestionAnswer =
  | { fieldId: string; type: "selection"; optionIds: string[] }
  | { fieldId: string; type: "text"; text: string };

/** Delivery outcome reported by the host after `pending`. */
export type ChatQuestionOutcome = "applied" | "uncertain";

/** Why a request stays read-only with "Answer on the device" (exposed as `data-fallback`). */
export type ChatQuestionFallbackReason =
  | "no-fields"
  | "missing-id"
  | "duplicate-id"
  | "unsupported-field"
  | "missing-options"
  | "invalid-default"
  | "invalid-constraints"
  | "unsupported-action"
  | "no-submit"
  | "unavailable";

export interface ChatQuestionProperties {
  /** Browser alias of the form. Required to answer. */
  questionId?: string;
  /** Echoed unchanged in the intent. */
  offerRevision?: string;
  title?: string;
  isBlocking?: boolean;
  actions?: ChatQuestionAction[];
  fields?: ChatQuestionField[];
  /** ISO timestamp or milliseconds since the epoch. */
  expiresAt?: string | number;
  disabled?: boolean;
  pending?: boolean;
  outcome?: ChatQuestionOutcome;
  /** Host refusal. Re-enables the form. */
  error?: string;
  /** Host reason to keep the request on the device (for example an unqualified CLI). */
  unavailableReason?: string;
  locale?: "en" | "fr";
}

/** Every visible string of ChatQuestion; each key is optional so a host can override any subset. */
export interface ChatQuestionLabelOverrides {
  title?: string;
  /** Shown only when the CLI is blocked on the answer. */
  blocking?: string;
  required?: string;
  optional?: string;
  recommended?: string;
  pending?: string;
  applied?: string;
  uncertain?: string;
  expired?: string;
  answerOnDevice?: string;
  /** Read-only fallback reason when the form cannot be reproduced exactly (see `data-fallback` for the code). */
  unsupported?: string;
  actions?: string;
  /** Validation messages; `{n}` is the limit. */
  errorRequired?: string;
  errorMinSelected?: string;
  errorMaxSelected?: string;
  errorMinLength?: string;
  errorMaxLength?: string;
}

export type ChatQuestionLabels = Required<Omit<ChatQuestionLabelOverrides, "recommended">> &
  Pick<ChatQuestionLabelOverrides, "recommended">;

export const DEFAULT_CHAT_QUESTION_LABELS: ChatQuestionLabels = {
  title: "Agent question",
  blocking: "The agent is waiting",
  required: "required",
  optional: "optional",
  recommended: "Recommended",
  pending: "Sending",
  applied: "Answer delivered",
  uncertain: "Delivery uncertain: check the device",
  expired: "Expired",
  answerOnDevice: "Answer on the device",
  unsupported: "This form cannot be answered here.",
  actions: "Actions",
  errorRequired: "Required.",
  errorMinSelected: "Select at least {n}.",
  errorMaxSelected: "Select at most {n}.",
  errorMinLength: "At least {n} characters.",
  errorMaxLength: "At most {n} characters."
};

export const CHAT_QUESTION_LABELS_FR: ChatQuestionLabels = {
  title: "Question de l’agent",
  blocking: "L’agent attend",
  required: "obligatoire",
  optional: "facultatif",
  recommended: "Recommandé",
  pending: "Envoi",
  applied: "Réponse transmise",
  uncertain: "Transmission incertaine : vérifie sur le poste",
  expired: "Expirée",
  answerOnDevice: "Réponds sur le poste",
  unsupported: "Ce formulaire ne peut pas recevoir de réponse ici.",
  actions: "Actions",
  errorRequired: "Obligatoire.",
  errorMinSelected: "Au moins {n} choix.",
  errorMaxSelected: "Au plus {n} choix.",
  errorMinLength: "Au moins {n} caractères.",
  errorMaxLength: "Au plus {n} caractères."
};

/** Locale defaults, then partial overrides. */
export function resolveChatQuestionLabels(locale?: "en" | "fr", overrides?: ChatQuestionLabelOverrides): ChatQuestionLabels {
  return { ...(locale === "fr" ? CHAT_QUESTION_LABELS_FR : DEFAULT_CHAT_QUESTION_LABELS), ...overrides };
}

/** Non-blank string: ids and labels. */
const isId = (value: unknown) => typeof value === "string" && value.trim() !== "";
const isCount = (value: unknown) => value === undefined || (Number.isInteger(value) && (value as number) >= 0);

/**
 * Checks that the whole form can be reproduced faithfully. Returns the first
 * fallback reason, or `undefined` when every field, option and action is
 * supported. The fallback covers the whole request, never one field.
 */
export function chatQuestionFallback(
  fields: readonly ChatQuestionField[] | undefined, actions: readonly ChatQuestionAction[] | undefined
): ChatQuestionFallbackReason | undefined {
  if (!Array.isArray(fields) || !fields.length) return "no-fields";
  const seen = new Set<string>();
  for (const field of fields) {
    if (!isId(field?.fieldId)) return "missing-id";
    if (seen.has(field.fieldId)) return "duplicate-id";
    seen.add(field.fieldId);
    const { type, options, default: preset, minSelected: lo, maxSelected: hi } = field;
    // A blank prompt would leave the field without an accessible name.
    if (!["single-choice", "multiple-choice", "text"].includes(type) || !isId(field.prompt)) {
      return "unsupported-field";
    }
    if (![lo, hi, field.minLength, field.maxLength].every(isCount)) return "invalid-constraints";
    // Constraints the field type cannot honour are never silently ignored.
    if ((lo ?? hi) !== undefined && type !== "multiple-choice" ||
      (field.minLength ?? field.maxLength) !== undefined && type !== "text") return "invalid-constraints";
    if (type === "text") {
      // Nullable options (Codex) count as absent.
      if (options != null && (!Array.isArray(options) || options.length)) return "unsupported-field";
      if (preset !== undefined && typeof preset !== "string") return "invalid-default";
      if ((field.minLength ?? 0) > (field.maxLength ?? Infinity)) return "invalid-constraints";
      continue;
    }
    if (!Array.isArray(options) || !options.length) return "missing-options";
    const ids = new Set<string>();
    for (const option of options) {
      if (!isId(option?.optionId)) return "missing-id";
      if (ids.has(option.optionId)) return "duplicate-id";
      if (!isId(option.label)) return "missing-options";
      ids.add(option.optionId);
    }
    // Never guess that an array default allows several answers.
    const presets = type !== "single-choice" ? preset : typeof preset === "string" ? [preset] : preset && null;
    if (presets !== undefined && (!Array.isArray(presets) || new Set(presets).size !== presets.length ||
        !presets.every((id) => ids.has(id)))) return "invalid-default";
    if ((lo ?? 0) > (hi ?? ids.size) || (lo ?? 0) > ids.size || hi === 0) return "invalid-constraints";
  }
  if (!Array.isArray(actions)) return "no-submit";
  const actionIds = new Set<string>();
  for (const action of actions) {
    if (!isId(action?.actionId)) return "missing-id";
    if (actionIds.has(action.actionId)) return "duplicate-id";
    actionIds.add(action.actionId);
    if (!["submit", "cancel", "decline", "skip"].includes(action.kind) || !isId(action.label)) {
      return "unsupported-action";
    }
  }
  return actions.filter((action) => action.kind === "submit").length === 1 ? undefined : "no-submit";
}

/** Working value of one field: selected optionIds (choice) or text. */
export type ChatQuestionValue = string[] | string;

/** Initial values: the CLI default when supplied, else empty. Never invents a value. */
export function initialChatQuestionValues(fields: readonly ChatQuestionField[]): Record<string, ChatQuestionValue> {
  const values: Record<string, ChatQuestionValue> = {};
  for (const { fieldId, type, default: preset } of fields) {
    values[fieldId] = type === "text" ? (typeof preset === "string" ? preset : "")
      : preset === undefined ? [] : typeof preset === "string" ? [preset] : [...preset];
  }
  return values;
}

/** Validation message for one field from its constraints, or `undefined` when valid. */
export function validateChatQuestionField(
  field: ChatQuestionField, value: ChatQuestionValue | undefined, labels: ChatQuestionLabels
): string | undefined {
  const text = field.type === "text";
  const size = text ? Array.from(typeof value === "string" ? value : "").length : Array.isArray(value) ? value.length : 0;
  const [lo, hi, low, high] = text
    ? [field.minLength, field.maxLength, labels.errorMinLength, labels.errorMaxLength]
    : [field.minSelected, field.maxSelected, labels.errorMinSelected, labels.errorMaxSelected];
  if (!size && field.required) return labels.errorRequired;
  // An empty optional text is an omission; an optional multiple choice still honours its minimum.
  if (!size && (text || !lo)) return undefined;
  if (lo !== undefined && size < lo) return low.replace("{n}", String(lo));
  if (hi !== undefined && size > hi) return high.replace("{n}", String(hi));
  return undefined;
}

/**
 * Ordered answer entries in form order. An unanswered optional field is
 * omitted (omission, not an empty answer); ids are copied unchanged and
 * selections keep the native option order.
 */
export function buildChatQuestionAnswers(
  fields: readonly ChatQuestionField[], values: Record<string, ChatQuestionValue>
): ChatQuestionAnswer[] {
  const answers: ChatQuestionAnswer[] = [];
  for (const { fieldId, type, options = [] } of fields) {
    const value = values[fieldId];
    if (type === "text") {
      if (typeof value === "string" && value) answers.push({ fieldId, type: "text", text: value });
    } else if (Array.isArray(value) && value.length) {
      const optionIds = options.map((option) => option.optionId).filter((id) => value.includes(id));
      answers.push({ fieldId, type: "selection", optionIds });
    }
  }
  return answers;
}

/** Intent emitted by ChatQuestion / `st-question-answer`. Only `submit` carries answers. */
export interface ChatQuestionIntent {
  questionId: string;
  offerRevision?: string;
  actionId: string;
  kind: ChatQuestionActionKind;
  answers?: ChatQuestionAnswer[];
}

// Declaration merging keeps the question intent out of the shared map's body.
export interface ChatCodeIntentMap {
  "st-question-answer": ChatQuestionIntent;
}
