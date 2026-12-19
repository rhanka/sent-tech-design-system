// Vanilla entry for the chat code mode. Shared types come from the frozen
// framework-independent module; no Svelte runtime is bundled.
import type { ChatCodeIntentMap } from "../../../../components-svelte/src/lib/chat-code.js";
import { StChatComposer } from "./chat-code/composer.js";
import { StChatPermissionRequest } from "./chat-code/permission-request.js";
import { StChatSessionList } from "./chat-code/session-list.js";
import { StChatTerminalOutput } from "./chat-code/terminal-output.js";
import { StChatToolCall } from "./chat-code/tool-call.js";

export type {
  ChatApprovalState, ChatCodeIntentMap, ChatCodeTone, ChatComposerProperties, ChatMessageBlock,
  ChatMessageProperties, ChatMessageRole, ChatMessageStatus, ChatMessageVariant, ChatPermissionChoice,
  ChatPermissionProperties, ChatSession, ChatSessionGroup, ChatSessionListProperties, ChatSessionStatus,
  ChatTerminalProperties, ChatThreadProperties, ChatToolCallProperties, ChatToolCallStatus
} from "../../../../components-svelte/src/lib/chat-code.js";
export type { ChatPermissionLabels } from "./chat-code/permission-request.js";
export type { ChatTerminalLabels } from "./chat-code/terminal-output.js";
export type { ChatToolCallLabels } from "./chat-code/tool-call.js";
export { StChatComposer };
export { StChatPermissionRequest };
export { StChatSessionList };
export { StChatTerminalOutput };
export { StChatToolCall };

/** Typed DOM event for one intent: `CustomEvent<ChatCodeIntentMap[K]>`. */
export type ChatCodeEvent<K extends keyof ChatCodeIntentMap> = CustomEvent<ChatCodeIntentMap[K]>;

declare global {
  interface HTMLElementEventMap {
    "st-session-select": ChatCodeEvent<"st-session-select">;
    "st-tool-toggle": ChatCodeEvent<"st-tool-toggle">;
    "st-permission-choice": ChatCodeEvent<"st-permission-choice">;
    "st-draft-change": ChatCodeEvent<"st-draft-change">;
    "st-submit": ChatCodeEvent<"st-submit">;
    "st-stop": ChatCodeEvent<"st-stop">;
  }
  interface HTMLElementTagNameMap {
    "st-chat-session-list": StChatSessionList;
    "st-chat-tool-call": StChatToolCall;
    "st-chat-terminal-output": StChatTerminalOutput;
    "st-chat-permission-request": StChatPermissionRequest;
    "st-chat-composer": StChatComposer;
  }
}

export const chatCodeElements = {
  "st-chat-session-list": StChatSessionList,
  "st-chat-tool-call": StChatToolCall,
  "st-chat-terminal-output": StChatTerminalOutput,
  "st-chat-permission-request": StChatPermissionRequest,
  "st-chat-composer": StChatComposer
} as const;

// Leaf blocks first so a message renders upgraded children on its first pass.
if (typeof customElements !== "undefined" && typeof HTMLElement !== "undefined") {
  for (const [tag, element] of Object.entries(chatCodeElements).reverse()) {
    if (!customElements.get(tag)) customElements.define(tag, element);
  }
}
