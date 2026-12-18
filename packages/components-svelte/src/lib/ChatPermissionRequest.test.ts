import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import ChatPermissionRequest from "./ChatPermissionRequest.svelte";

const choiceButtons = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLButtonElement>(".st-chatPermission__actions button"));

describe("ChatPermissionRequest", () => {
  it("renders the tool, reason, detail and the default three choices", () => {
    const { container, getByText } = render(ChatPermissionRequest, {
      props: { toolName: "Bash", reason: "Run the test suite", detail: "npm test" }
    });
    expect(getByText("Bash")).toBeTruthy();
    expect(getByText("Run the test suite")).toBeTruthy();
    expect(container.querySelector(".st-codeSnippet")?.textContent).toContain("npm test");
    expect(choiceButtons(container).map((b) => b.textContent?.trim())).toEqual([
      "Allow once",
      "Allow always",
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

  it("emits the chosen value, then resolves and shows the decision", async () => {
    const chosen: string[] = [];
    const { container } = render(ChatPermissionRequest, {
      props: { toolName: "Bash", onchoose: (value: string) => chosen.push(value) }
    });
    await fireEvent.click(choiceButtons(container)[1]);
    expect(chosen).toEqual(["allow-always"]);
    expect(choiceButtons(container)).toHaveLength(0);
    const status = container.querySelector(".st-chatPermission__status") as HTMLElement;
    expect(status.textContent).toContain("Allow always");
    expect((container.querySelector(".st-chatPermission") as HTMLElement).dataset.resolved).toBe("true");
  });

  it("renders resolved when `value` is provided", () => {
    const { container } = render(ChatPermissionRequest, {
      props: { toolName: "Bash", value: "deny", resolvedLabel: "Décision" }
    });
    expect(container.querySelector(".st-chatPermission__status")?.textContent).toContain("Décision");
    expect(container.querySelector(".st-chatPermission__status")?.textContent).toContain("Deny");
  });

  describe("a11y & keyboard", () => {
    it("is a labelled group with a labelled group of action-specific buttons", () => {
      const { container } = render(ChatPermissionRequest, {
        props: { toolName: "Bash", reason: "Run tests", title: "Autorisation" }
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
      const { container } = render(ChatPermissionRequest, { props: { toolName: "Bash" } });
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

    it("Escape picks the deny choice; cancelValue=null disables it", async () => {
      const chosen: string[] = [];
      const a = render(ChatPermissionRequest, { props: { toolName: "Bash", onchoose: (v: string) => chosen.push(v) } });
      const button = choiceButtons(a.container)[0];
      button.focus();
      await fireEvent.keyDown(button, { key: "Escape" });
      expect(chosen).toEqual(["deny"]);
      a.unmount();

      const b = render(ChatPermissionRequest, {
        props: { toolName: "Bash", cancelValue: null, onchoose: (v: string) => chosen.push(v) }
      });
      const other = choiceButtons(b.container)[0];
      await fireEvent.keyDown(other, { key: "Escape" });
      expect(chosen).toEqual(["deny"]);
    });

    it("autofocus focuses the first choice and focus moves to the status after a decision", async () => {
      const { container } = render(ChatPermissionRequest, { props: { toolName: "Bash", autofocus: true } });
      const first = choiceButtons(container)[0];
      expect(document.activeElement).toBe(first);
      await fireEvent.click(first);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(document.activeElement).toBe(container.querySelector(".st-chatPermission__status"));
    });
  });
});
