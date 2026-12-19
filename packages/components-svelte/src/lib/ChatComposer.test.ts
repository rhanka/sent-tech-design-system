import { fireEvent, render } from "@testing-library/svelte";
import { expect, it, vi } from "vitest";
import ChatComposer from "./ChatComposer.svelte";

it("sends one exact literal draft outside IME composition and preserves it until acknowledged", async () => {
  const onsubmit = vi.fn();
  const ondraftchange = vi.fn();
  const { getByRole, rerender } = render(ChatComposer, {
    props: { onsubmit, ondraftchange, clearOnSubmit: false, preserveWhitespace: true }
  });
  const textarea = getByRole("textbox") as HTMLTextAreaElement;
  const draft = "  keep\n\tthis  \n";
  await fireEvent.input(textarea, { target: { value: draft } });
  expect(ondraftchange).toHaveBeenCalledWith(draft);
  await fireEvent.compositionStart(textarea);
  await fireEvent.keyDown(textarea, { key: "Enter" });
  await fireEvent.compositionEnd(textarea);
  await fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });
  await fireEvent.keyDown(textarea, { key: "Enter", keyCode: 229 });
  await fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
  expect(onsubmit).not.toHaveBeenCalled();
  expect(await fireEvent.keyDown(textarea, { key: "Enter" })).toBe(false);
  expect(onsubmit).toHaveBeenCalledTimes(1);
  expect(onsubmit).toHaveBeenCalledWith(expect.objectContaining({ message: draft, source: "keyboard" }));
  expect(textarea.value).toBe(draft);
  await rerender({ error: "Delivery refused" });
  expect(textarea.getAttribute("aria-describedby")).toBe(getByRole("alert").id);
  expect(textarea.value).toBe(draft);
  await fireEvent.click(getByRole("button"));
  expect(onsubmit).toHaveBeenLastCalledWith(expect.objectContaining({ message: draft, source: "submit" }));
  expect(onsubmit).toHaveBeenCalledTimes(2);
});

it("prevents native submission and blocks Stop while disabled", async () => {
  const onsubmit = vi.fn();
  const onstop = vi.fn();
  const { container, getByRole } = render(ChatComposer, {
    props: { value: "draft", busy: true, disabled: true, stoppable: true, stopAriaLabel: "Stop", onsubmit, onstop }
  });
  expect(await fireEvent.submit(container.querySelector("form")!)).toBe(false);
  await fireEvent.click(getByRole("button", { name: "Stop" }));
  expect(onsubmit).not.toHaveBeenCalled();
  expect(onstop).not.toHaveBeenCalled();
});
