import { expectTypeOf, test } from "vitest";
import type { ComponentProps } from "svelte";
import type ChatMessage from "./lib/ChatMessage.svelte";
import type {
  ChatCodeIntentMap, ChatCodeWorkspaceProperties, ChatComposerProperties,
  ChatMessageProperties, ChatPermissionProperties, ChatSessionListProperties,
  ChatTerminalProperties, ChatThreadProperties, ChatToolCallProperties
} from "./lib/chat-code.js";

test("the shared public shapes accept contract messages and controlled code turns", () => {
  const legacy = {
    id: "previous", role: "assistant", status: "processing",
    blocks: [
      { type: "text", text: "Checking" },
      { type: "tool-call", toolCallId: "a", toolName: "test", status: "processing" },
      { type: "permission", toolCallId: "a", choices: ["allow", "deny"] }
    ]
  } satisfies ChatMessageProperties;
  const tool = {
    toolCallId: "b", toolName: "build", status: "failed", truncated: true
  } satisfies ChatToolCallProperties;
  const terminal = {
    output: "log", expanded: true, truncated: true, copyable: false, locale: "fr"
  } satisfies ChatTerminalProperties;
  const request = {
    toolCallId: tool.toolCallId, approvalId: "request-2", toolName: tool.toolName,
    choices: [
      { value: "allow-once", label: "Allow once" },
      { value: "allow-always", label: "Always allow" },
      { value: "deny", label: "Deny" }
    ],
    controlled: true, cancelValue: null, scope: "project", expiresAt: 1900000000000,
    pending: false, disabled: false, error: ""
  } satisfies ChatPermissionProperties;
  const message = {
    id: "current", role: "assistant", variant: "code",
    blocks: [
      { type: "tool-call", ...tool }, { type: "terminal", ...terminal },
      { type: "permission", ...request }
    ]
  } satisfies ChatMessageProperties;
  const list = {
    groups: [{ id: "machine", label: "Local", sessions: [{ id: "s", title: "Build" }] }],
    activeId: "s", controlled: true
  } satisfies ChatSessionListProperties;
  const fixture = {
    workspace: { ...list, layout: "embedded", mainId: "main-panel", activePane: "conversation",
      terminalOpen: true, sessionActionDisabled: true, pendingCount: 1 },
    thread: { label: "Conversation", autoScroll: true },
    messages: [legacy, message],
    composer: { clearOnSubmit: false, preserveWhitespace: true, stoppable: false },
    choice: { approvalId: request.approvalId, toolCallId: request.toolCallId, value: request.choices[0].value }
  } satisfies {
    workspace: ChatCodeWorkspaceProperties;
    thread: ChatThreadProperties;
    messages: ChatMessageProperties[];
    composer: ChatComposerProperties;
    choice: ChatCodeIntentMap["st-permission-choice"];
  };
  expectTypeOf(fixture.messages).toMatchTypeOf<ComponentProps<typeof ChatMessage>[]>();
  expectTypeOf<{ toolCallId: string; value: string }>().not.toMatchTypeOf<ChatCodeIntentMap["st-permission-choice"]>();
});
