import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import ChatToolCall from "./ChatToolCall.svelte";

const toggle = (container: HTMLElement) =>
  container.querySelector(".st-chatToolCall__toggle") as HTMLButtonElement;
const body = (container: HTMLElement) =>
  container.querySelector(".st-chatToolCall__body") as HTMLElement;

describe("ChatToolCall", () => {
  it("renders the tool name, summary, status tag and formatted duration", () => {
    const { container, getByText } = render(ChatToolCall, {
      props: { toolName: "Bash", summary: "npm test", status: "running", duration: 1250, args: { cmd: "npm test" } }
    });
    expect(getByText("Bash")).toBeTruthy();
    expect(getByText("npm test")).toBeTruthy();
    const tag = container.querySelector(".st-tag") as HTMLElement;
    expect(tag.textContent).toContain("Running");
    expect(tag.classList.contains("st-tag--info")).toBe(true);
    expect(container.querySelector(".st-chatToolCall__duration")?.textContent).toContain("1.3 s");
    expect(container.querySelector("section")?.getAttribute("aria-busy")).toBe("true");
  });

  it("maps the contract `processing` status to running and `failed` to the error tone", () => {
    const { container, rerender } = render(ChatToolCall, { props: { toolName: "Read", status: "processing" } });
    expect(container.querySelector("section")?.dataset.status).toBe("running");
    rerender({ toolName: "Read", status: "failed" });
    expect(container.querySelector(".st-tag")?.classList.contains("st-tag--error")).toBe(true);
  });

  it("is collapsed by default once completed and expanded while running", () => {
    const completed = render(ChatToolCall, {
      props: { toolName: "Edit", status: "completed", args: { path: "a.ts" }, result: "ok" }
    });
    expect(toggle(completed.container).getAttribute("aria-expanded")).toBe("false");
    expect(body(completed.container).hidden).toBe(true);
    completed.unmount();

    const running = render(ChatToolCall, { props: { toolName: "Edit", status: "running", args: { path: "a.ts" } } });
    expect(toggle(running.container).getAttribute("aria-expanded")).toBe("true");
    expect(body(running.container).hidden).toBe(false);
  });

  it("toggles on click, emits ontoggle and renders args/result in CodeSnippet", async () => {
    const calls: boolean[] = [];
    const { container } = render(ChatToolCall, {
      props: {
        toolName: "Edit",
        status: "completed",
        args: { path: "src/a.ts" },
        result: "1 file changed",
        ontoggle: (open: boolean) => calls.push(open)
      }
    });
    await fireEvent.click(toggle(container));
    expect(calls).toEqual([true]);
    expect(body(container).hidden).toBe(false);
    const snippets = container.querySelectorAll(".st-codeSnippet");
    expect(snippets).toHaveLength(2);
    expect(snippets[0].textContent).toContain('"path": "src/a.ts"');
    expect(snippets[0].getAttribute("data-language")).toBe("json");
    expect(snippets[1].textContent).toContain("1 file changed");
    expect(snippets[1].getAttribute("data-language")).toBe("text");
  });

  it("uses custom status labels", () => {
    const { container } = render(ChatToolCall, {
      props: { toolName: "Bash", status: "pending", statusLabels: { pending: "En attente" } }
    });
    expect(container.querySelector(".st-tag")?.textContent).toContain("En attente");
  });

  describe("a11y", () => {
    it("exposes a native disclosure button wired to its region", () => {
      const { container } = render(ChatToolCall, {
        props: { toolName: "Bash", status: "running", args: "ls" }
      });
      const button = toggle(container);
      expect(button.tagName).toBe("BUTTON");
      expect(button.getAttribute("type")).toBe("button");
      const controls = button.getAttribute("aria-controls");
      expect(controls).toBeTruthy();
      expect(container.querySelector(`#${controls}`)).toBe(body(container));
      expect(button.textContent).toContain("Bash");
    });

    it("disables the toggle without aria-expanded when there is nothing to disclose", () => {
      const { container } = render(ChatToolCall, { props: { toolName: "Bash", status: "pending" } });
      const button = toggle(container);
      expect(button.disabled).toBe(true);
      expect(button.hasAttribute("aria-expanded")).toBe(false);
    });
  });
});
