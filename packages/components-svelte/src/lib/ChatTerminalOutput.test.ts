import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import ChatTerminalOutput from "./ChatTerminalOutput.svelte";

const lines = (count: number) => Array.from({ length: count }, (_, i) => `line ${i + 1}`).join("\n");

describe("ChatTerminalOutput", () => {
  it("renders the command, the output and a success exit status", () => {
    const { container } = render(ChatTerminalOutput, {
      props: { command: "npm test", output: "ok\n", exitCode: 0 }
    });
    expect(container.querySelector(".st-chatTerminal__command")?.textContent).toContain("npm test");
    expect(container.querySelector(".st-chatTerminal__output")?.textContent).toBe("ok");
    const tag = container.querySelector(".st-tag") as HTMLElement;
    expect(tag.textContent).toContain("Exit 0");
    expect(tag.classList.contains("st-tag--success")).toBe(true);
  });

  it("shows a running tag without exit code and an error tag on failure", () => {
    const { container, rerender } = render(ChatTerminalOutput, { props: { command: "make", output: "" } });
    expect(container.querySelector("figure")?.dataset.state).toBe("running");
    expect(container.querySelector(".st-tag")?.textContent).toContain("Running");
    rerender({ command: "make", output: "boom", exitCode: 2 });
    expect(container.querySelector(".st-tag")?.classList.contains("st-tag--error")).toBe(true);
    expect(container.querySelector(".st-tag")?.textContent).toContain("Exit 2");
  });

  it("truncates after maxLines and expands with show more / show less", async () => {
    const { container } = render(ChatTerminalOutput, { props: { output: lines(20), maxLines: 5 } });
    const pre = container.querySelector(".st-chatTerminal__output") as HTMLElement;
    expect(pre.textContent?.split("\n")).toHaveLength(5);
    const more = container.querySelector(".st-chatTerminal__moreButton") as HTMLButtonElement;
    expect(more.textContent).toContain("Show more (+15)");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(more.getAttribute("aria-controls")).toBe(pre.id);
    await fireEvent.click(more);
    expect(pre.textContent?.split("\n")).toHaveLength(20);
    expect(more.textContent).toContain("Show less");
    expect(more.getAttribute("aria-expanded")).toBe("true");
  });

  it("does not render show more when output fits, nor when maxLines is 0", () => {
    const a = render(ChatTerminalOutput, { props: { output: lines(3), maxLines: 5 } });
    expect(a.container.querySelector(".st-chatTerminal__moreButton")).toBeNull();
    a.unmount();
    const b = render(ChatTerminalOutput, { props: { output: lines(50), maxLines: 0 } });
    expect(b.container.querySelector(".st-chatTerminal__moreButton")).toBeNull();
  });

  describe("a11y", () => {
    it("names the figure, labels the copy action and keeps the output scrollable by keyboard", () => {
      const { container } = render(ChatTerminalOutput, {
        props: { output: "x", label: "Sortie du terminal", copyLabel: "Copier la sortie", exitCode: null }
      });
      expect(container.querySelector("figure")?.getAttribute("aria-label")).toBe("Sortie du terminal");
      const copy = container.querySelector(".st-copyButton") as HTMLButtonElement;
      expect(copy.getAttribute("aria-label") ?? copy.textContent).toContain("Copier la sortie");
      expect(container.querySelector(".st-chatTerminal__output")?.getAttribute("tabindex")).toBe("0");
      expect(container.querySelector(".st-tag")).toBeNull();
    });
  });
});
