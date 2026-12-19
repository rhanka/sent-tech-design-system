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

export interface ChatPermissionChoice {
  /** Value emitted by `onchoose` (contract `choices: string[]` entries). */
  value: string;
  /** Visible, action-specific button label. */
  label: string;
  variant?: ChatPermissionChoiceVariant;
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

/** Detail payloads only. Hosts own dispatch, authorization and effects. */
export interface ChatCodeIntentMap {
  "st-session-select": { id: string };
  "st-session-action": { id: string; action: "take" | "release" };
  "st-pane-change": { pane: ChatCodePane | "sessions"; open: boolean };
  "st-tool-toggle": { toolCallId: string; expanded: boolean };
  "st-permission-choice": { approvalId: string; toolCallId: string; value: string };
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

export const DEFAULT_PERMISSION_CHOICES: ChatPermissionChoice[] = [
  { value: "allow-once", label: "Allow once", variant: "primary" },
  { value: "allow-always", label: "Always allow", variant: "secondary" },
  { value: "deny", label: "Deny", variant: "ghost" }
];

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

/** Normalizes contract `choices: string[]` and rich choices into one shape. */
export function normalizePermissionChoices(
  choices: Array<string | ChatPermissionChoice> | undefined
): ChatPermissionChoice[] {
  if (!choices?.length) return [];
  return choices.map((choice) => {
    if (typeof choice !== "string") return choice;
    const known = DEFAULT_PERMISSION_CHOICES.find((entry) => entry.value === choice);
    return known ?? { value: choice, label: choice, variant: "secondary" };
  });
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

export type ChatQuestionLabels = Required<ChatQuestionLabelOverrides>;

export const DEFAULT_CHAT_QUESTION_LABELS: ChatQuestionLabels = {
  title: "Agent question",
  blocking: "The agent is waiting",
  required: "required",
  optional: "optional",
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
