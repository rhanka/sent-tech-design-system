import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import ChatPermissionRequest from "./ChatPermissionRequest.svelte";

const choiceButtons = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLButtonElement>(".st-chatPermission__actions button"));

const request = {
  toolName: "Bash", toolCallId: "t1", approvalId: "request-1", controlled: true,
  choices: [
    { value: "once", label: "Allow once" },
    { value: "always", label: "Always allow" },
    { value: "deny", label: "Deny" }
  ],
  onchoose: vi.fn()
};

describe("ChatPermissionRequest", () => {
  it("uses the shared frame and folds a compact receipt only on a confirmed outcome", async () => {
    const { container, rerender } = render(ChatPermissionRequest, {
      props: { ...request, compact: true, value: "once", detail: "npm test", outcome: "pending" }
    });
    expect(container.querySelector(".st-chatRequest__title")).toBeTruthy();
    expect(container.querySelector("summary")).toBeNull();
    await rerender({ outcome: "applied" });
    expect(container.querySelector("details")?.open).toBe(false);
    expect(container.querySelector("summary")?.textContent).toContain("Allow once · npm test");
    expect(choiceButtons(container)).toHaveLength(0);
  });

  it("renders the tool, reason, detail and the three host choices", () => {
    const { container, getByText } = render(ChatPermissionRequest, {
      props: { ...request, reason: "Run the test suite", detail: "npm test" }
    });
    expect(getByText("Bash")).toBeTruthy();
    expect(getByText("Run the test suite")).toBeTruthy();
    expect(container.querySelector(".st-codeSnippet")?.textContent).toContain("npm test");
    expect(choiceButtons(container).map((b) => b.textContent?.trim())).toEqual([
      "Allow once",
      "Always allow",
      "Deny"
    ]);
  });

  it("accepts contract string choices and rich choices from props", () => {
    const { container } = render(ChatPermissionRequest, {
      props: {
        toolName: "Bash",
        choices: ["allow-once", "deny", { value: "sandbox", label: "Run in sandbox", variant: "secondary" }]
      }
    });
    expect(choiceButtons(container).map((b) => b.dataset.choice)).toEqual(["allow-once", "deny", "sandbox"]);
    expect(choiceButtons(container)[2].textContent?.trim()).toBe("Run in sandbox");
  });

  it("locks immediately and only displays a decision supplied by the host", async () => {
    const onchoose = vi.fn();
    const { container, rerender, getByRole } = render(ChatPermissionRequest, {
      props: { ...request, onchoose, scope: "project" }
    });
    expect(container.textContent).toContain("project");
    const [once, always] = choiceButtons(container);
    always.click();
    once.click();
    expect(onchoose).toHaveBeenCalledTimes(1);
    expect(onchoose).toHaveBeenCalledWith("always", { ...request.choices[1], reusable: false }, {
      approvalId: "request-1", toolCallId: "t1", value: "always"
    });
    await rerender({ detail: "Updated explanation" });
    expect(choiceButtons(container).every(button => button.disabled)).toBe(true);
    expect(getByRole("status").textContent).toContain("Waiting");
    expect(container.querySelector("[data-resolved]")).toBeNull();
    await rerender({ pending: true });
    await fireEvent.click(once);
    expect(onchoose).toHaveBeenCalledTimes(1);
    await rerender({ pending: false, error: "Refused" });
    expect(getByRole("alert").textContent).toBe("Refused");
    expect(once.disabled).toBe(false);
    await fireEvent.click(once);
    expect(onchoose).toHaveBeenCalledTimes(2);
    await rerender({ value: "deny", error: undefined });
    expect(choiceButtons(container)).toHaveLength(0);
    expect(getByRole("status").textContent).toContain("Deny");
    expect(document.activeElement).not.toBe(getByRole("status"));
  });

  it("does not infer choices or act on incomplete, disabled or detached requests", async () => {
    const onchoose = vi.fn();
    const { container, rerender, unmount } = render(ChatPermissionRequest, {
      props: { ...request, choices: [], onchoose }
    });
    expect(choiceButtons(container)).toHaveLength(0);
    await rerender({ choices: request.choices, approvalId: undefined });
    const button = choiceButtons(container)[0];
    expect(button.disabled).toBe(true);
    await rerender({ approvalId: "request-2", disabled: true });
    await fireEvent.click(button);
    await rerender({ disabled: false });
    unmount();
    await fireEvent.click(button);
    expect(onchoose).not.toHaveBeenCalled();
  });

  it("expires in place and checks the deadline again before dispatch", async () => {
    vi.useFakeTimers();
    try {
      const onchoose = vi.fn();
      const { container, getByRole, rerender } = render(ChatPermissionRequest, {
        props: { ...request, expiresAt: new Date(Date.now() + 100).toISOString(), onchoose }
      });
      await vi.advanceTimersByTimeAsync(100);
      expect(getByRole("status").textContent).toContain("expired");
      expect(choiceButtons(container)[0].disabled).toBe(true);
      await rerender({ expiresAt: Date.now() + 500 });
      vi.setSystemTime(Date.now() + 600);
      choiceButtons(container)[0].click();
      expect(onchoose).not.toHaveBeenCalled();
      await rerender({ expiresAt: "invalid" });
      expect(choiceButtons(container)[0].disabled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders resolved when `value` is provided", () => {
    const { container } = render(ChatPermissionRequest, {
      props: { ...request, value: "deny", resolvedLabel: "Décision" }
    });
    expect(container.querySelector(".st-chatPermission__status")?.textContent).toContain("Décision");
    expect(container.querySelector(".st-chatPermission__status")?.textContent).toContain("Deny");
  });

  describe("a11y & keyboard", () => {
    it("is a labelled group with a labelled group of action-specific buttons", () => {
      const { container } = render(ChatPermissionRequest, {
        props: { ...request, reason: "Run tests", title: "Autorisation" }
      });
      const region = container.querySelector(".st-chatPermission") as HTMLElement;
      // A group, not a landmark: a log can hold many requests without landmark noise.
      expect(region.getAttribute("role")).toBe("group");
      const titleEl = container.querySelector(`#${region.getAttribute("aria-labelledby")}`);
      expect(titleEl?.textContent).toBe("Autorisation");
      expect(container.querySelector(`#${region.getAttribute("aria-describedby")}`)?.textContent).toContain("Run tests");
      const group = container.querySelector(".st-chatPermission__actions[role='group']") as HTMLElement;
      expect(group.getAttribute("aria-label")).toBeTruthy();
      for (const button of choiceButtons(container)) {
        expect(button.getAttribute("aria-label")).toMatch(new RegExp(`^${button.textContent?.trim()}: Bash$`));
      }
    });

    it("moves focus between choices with arrow keys, Home and End", async () => {
      const { container } = render(ChatPermissionRequest, { props: { ...request } });
      const [first, second, third] = choiceButtons(container);
      first.focus();
      await fireEvent.keyDown(first, { key: "ArrowRight" });
      expect(document.activeElement).toBe(second);
      await fireEvent.keyDown(second, { key: "End" });
      expect(document.activeElement).toBe(third);
      await fireEvent.keyDown(third, { key: "ArrowRight" });
      expect(document.activeElement).toBe(first);
      await fireEvent.keyDown(first, { key: "ArrowLeft" });
      expect(document.activeElement).toBe(third);
      await fireEvent.keyDown(third, { key: "Home" });
      expect(document.activeElement).toBe(first);
    });

    it("leaves focus alone and lets Escape bubble without deciding", async () => {
      const onchoose = vi.fn();
      const before = document.activeElement;
      const { container } = render(ChatPermissionRequest, { props: { ...request, onchoose } });
      expect(document.activeElement).toBe(before);
      const button = choiceButtons(container)[0];
      button.focus();
      expect(await fireEvent.keyDown(button, { key: "Escape" })).toBe(true);
      expect(document.activeElement).toBe(button);
      expect(onchoose).not.toHaveBeenCalled();
    });
  });
});
