import { fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFixtureCommentsAdapter,
  encodeAnchor,
  type CollaborationActor,
  type CommentTarget,
} from "@sentropic/design-system-review-core";
import CommentLayer from "./lib/CommentLayer.svelte";
import type {
  CommentLayerFrameSource,
  FrameSourceGeometry,
  FrameSourcePick,
  FrameSourceRect,
} from "./lib/comment-frame-source.js";

// Floating threads of the frame path (`threadSurface="popover"`): a comment
// opens beside its block, the side panel only on request.

const TARGET: Pick<CommentTarget, "kind" | "id"> = { kind: "artifact", id: "art-floating" };
const ALICE: CollaborationActor = { actorId: "user-alice", kind: "human", displayLabel: "Alice Martin", color: "#2563eb" };
const BOB: CollaborationActor = { actorId: "user-bob", kind: "human", displayLabel: "Bob Roy", color: "#7c3aed" };

const block = (position: number) =>
  encodeAnchor({ t: "element", sel: `p:nth-of-type(${position})`, aid: `block-${position}`, v: "v1" });
const FIRST = block(1);
const SECOND = block(2);
const THIRD = block(3);
const RECTS: Record<string, FrameSourceRect> = {
  [FIRST]: { x: 200, y: 200, width: 300, height: 40 },
  [SECOND]: { x: 200, y: 400, width: 300, height: 40 },
  [THIRD]: { x: 100, y: 300, width: 400, height: 60 },
};

/** Frame source driven by the test: blocks have a place, picks are answered by hand. */
function createStub() {
  const blocks = new Map<string, FrameSourceRect | "hidden" | "missing">();
  const listeners = new Set<(geometry: FrameSourceGeometry[]) => void>();
  let answer: ((pick: FrameSourcePick | null) => void) | null = null;
  const geometry = (): FrameSourceGeometry[] =>
    stub.watched.flatMap(({ handle, sectionKey }) => {
      const place = blocks.get(sectionKey);
      if (place === undefined) return [];
      return [typeof place === "string" ? { handle, state: place } : { handle, state: "visible" as const, rect: place }];
    });
  const stub = {
    watched: [] as Array<{ handle: number; sectionKey: string }>,
    revealed: [] as string[],
    place(next: Record<string, FrameSourceRect | "hidden" | "missing">) {
      for (const [sectionKey, place] of Object.entries(next)) blocks.set(sectionKey, place);
      for (const listener of [...listeners]) listener(geometry());
    },
    pick(pick: FrameSourcePick | null) {
      const resolve = answer;
      answer = null;
      resolve?.(pick);
    },
    source: {
      release: "v1",
      setWatch: (entries) => {
        stub.watched = entries;
        return { accepted: entries, dropped: [] };
      },
      subscribeGeometry: (listener) => {
        listeners.add(listener);
        listener(geometry());
        return () => {
          listeners.delete(listener);
        };
      },
      capture: () => new Promise((resolve) => (answer = resolve)),
      cancelCapture: () => stub.pick(null),
      reveal: (handle) => {
        stub.revealed.push(stub.watched.find((entry) => entry.handle === handle)?.sectionKey ?? "unknown");
      },
      flush: () => {},
      getPhase: () => "bound",
      dispose: () => {},
    } as CommentLayerFrameSource,
  };
  return stub;
}

function sizeFrame(container: HTMLElement, width: number, height: number) {
  const frame = container.querySelector(".st-review-layer__frame")!;
  Object.defineProperty(frame, "clientWidth", { value: width, configurable: true });
  Object.defineProperty(frame, "clientHeight", { value: height, configurable: true });
  Object.defineProperty(window, "innerWidth", { value: width, configurable: true, writable: true });
  Object.defineProperty(window, "innerHeight", { value: height, configurable: true, writable: true });
  window.dispatchEvent(new Event("resize"));
}

