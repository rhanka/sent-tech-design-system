import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFixtureCommentsAdapter,
  encodeAnchor,
  type CollaborationActor,
  type CommentTarget,
  type ReviewComment,
} from "@sentropic/design-system-review-core";
import CommentLayer from "./lib/CommentLayer.svelte";
import type {
  CommentLayerFrameSource,
  FrameSourceGeometry,
  FrameSourcePick,
} from "./lib/comment-frame-source.js";

const TARGET: Pick<CommentTarget, "kind" | "id"> = { kind: "artifact", id: "art-frame-1" };

const ALICE: CollaborationActor = {
  actorId: "user-alice",
  kind: "human",
  displayLabel: "Alice Martin",
  color: "#2563eb",
};

function createFixture() {
  return createFixtureCommentsAdapter({
    caller: { userId: ALICE.actorId, actorKind: "human" },
    workspaceMembers: [ALICE.actorId],
    authorshipResolver: {
      resolveHumanActor: (id) => (id === ALICE.actorId ? ALICE : undefined),
    },
  });
}

interface Stub {
  source: CommentLayerFrameSource;
  emitted: Array<{ handle: number; sectionKey: string }>;
  revealed: number[];
  captures: number;
  gates: Array<(pick: FrameSourcePick | null) => void>;
  gateNextCapture: boolean;
  emit: (geometry: FrameSourceGeometry[]) => void;
  cannedPick: FrameSourcePick | null;
}

function createStubSource(): Stub {
  const listeners = new Set<(geometry: FrameSourceGeometry[]) => void>();
  let geometry: FrameSourceGeometry[] = [];
  const stub: Stub = {
    emitted: [],
    revealed: [],
    captures: 0,
    gates: [],
    gateNextCapture: false,
    cannedPick: null,
    emit(next) {
      geometry = next;
      for (const listener of [...listeners]) listener([...geometry]);
    },
    source: {
      release: "v1",
      setWatch: (entries) => {
        stub.emitted = entries;
        return { accepted: entries, dropped: [] };
      },
      subscribeGeometry: (listener) => {
        listeners.add(listener);
        listener([...geometry]);
        return () => {
          listeners.delete(listener);
        };
      },
      capture: () => {
        stub.captures += 1;
        if (stub.gateNextCapture) {
          stub.gateNextCapture = false;
          return new Promise<FrameSourcePick | null>((resolve) => {
            stub.gates.push(resolve);
          });
        }
        return Promise.resolve(stub.cannedPick);
      },
      cancelCapture: () => {},
      reveal: (handle) => {
        stub.revealed.push(handle);
      },
      flush: () => {},
      getPhase: () => "bound",
      dispose: () => {},
    },
  };
  return stub;
}

