import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import ChatMessage from "./ChatMessage.svelte";
import type { ChatMessageBlock } from "./chat-code.js";

const blocks: ChatMessageBlock[] = [
  { type: "text", text: "Running the tests." },
  { type: "tool-call", toolCallId: "t1", toolName: "Bash", status: "processing", args: { cmd: "npm test" } },
  { type: "permission", approvalId: "approval-2", toolCallId: "t2", toolName: "Write", choices: ["allow-once", "deny"], reason: "Edit a file" },
  { type: "terminal", command: "npm test", output: "ok", exitCode: 0 },
  { type: "code", code: "const a = 1;", language: "ts" }
];

describe("ChatMessage — blocks / code variant", () => {
  it("keeps the non-code bubble rendering unchanged when no blocks are given", () => {
    const { container } = render(ChatMessage, { props: { role: "assistant", content: "Hello" } });
    const article = container.querySelector("article") as HTMLElement;
    expect(article.dataset.variant).toBe("bubble");
    expect(article.classList.contains("st-chatMessage--code")).toBe(false);
    expect(container.querySelector(".st-chatMessage__content")?.textContent).toBe("Hello");
    expect(container.querySelector(".st-chatMessage__blocks")).toBeNull();
  });

  it("renders each contract block with its DS component", () => {
    const { container } = render(ChatMessage, { props: { role: "assistant", variant: "code", blocks } });
    const article = container.querySelector("article") as HTMLElement;
    expect(article.classList.contains("st-chatMessage--code")).toBe(true);
    expect(container.querySelector(".st-chatMessage__text")?.textContent).toBe("Running the tests.");
    expect(container.querySelector(".st-chatToolCall")?.getAttribute("data-status")).toBe("running");
    expect(container.querySelector(".st-chatPermission")?.getAttribute("data-tool-call-id")).toBe("t2");
    expect(container.querySelector(".st-chatTerminal")?.getAttribute("data-state")).toBe("success");
    expect(container.querySelector(".st-codeSnippet[data-language='ts']")?.textContent).toContain("const a = 1;");
  });

  it("forwards permission decisions through onpermission", async () => {
    const decisions: Array<[string, string, string]> = [];
    const { container } = render(ChatMessage, {
      props: {
        role: "assistant",
        variant: "code",
        blocks,
        onpermission: (id, value, _choice, intent) => decisions.push([id, value, intent.approvalId])
      }
    });
    const deny = container.querySelector(".st-chatPermission button[data-choice='deny']") as HTMLButtonElement;
    await fireEvent.click(deny);
    expect(decisions).toEqual([["t2", "deny", "approval-2"]]);
  });

  it("honours block-level expanded and maxLines", () => {
    const { container } = render(ChatMessage, {
      props: {
        role: "assistant",
        variant: "code",
        blocks: [
          { type: "tool-call", toolCallId: "f", toolName: "Edit", status: "failed", args: { a: 1 }, expanded: false },
          { type: "terminal", output: "1\n2\n3\n4", maxLines: 2, exitCode: 0 }
        ]
      }
    });
    expect(container.querySelector(".st-chatToolCall__toggle")?.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".st-chatTerminal__output")?.textContent).toBe("1\n2");
  });

  it("forwards labels to the blocks", () => {
    const { container } = render(ChatMessage, {
      props: {
        role: "assistant",
        variant: "code",
        blocks,
        toolCallStatusLabels: { running: "En cours" },
        permissionLabels: { title: "Autorisation demandée" },
        terminalLabels: { exitLabel: "Code" }
      }
    });
    expect(container.querySelector(".st-chatToolCall .st-tag")?.textContent).toContain("En cours");
    expect(container.querySelector(".st-chatPermission__title")?.textContent).toBe("Autorisation demandée");
    expect(container.querySelector(".st-chatTerminal .st-tag")?.textContent).toContain("Code 0");
  });
});

it("updates ordered output in place, escaping payloads and retaining disclosure state", async () => {
  const tool = { type: "tool-call", toolCallId: "edit", toolName: "Write", status: "completed",
    args: { path: "<img src=x>" }, result: "first" } as const;
  const terminal = { type: "terminal", id: "log", output: "a\nb", maxLines: 1, copyable: false } as const;
  const { container, rerender } = render(ChatMessage, {
    props: { role: "assistant", variant: "code", blocks: [tool, terminal], truncatedLabel: "Truncated" }
  });
  const toggle = container.querySelector<HTMLButtonElement>(".st-chatToolCall__toggle")!;
  const more = container.querySelector<HTMLButtonElement>(".st-chatTerminal__moreButton")!;
  await fireEvent.click(toggle);
  await fireEvent.click(more);
  await rerender({ blocks: [
    { type: "text", text: "Before" },
    { ...terminal, output: "a\nb\n<script>bad()</script>", truncated: true, exitCode: 1 },
    { ...tool, result: "<img src=y>", truncated: true },
    { type: "code", code: "<img src=z>" }
  ] });
  expect(container.querySelector(".st-chatToolCall__toggle")).toBe(toggle);
  expect(container.querySelector(".st-chatTerminal__moreButton")).toBe(more);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(more.getAttribute("aria-expanded")).toBe("true");
  const children = container.querySelector(".st-chatMessage__blocks")!.children;
  expect(children[0].textContent).toBe("Before");
  expect(children[1].getAttribute("data-state")).toBe("failed");
  expect(children[1].querySelector(".st-copyButton")).toBeNull();
  expect(children[1].textContent).toContain("<script>bad()</script>");
  expect(children[2].textContent).toContain("<img src=x>");
  expect(children[2].textContent).toContain("<img src=y>");
  expect(children[2].textContent).not.toContain("first");
  expect(children[3].textContent).toContain("<img src=z>");
  expect(container.querySelector("script,img")).toBeNull();
  expect(container.textContent?.match(/Truncated/g)).toHaveLength(2);
});