async function setup(
  specs: Array<{ block: string; body: string; author?: CollaborationActor }>,
  props: Record<string, unknown> = {},
) {
  const fixture = createFixtureCommentsAdapter({
    caller: { userId: ALICE.actorId, actorKind: "human" },
    workspaceMembers: [ALICE.actorId, BOB.actorId],
    authorshipResolver: { resolveHumanActor: (id) => [ALICE, BOB].find((actor) => actor.actorId === id) },
  });
  const create = (spec: { block: string; body: string; author?: CollaborationActor }) => {
    fixture.setCaller({ userId: (spec.author ?? BOB).actorId, actorKind: "human" });
    return fixture.adapter.create({ tenant: "ws", target: { ...TARGET, sectionKey: spec.block }, body: spec.body });
  };
  const ids: string[] = [];
  for (const spec of specs) ids.push((await create(spec)).threadId);
  const list = () => fixture.adapter.list("ws", TARGET);
  const stub = createStub();
  const calls = { onSelect: vi.fn(), onMarkRead: vi.fn(), onReply: vi.fn(), onResolve: vi.fn(), onReopen: vi.fn() };
  const view = render(CommentLayer, {
    props: {
      mode: "review",
      target: TARGET,
      artifactVersion: "v1",
      comments: await list(),
      currentUser: ALICE,
      anchorSource: stub.source,
      threadSurface: "popover",
      ...calls,
      ...props,
    } as never,
  });
  sizeFrame(view.container, 1200, 800);
  stub.place(RECTS);
  await tick();
  const { container } = view;
  const pin = (sectionKey: string) =>
    [...container.querySelectorAll(".st-review-layer__pin-slot")]
      .find((slot) => slot.getAttribute("data-pin-section-key") === sectionKey)
      ?.querySelector("button") as HTMLButtonElement;
  return {
    ...view,
    stub,
    calls,
    ids,
    create,
    list,
    pin,
    /** A real click gives the focus to its button; jsdom does not. */
    press: async (button: HTMLElement) => {
      button.focus();
      await fireEvent.click(button);
      await tick();
    },
    surface: () => container.querySelector<HTMLElement>(".st-review-layer__surface"),
    /** Place of the surface: the size of the empty SVG before it. */
    slot: () => {
      const start = container.querySelector(".st-review-layer__float-start");
      return {
        side: container.querySelector(".st-review-layer__float")?.getAttribute("data-surface-side"),
        left: Number(start?.getAttribute("width")),
        top: Number(start?.getAttribute("height")),
      };
    },
    panel: () => container.querySelector<HTMLElement>(".st-review-panel"),
    inlineStyles: () => container.querySelectorAll("[style]").length,
  };
}

/** From the "Add comment" button to the open composer. */
async function pickBlock(view: Awaited<ReturnType<typeof setup>>, sectionKey: string) {
  await view.press(screen.getByRole("button", { name: "Add comment" }));
  view.stub.pick({ sectionKey, rect: RECTS[sectionKey]! });
  await waitFor(() => expect(view.surface()?.dataset.surfaceKind).toBe("composer"));
}

const type = (box: HTMLElement, value: string) => fireEvent.input(box, { target: { value } });

afterEach(() => {
  document.body.innerHTML = "";
});

