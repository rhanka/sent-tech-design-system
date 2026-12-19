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
