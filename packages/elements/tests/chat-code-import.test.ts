// @vitest-environment node
import { expect, it } from "vitest";

it("imports the built chat-code entry twice without browser globals", async () => {
  expect("HTMLElement" in globalThis).toBe(false);
  expect("customElements" in globalThis).toBe(false);
  const first = await import("../dist/chat-code.js");
  const again = "../dist/chat-code.js?again";
  const second = await import(/* @vite-ignore */ again) as typeof first;
  for (const entry of [first, second]) {
    expect(Object.keys(entry.chatCodeElements)).toEqual(Object.keys(first.chatCodeElements));
    expect(Object.keys(entry.chatCodeElements).every((tag) => tag.startsWith("st-chat-"))).toBe(true);
    expect(entry.StChatToolCall).toBeTypeOf("function");
  }
});