function sizeFrame(container: HTMLElement, width: number, height: number) {
  const frame = container.querySelector(".st-review-layer__frame") as HTMLElement;
  Object.defineProperty(frame, "clientWidth", { value: width, configurable: true });
  Object.defineProperty(frame, "clientHeight", { value: height, configurable: true });
  window.dispatchEvent(new Event("resize"));
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("CommentLayer virtual frame source", () => {
  it("renders block pins from child geometry with SVG attributes and zero inline styles", async () => {
    const fixture = createFixture();
    const skOpen = encodeAnchor({ t: "element", sel: "p:nth-of-type(1)", aid: "block-a", v: "v1" });
    const skResolved = encodeAnchor({
      t: "element",
      sel: "p:nth-of-type(2)",
      aid: "block-b",
      v: "v1",
    });
    const created = await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: skOpen },
      body: "Open thread on block A.",
    });
    const closed = await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: skResolved },
      body: "Resolved thread on block B.",
    });
    await fixture.adapter.setState("ws", closed.threadId, "closed");
    const comments = await fixture.adapter.list("ws", TARGET);
    const stub = createStubSource();
    const onSelect = vi.fn();

    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
        onSelect,
      },
    });

    expect(stub.emitted).toHaveLength(2);
    const handleFor = (sectionKey: string) =>
      stub.emitted.find((entry) => entry.sectionKey === sectionKey)?.handle;
    stub.emit([
      {
        handle: handleFor(skOpen)!,
        state: "visible",
        rect: { x: 205, y: 205, width: 100, height: 40 },
      },
      {
        handle: handleFor(skResolved)!,
        state: "visible",
        rect: { x: 205, y: 300, width: 100, height: 40 },
      },
    ]);
    sizeFrame(container, 800, 600);

    await waitFor(() => {
      expect(container.querySelectorAll(".st-review-layer__pin-slot")).toHaveLength(2);
    });

    // Pins sit outside the target, 4px right of its right edge, via attributes only.
    const slots = [...container.querySelectorAll(".st-review-layer__pin-slot")];
    // block A: x = 205 + 100 + 4 = 309, y = 205 - 7 = 198; one-message slot 35px wide.
    expect(slots[0]?.getAttribute("x")).toBe("309");
    expect(slots[0]?.getAttribute("y")).toBe("198");
    expect(slots[0]?.getAttribute("width")).toBe("35");
    expect(slots[0]?.getAttribute("height")).toBe("28");
    expect(slots[0]?.getAttribute("data-pin-placement")).toBe("outside");
    // block B: x = 309, y = 300 - 7 = 293
    expect(slots[1]?.getAttribute("x")).toBe("309");
    expect(slots[1]?.getAttribute("y")).toBe("293");

    // Open vs resolved visual and accessible states.
    const pins = container.querySelectorAll(".st-review-layer__pin-slot .st-review-pin");
    expect(pins).toHaveLength(2);
    expect(pins[0]?.getAttribute("data-resolved")).toBe("false");
    expect(pins[1]?.getAttribute("data-resolved")).toBe("true");
    expect(pins[1]?.getAttribute("aria-label")).toContain("resolved");

    // Strict-CSP structural assertion: no style attribute anywhere in the layer.
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
    expect(
      [...container.querySelectorAll(".st-review-authorship__vignette")].every(
        (node) => !node.hasAttribute("style"),
      ),
    ).toBe(true);

    // Keyboard activation selects the thread and reveals it in the child.
    (pins[0] as HTMLElement).focus();
    await fireEvent.keyDown(pins[0]!, { key: "Enter" });
    await fireEvent.click(pins[0]!);
    expect(onSelect).toHaveBeenCalledWith(created.threadId);
    expect(stub.revealed).toEqual([handleFor(skOpen)]);
  });

  it("keeps a frame pin inside a narrow frame, in the corner below its block", async () => {
    const fixture = createFixture();
    const sk = encodeAnchor({ t: "element", sel: "h1:nth-of-type(1)", aid: "title", v: "v1" });
    await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: sk },
      body: "Title thread on a phone-width frame.",
    });
    const comments = await fixture.adapter.list("ws", TARGET);
    const stub = createStubSource();

    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
      },
    });

    const handle = stub.emitted.find((entry) => entry.sectionKey === sk)?.handle;
    stub.emit([
      { handle: handle!, state: "visible", rect: { x: 260, y: 100, width: 100, height: 40 } },
    ]);
    sizeFrame(container, 360, 600);

    await waitFor(() => {
      expect(container.querySelectorAll(".st-review-layer__pin-slot")).toHaveLength(1);
    });
    const slot = container.querySelector(".st-review-layer__pin-slot")!;
    // Block right edge is the frame edge (360): no room outside. Corner slot:
    // right-aligned inside the frame (360 - 35 - 5), just below the block.
    expect(slot.getAttribute("data-pin-placement")).toBe("corner");
    expect(slot.getAttribute("x")).toBe("320");
    expect(slot.getAttribute("y")).toBe("142");
    expect(slot.getAttribute("width")).toBe("35");
    const pin = slot.querySelector(".st-review-pin")!;
    expect(pin.getAttribute("aria-label")).toBe("Comment thread 1, 1 comment, on 'Title'");
    expect(pin.textContent?.trim()).toBe("");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("keeps text anchors and missing blocks list-only without pins", async () => {
    const fixture = createFixture();
    const skText = encodeAnchor({
      t: "text",
      q: { exact: "42M €", prefix: "target is ", suffix: " across" },
      pos: { start: 10, end: 15 },
      aid: "para-1",
      v: "v1",
    });
    await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: skText },
      body: "Legacy text thread stays list-only.",
    });
    const skMissing = encodeAnchor({
      t: "element",
      sel: "p:nth-of-type(4)",
      aid: "gone",
      v: "v1",
    });
    await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: skMissing },
      body: "Missing block thread.",
    });
    const comments: ReviewComment[] = await fixture.adapter.list("ws", TARGET);
    const stub = createStubSource();

    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
        onReply: vi.fn(),
      },
    });

    // Only the element anchor is watched; the text anchor never crosses the port.
    expect(stub.emitted.map((entry) => entry.sectionKey)).toEqual([skMissing]);
    stub.emit([{ handle: stub.emitted[0]!.handle, state: "missing" }]);
    sizeFrame(container, 800, 600);

    await waitFor(() => {
      expect(container.querySelectorAll(".st-review-layer__pin-slot")).toHaveLength(0);
    });
    // Both threads stay listed in the panel: the text anchor is a structural
    // orphan, the confirmed missing block lands in the orphan section.
    expect(container.querySelector(".st-review-panel")).toBeTruthy();
    expect(container.textContent).toContain("Legacy text thread stays list-only.");
    expect(container.textContent).toContain("Missing block thread.");
    await waitFor(() => expect(container.querySelector(".st-review-orphans")).toBeTruthy());
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("disables capture for read-only reviewers while pins still open", async () => {
    const fixture = createFixture();
    const sk = encodeAnchor({ t: "element", sel: "p:nth-of-type(1)", aid: "ro-block", v: "v1" });
    const created = await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: sk },
      body: "Readable pin.",
    });
    const comments = await fixture.adapter.list("ws", TARGET);
    const stub = createStubSource();
    const onSelect = vi.fn();

    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
        canComment: false,
        onSelect,
      },
    });

    stub.emit([
      {
        handle: stub.emitted[0]!.handle,
        state: "visible",
        rect: { x: 77, y: 77, width: 120, height: 40 },
      },
    ]);
    sizeFrame(container, 800, 600);

    await waitFor(() => {
      expect(container.querySelectorAll(".st-review-layer__pin-slot .st-review-pin")).toHaveLength(1);
    });
    expect(screen.queryByRole("button", { name: "Add comment" })).toBeNull();

    const pin = container.querySelector(".st-review-layer__pin-slot .st-review-pin")!;
    await fireEvent.click(pin);
    expect(onSelect).toHaveBeenCalledWith(created.threadId);
    expect(stub.captures).toBe(0);
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("arms a capture, opens the composer on pick, and creates the thread", async () => {
    const fixture = createFixture();
    let comments: ReviewComment[] = [];
    const onCreate = vi.fn(async (payload: { target: { sectionKey?: string }; body: string }) => {
      await fixture.adapter.create({
        tenant: "ws",
        target: { ...TARGET, sectionKey: payload.target.sectionKey },
        body: payload.body,
      });
      comments = await fixture.adapter.list("ws", TARGET);
    });
    const stub = createStubSource();

    const { container, rerender } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
        onCreate,
      },
    });
    sizeFrame(container, 800, 600);

    const pickedKey = encodeAnchor({
      t: "element",
      sel: "p:nth-of-type(3)",
      aid: "block-c",
      v: "v1",
    });
    const picked = { sectionKey: pickedKey, rect: { x: 205, y: 410, width: 100, height: 40 } };
    stub.gateNextCapture = true;

    await fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    expect(stub.captures).toBe(1);
    stub.gates.shift()?.(picked);
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Add comment" })).toBeTruthy());

    await fireEvent.input(screen.getByRole("textbox"), { target: { value: "Picked from frame." } });
    await fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0]![0].target.sectionKey).toBe(pickedKey);
    expect(container.querySelectorAll("[style]")).toHaveLength(0);

    await rerender({ comments });
    stub.emit([{ handle: 0, state: "visible", rect: { x: 205, y: 410, width: 100, height: 40 } }]);
    await waitFor(() => {
      expect(container.querySelectorAll(".st-review-layer__pin-slot")).toHaveLength(1);
    });
  });

  it("clusters two threads on one section key and maps author colors to the finite palette", async () => {
    const fixture = createFixture();
    const sk = encodeAnchor({ t: "element", sel: "p:nth-of-type(1)", aid: "shared", v: "v1" });
    await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: sk },
      body: "First thread on the shared block.",
    });
    await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: sk },
      body: "Second thread on the shared block.",
    });
    const comments = await fixture.adapter.list("ws", TARGET);
    const stub = createStubSource();

    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
        onReply: vi.fn(),
      },
    });

    stub.emit([
      {
        handle: stub.emitted[0]!.handle,
        state: "visible",
        rect: { x: 205, y: 205, width: 100, height: 40 },
      },
      {
        handle: stub.emitted[1]!.handle,
        state: "visible",
        rect: { x: 205, y: 205, width: 100, height: 40 },
      },
    ]);
    sizeFrame(container, 800, 600);

    await waitFor(() => {
      expect(container.querySelector('button[data-pin-variant="cluster"]')).toBeTruthy();
    });
    expect(container.querySelectorAll(".st-review-layer__pin-slot")).toHaveLength(1);

    const vignette = container.querySelector(".st-review-authorship__vignette") as HTMLElement;
    expect(vignette?.hasAttribute("style")).toBe(false);
    expect([...vignette.classList].some((name) => name.startsWith("st-review-authorship__vignette--tone-"))).toBe(
      true,
    );
  });

  it("keeps a thread pending (neither orphan nor announced) until the frame agent reports the block missing", async () => {
    const fixture = createFixture();
    const sk = encodeAnchor({ t: "element", sel: "p:nth-of-type(1)", aid: "pending-block", v: "v1" });
    const created = await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: sk },
      body: "Thread waiting on the frame agent.",
    });
    const comments = await fixture.adapter.list("ws", TARGET);
    const stub = createStubSource();
    const onOrphansChange = vi.fn();

    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
        onReply: vi.fn(),
        onOrphansChange,
      },
    });

    const handle = stub.emitted[0]!.handle;
    const liveRegion = () => container.querySelector('[aria-live="polite"]')?.textContent?.trim() ?? "";

    // Before any geometry snapshot the agent has not resolved the handle yet:
    // the thread is pending — listed, not pinned, not an orphan, not announced.
    expect(liveRegion()).not.toMatch(/unattached|orphan/i);
    expect(onOrphansChange).toHaveBeenLastCalledWith([]);
    expect(container.querySelector(".st-review-panel")).toBeTruthy();
    expect(container.textContent).toContain("Thread waiting on the frame agent.");
    expect(container.querySelector(".st-review-orphans")).toBeNull();
    expect(container.querySelectorAll(".st-review-layer__pin-slot")).toHaveLength(0);

    // The agent resolved the section key against the child edition and reports
    // the block missing (production shape: no extra flag on the geometry entry):
    // the thread is now an orphan and it is announced.
    stub.emit([{ handle, state: "missing" }]);
    await waitFor(() => {
      const last = onOrphansChange.mock.calls.at(-1)![0] as Array<{ threadId: string }>;
      expect(last.map((thread) => thread.threadId)).toEqual([created.threadId]);
    });
    await waitFor(() => expect(liveRegion()).toMatch(/unattached \(orphan\)/i));
    expect(container.querySelector(".st-review-orphans")).toBeTruthy();
    expect(container.textContent).toContain("Thread waiting on the frame agent.");
  });

  it("does not announce a thread that simply has no geometry yet, then attaches it", async () => {
    const fixture = createFixture();
    const sk = encodeAnchor({ t: "element", sel: "p:nth-of-type(2)", aid: "late-block", v: "v1" });
    await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: sk },
      body: "Thread pinned once the child answers.",
    });
    const comments: ReviewComment[] = await fixture.adapter.list("ws", TARGET);
    const stub = createStubSource();
    const onOrphansChange = vi.fn();

    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
        onReply: vi.fn(),
        onOrphansChange,
      },
    });

    const liveRegion = () => container.querySelector('[aria-live="polite"]')?.textContent?.trim() ?? "";
    expect(liveRegion()).not.toMatch(/unattached|orphan/i);
    expect(onOrphansChange).toHaveBeenLastCalledWith([]);

    stub.emit([
      {
        handle: stub.emitted[0]!.handle,
        state: "visible",
        rect: { x: 100, y: 120, width: 80, height: 40 },
      },
    ]);
    sizeFrame(container, 800, 600);

    await waitFor(() => {
      expect(container.querySelectorAll(".st-review-layer__pin-slot")).toHaveLength(1);
    });
    expect(onOrphansChange).toHaveBeenLastCalledWith([]);
    expect(liveRegion()).not.toMatch(/unattached|orphan/i);
  });

  it("renders the layer and its panel copy from a partial labels override", async () => {
    const fixture = createFixture();
    const sk = encodeAnchor({ t: "element", sel: "p:nth-of-type(1)", aid: "labelled", v: "v1" });
    await fixture.adapter.create({
      tenant: "ws",
      target: { ...TARGET, sectionKey: sk },
      body: "Thread on a labelled layer.",
    });
    const comments: ReviewComment[] = await fixture.adapter.list("ws", TARGET);
    const stub = createStubSource();

    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
        onReply: vi.fn(),
        labels: {
          addComment: "Ajouter un commentaire",
          pinsLabel: "Repères de commentaire",
          panelTitle: "Remarques",
          panelFilterGroup: "Filtrer les fils",
          panelFilterAll: "Tous",
        },
      },
    });

    expect(screen.getByRole("button", { name: "Ajouter un commentaire" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Repères de commentaire" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Remarques" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Filtrer les fils" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Tous/ })).toBeTruthy();
    // Untouched keys keep their English default.
    expect(container.textContent).toContain("1 comment");
  });
});