describe("CommentLayer floating threads", () => {
  it("opens a thread beside its pin and leaves the side panel closed", async () => {
    const view = await setup([{ block: FIRST, body: "Check this figure." }]);
    expect(view.panel()).toBeNull();
    expect(view.pin(FIRST).getAttribute("aria-expanded")).toBe("false");

    await view.press(view.pin(FIRST));

    const surface = screen.getByRole("dialog", { name: "Comment thread 1, 1 comment, 1 unread, on 'Paragraph'" });
    expect(within(surface).getByText("Check this figure.")).toBeTruthy();
    // Pin: 4px right of the block (504), one-message slot of 35px; the surface starts 8px after it.
    expect(view.slot()).toEqual({ side: "right", left: 547, top: 193 });
    expect(document.activeElement).toBe(surface);
    expect(view.pin(FIRST).getAttribute("aria-expanded")).toBe("true");
    expect(view.panel()).toBeNull();
    expect(view.calls.onSelect).toHaveBeenCalledWith(view.ids[0]);
    expect(view.calls.onMarkRead).toHaveBeenCalledWith(view.ids[0]);
    // The block of the open thread is outlined, with attributes only (strict parent CSP).
    expect(view.container.querySelector(".st-review-layer__block-outline")?.getAttribute("y")).toBe("200");
    expect(view.inlineStyles()).toBe(0);
  });

  it("keeps the panel and the composer under the frame when the option is absent", async () => {
    const view = await setup([{ block: FIRST, body: "Panel thread." }], { threadSurface: undefined });
    expect(view.panel()).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^All comments/ })).toBeNull();
    await view.press(view.pin(FIRST));
    expect(view.surface()).toBeNull();
    expect(view.pin(FIRST).getAttribute("aria-pressed")).toBe("true");
    expect(within(view.panel()!).getByText("Panel thread.")).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    view.stub.pick({ sectionKey: SECOND, rect: RECTS[SECOND]! });
    await waitFor(() => expect(view.container.querySelector(".st-review-layer__composer--flow")).toBeTruthy());
    expect(view.surface()).toBeNull();
    // Only the threads are watched: no extra handle for the block being commented.
    expect(view.stub.watched.map((entry) => entry.sectionKey)).toEqual([FIRST]);
  });

  it("opens the side panel on request only, and closes it with the same button", async () => {
    const onPanelOpen = vi.fn();
    const view = await setup([{ block: FIRST, body: "Unread." }], { onPanelOpen });
    const button = screen.getByRole("button", { name: "All comments, 1 unread" });
    expect(button.getAttribute("aria-expanded")).toBe("false");

    await view.press(button);
    expect(view.panel()).toBeTruthy();
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(onPanelOpen).toHaveBeenCalledTimes(1);
    expect(view.inlineStyles()).toBe(0);

    await view.press(button);
    expect(view.panel()).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("asks the host when it owns the panel state", async () => {
    const silent = await setup([{ block: FIRST, body: "No listener." }], { panelOpen: false });
    expect(screen.queryByRole("button", { name: /^All comments/ })).toBeNull();
    silent.unmount();

    const onPanelOpen = vi.fn();
    const onPanelClose = vi.fn();
    const view = await setup([{ block: FIRST, body: "Listener." }], { panelOpen: false, onPanelOpen, onPanelClose });
    await view.press(screen.getByRole("button", { name: /^All comments/ }));
    expect(onPanelOpen).toHaveBeenCalledTimes(1);
    expect(view.panel()).toBeNull();
    await view.rerender({ panelOpen: true } as never);
    expect(view.panel()).toBeTruthy();
    await view.press(screen.getByRole("button", { name: /^All comments/ }));
    expect(onPanelClose).toHaveBeenCalledTimes(1);
  });

  it("writes a comment beside the picked block, which it follows", async () => {
    const view = await setup([{ block: FIRST, body: "Existing." }]);
    await view.press(screen.getByRole("button", { name: "Add comment" }));
    expect(screen.getByText("Choose a block in the document, or press Escape to cancel.")).toBeTruthy();
    view.stub.pick({ sectionKey: THIRD, rect: RECTS[THIRD]! });

    const composer = await screen.findByRole("dialog", { name: "Add comment" });
    expect(document.activeElement).toBe(within(composer).getByRole("textbox"));
    // 8px under the block: 300 + 60 + 8.
    expect(view.slot()).toEqual({ side: "below", left: 100, top: 368 });
    expect(view.panel()).toBeNull();
    expect(view.inlineStyles()).toBe(0);

    // The page scrolls by 80px: the block being commented is watched like a thread.
    expect(view.stub.watched.map((entry) => entry.sectionKey)).toEqual([FIRST, THIRD]);
    view.stub.place({ [THIRD]: { x: 100, y: 220, width: 400, height: 60 } });
    await tick();
    expect(view.slot().top).toBe(288);
    // Out of view: the surface stays where it was, with its text.
    view.stub.place({ [THIRD]: "hidden" });
    await tick();
    expect(view.slot().top).toBe(288);
  });

  it("opens the new thread at the same place once the host lists it", async () => {
    const onCreate = vi.fn();
    const view = await setup([{ block: THIRD, body: "Already there." }], { onCreate });
    await pickBlock(view, THIRD);
    await type(screen.getByRole("textbox"), "My new comment.");
    await fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    await waitFor(() => expect(view.surface()).toBeNull());
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ sectionKey: THIRD, body: "My new comment." }));

    const created = await view.create({ block: THIRD, body: "My new comment.", author: ALICE });
    await view.rerender({ comments: await view.list() } as never);
    await waitFor(() => expect(view.surface()?.dataset.surfaceKind).toBe("thread"));
    expect(within(view.surface()!).getByText("My new comment.")).toBeTruthy();
    expect(view.calls.onSelect).toHaveBeenLastCalledWith(created.threadId);
    expect(document.activeElement).toBe(view.surface());
    expect(view.panel()).toBeNull();
  });

  it("lists the threads of a shared block, opens one, and comes back to the list", async () => {
    const view = await setup([
      { block: FIRST, body: "Older thread." },
      { block: FIRST, body: "Newer thread." },
    ]);
    await view.press(view.pin(FIRST));
    expect(view.surface()?.dataset.surfaceKind).toBe("cluster");
    const items = view.container.querySelectorAll<HTMLElement>(".st-review-layer__cluster-item");
    expect([...items].map((item) => item.textContent)).toEqual([
      expect.stringContaining("Older thread."),
      expect.stringContaining("Newer thread."),
    ]);
    expect(document.activeElement).toBe(items[0]);

    await view.press(items[1]!);
    expect(view.surface()?.dataset.surfaceKind).toBe("thread");
    expect(within(view.surface()!).getByText("Newer thread.")).toBeTruthy();
    expect(within(view.surface()!).queryByText("Older thread.")).toBeNull();

    await view.press(screen.getByRole("button", { name: "Back to list" }));
    expect(view.surface()?.dataset.surfaceKind).toBe("cluster");
    await view.press(within(view.surface()!).getByRole("button", { name: "Close" }));
    expect(view.surface()).toBeNull();
    expect(document.activeElement).toBe(view.pin(FIRST));
    expect(view.inlineStyles()).toBe(0);
  });

  it("closes with Escape or with the pin, and gives the focus back to the pin", async () => {
    const view = await setup([{ block: FIRST, body: "Close me." }]);
    await view.press(view.pin(FIRST));
    await fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await tick();
    expect(view.surface()).toBeNull();
    expect(document.activeElement).toBe(view.pin(FIRST));
    expect(view.calls.onSelect).toHaveBeenLastCalledWith(null);

    await view.press(view.pin(FIRST));
    expect(view.surface()).toBeTruthy();
    await view.press(view.pin(FIRST));
    expect(view.surface()).toBeNull();
    expect(document.activeElement).toBe(view.pin(FIRST));
  });

  it("gives the focus back when the open thread disappears or the pick is cancelled", async () => {
    const view = await setup([
      { block: FIRST, body: "Kept." },
      { block: SECOND, body: "Deleted." },
    ]);
    await view.press(view.pin(SECOND));
    expect(document.activeElement).toBe(view.surface());
    await view.rerender({
      comments: (await view.list()).filter((comment) => comment.threadId === view.ids[0]),
    } as never);
    await tick();
    expect(view.surface()).toBeNull();
    // Its pin went with it: the layer itself takes the focus, never the body.
    expect(document.activeElement).toBe(view.container.querySelector(".st-review-layer"));

    const add = screen.getByRole("button", { name: "Add comment" });
    await view.press(add);
    await view.press(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(add));
    expect(screen.queryByText(/^Choose a block/)).toBeNull();
  });

  it("asks before it loses a comment being written", async () => {
    const view = await setup([{ block: FIRST, body: "Another thread." }]);
    await pickBlock(view, THIRD);
    await type(screen.getByRole("textbox"), "Half a sentence");
    await view.press(view.pin(FIRST));

    const question = screen.getByRole("alertdialog");
    expect(within(question).getByText("You have an unsaved comment draft. Discard it?")).toBeTruthy();
    await view.press(within(question).getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const box = screen.getByRole<HTMLTextAreaElement>("textbox");
    expect(box.value).toBe("Half a sentence");
    expect(document.activeElement).toBe(box);

    await view.press(view.pin(FIRST));
    await view.press(screen.getByRole("button", { name: "Discard draft" }));
    // What was asked for happens: the other thread opens.
    expect(within(view.surface()!).getByText("Another thread.")).toBeTruthy();
  });

  it("keeps the reply being typed while the reader looks at another thread", async () => {
    const view = await setup([
      { block: FIRST, body: "First thread." },
      { block: SECOND, body: "Second thread." },
    ]);
    await view.press(view.pin(FIRST));
    await type(screen.getByRole("textbox", { name: "Reply to thread" }), "Not sent yet");
    await view.press(view.pin(SECOND));
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Reply to thread" }).value).toBe("");
    await view.press(view.pin(FIRST));
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Reply to thread" }).value).toBe("Not sent yet");
  });

  it("follows the frame when it changes size, as when the layer goes full screen", async () => {
    const view = await setup([{ block: FIRST, body: "Follow me." }]);
    await view.press(view.pin(FIRST));
    expect(view.slot()).toEqual({ side: "right", left: 547, top: 193 });

    sizeFrame(view.container, 1920, 1080);
    view.stub.place({ [FIRST]: { x: 560, y: 260, width: 300, height: 40 } });
    await tick();
    expect(view.container.querySelector(".st-review-layer__frame-svg")?.getAttribute("width")).toBe("1920");
    expect(view.container.querySelector(".st-review-layer__pin-slot")?.getAttribute("x")).toBe("864");
    expect(view.slot()).toEqual({ side: "right", left: 907, top: 253 });
  });

  it("moves the surface under a frame that is too small, with the text typed so far", async () => {
    const view = await setup([]);
    await pickBlock(view, THIRD);
    await type(screen.getByRole("textbox"), "Typed before the resize");
    sizeFrame(view.container, 220, 140);
    await tick();
    expect(view.container.querySelector(".st-review-layer__float")).toBeNull();
    expect(view.container.querySelector(".st-review-layer__flow .st-review-layer__surface--flow")).toBeTruthy();
    expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("Typed before the resize");
  });

  it("lets the host start a comment from its own button", async () => {
    const own = document.body.appendChild(document.createElement("button"));
    const view = await setup([{ block: FIRST, body: "Existing." }], { controls: "none" });
    expect(view.container.querySelector(".st-review-layer__controls")).toBeNull();
    own.focus();
    (view.component as unknown as { startCapture: () => void }).startCapture();
    await tick();
    expect(screen.getByText(/^Choose a block/)).toBeTruthy();
    view.stub.pick({ sectionKey: SECOND, rect: RECTS[SECOND]! });
    await waitFor(() => expect(view.surface()?.dataset.surfaceKind).toBe("composer"));
    await fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await tick();
    expect(view.surface()).toBeNull();
    expect(document.activeElement).toBe(own);
  });

  it("opens a thread chosen in the panel at its place, and keeps a detached one in the panel", async () => {
    const view = await setup([
      { block: FIRST, body: "Has a place." },
      { block: SECOND, body: "Lost its block." },
    ]);
    view.stub.place({ [FIRST]: "hidden", [SECOND]: "missing" });
    await view.press(screen.getByRole("button", { name: /^All comments/ }));
    await view.press(within(view.panel()!).getByText("Has a place.").closest("button")!);
    expect(within(view.surface()!).getByText("Has a place.")).toBeTruthy();
    expect(view.panel()?.querySelector(".st-review-panel__detail")).toBeNull();
    // The block was out of view: the page scrolls to it.
    expect(view.stub.revealed).toEqual([FIRST]);
    expect(screen.getByRole("button", { name: "Go to passage" })).toBeTruthy();
    view.stub.place({ [FIRST]: RECTS[FIRST]! });
    await tick();
    expect(screen.queryByRole("button", { name: "Go to passage" })).toBeNull();

    await view.press(within(view.panel()!).getByRole("button", { name: /^Open thread/ }));
    expect(view.surface()).toBeNull();
    expect(within(view.panel()!.querySelector(".st-review-panel__detail")!).getByText("Lost its block.")).toBeTruthy();
  });

  it("closes the sheet of a narrow screen before it opens the chosen thread", async () => {
    const view = await setup([{ block: FIRST, body: "Under the sheet." }], { panelCompact: true });
    await view.press(screen.getByRole("button", { name: /^All comments/ }));
    const sheet = await waitFor(() => view.container.querySelector<HTMLElement>(".st-drawer")!);
    await view.press(within(sheet).getByText("Under the sheet.").closest("button")!);
    await waitFor(() => expect(view.container.querySelector(".st-drawer")).toBeNull());
    expect(within(view.surface()!).getByText("Under the sheet.")).toBeTruthy();
    // The sheet gives the focus back to its opener; the thread takes it after that.
    await waitFor(() => expect(document.activeElement).toBe(view.surface()));
  });

  it("offers no way to comment to a reader who may only read", async () => {
    const view = await setup([{ block: FIRST, body: "Readable." }], { canComment: false });
    expect(screen.queryByRole("button", { name: "Add comment" })).toBeNull();
    (view.component as unknown as { startCapture: () => void }).startCapture();
    await tick();
    expect(screen.queryByText(/^Choose a block/)).toBeNull();
    await view.press(view.pin(FIRST));
    expect(within(view.surface()!).getByText("Readable.")).toBeTruthy();
  });

  it("leaves the corner of its buttons to them", async () => {
    const { container, stub } = await setup([{ block: FIRST, body: "Une figure en plein cadre" }]);
    const buttons = container.querySelector(".st-review-layer__controls")!;
    for (const [key, value] of Object.entries({ offsetLeft: 1088, offsetTop: 730, offsetWidth: 96 })) {
      Object.defineProperty(buttons, key, { value, configurable: true });
    }
    sizeFrame(container, 1200, 790);
    stub.place({ [FIRST]: { x: 0, y: 0, width: 1200, height: 790 } });
    await tick();
    const slot = container.querySelector(".st-review-layer__pin-slot")!;
    expect(slot.getAttribute("data-pin-placement")).toBe("corner");
    expect(Number(slot.getAttribute("y")) + 28).toBeLessThan(730);
  });
});
