import { expectTypeOf, test } from "vitest";
import type { ComponentProps } from "svelte";
import type ChatCodeWorkspace from "./lib/ChatCodeWorkspace.svelte";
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
      terminalOpen: true, sessionActionKind: "release", sessionActionDisabled: true, pendingCount: 1,
      wideBreakpoint: 1200 },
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
  type WorkspaceProps = ComponentProps<typeof ChatCodeWorkspace>;
  expectTypeOf(fixture.workspace).toMatchTypeOf<WorkspaceProps>();
  // Every shared workspace field is a component prop (Pick fails on a missing key) of a compatible type.
  expectTypeOf<ChatCodeWorkspaceProperties>().toMatchTypeOf<Pick<WorkspaceProps, keyof ChatCodeWorkspaceProperties>>();
  expectTypeOf<ChatCodeWorkspaceProperties["sessionActionKind"]>().toEqualTypeOf<WorkspaceProps["sessionActionKind"]>();
  expectTypeOf<ChatCodeWorkspaceProperties["wideBreakpoint"]>().toEqualTypeOf<WorkspaceProps["wideBreakpoint"]>();
  expectTypeOf(fixture.messages).toMatchTypeOf<ComponentProps<typeof ChatMessage>[]>();
  expectTypeOf<{ toolCallId: string; value: string }>().not.toMatchTypeOf<ChatCodeIntentMap["st-permission-choice"]>();
});
