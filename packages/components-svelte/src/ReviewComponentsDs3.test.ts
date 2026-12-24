import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, fireEvent, waitFor } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { describe, expect, it, vi } from "vitest";
import {
  AnchorTooLongError,
  ReviewAdapterError,
  createFixtureCommentsAdapter,
  encodeAnchor,
  formatSyntheticToolCallId,
  groupCommentsIntoThreads,
  type CollaborationActor,
  type CommentTarget,
  type ReviewComment,
} from "@sentropic/design-system-review-core";
import CommentAuthorship from "./lib/CommentAuthorship.svelte";
import CommentPin from "./lib/CommentPin.svelte";
import CommentComposer from "./lib/CommentComposer.svelte";
import CommentThread from "./lib/CommentThread.svelte";
import {
  formatAnchorEncodeError,
  formatAnchorLabel,
  formatPinAriaLabel,
  formatReviewError,
  isResolutionReply,
  parseCommentBody,
  parseCommentRefs,
  sanitizeActorColor,
} from "./lib/review-markdown.js";
import { defaultReviewLabels, fillLabel, resolveReviewLabels } from "./lib/review-labels.js";

const TENANT = "ws-review";
const TARGET: CommentTarget = { kind: "artifact", id: "art-spec-1" };

const ALICE: CollaborationActor = {
  actorId: "user-alice",
  kind: "human",
  displayLabel: "Alice Martin",
  color: "#2563eb",
};

const BOB: CollaborationActor = {
  actorId: "user-bob",
  kind: "human",
  displayLabel: "Bob Tremblay",
  color: "#059669",
};

const CLAUDE_AGENT: CollaborationActor = {
  actorId: "agent-claude",
  kind: "agent",
  displayLabel: "Claude Reviewer",
  color: "#7c3aed",
};

const NHI_BOT: CollaborationActor = {
  actorId: "nhi-ci",
  kind: "nhi",
  displayLabel: "Policy Bot",
  color: "#0284c7",
};

function createReviewFixture() {
  const humanById = new Map<string, CollaborationActor>([
    [ALICE.actorId, ALICE],
    [BOB.actorId, BOB],
  ]);

  return createFixtureCommentsAdapter({
    caller: { userId: ALICE.actorId, actorKind: "human" },
    workspaceMembers: [ALICE.actorId, BOB.actorId],
    authorshipResolver: {
      resolveHumanActor: (id) => humanById.get(id),
    },
  });
}

describe("DS-3: review-markdown helpers (safe markdown-lite, Ref chips, resolution record)", () => {
  it("keeps raw HTML as escaped literal text and rejects unsafe link protocols", () => {
    const parsed = parseCommentBody(
      '<script>alert("xss")</script> **bold** `code` [bad](javascript:alert(1)) [ok](https://example.com/doc)',
    );
    expect(parsed.blocks.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(parsed.blocks);
    expect(serialized).toContain('<script>alert(\\"xss\\")</script>');
    expect(serialized).not.toContain('"href":"javascript:');
    expect(serialized).toContain('"href":"https://example.com/doc"');
  });

  it("extracts Ref: decision and Ref: track trailers into chips", () => {
    const body = "Promoted after team sign-off.\n\nRef: decision:dec-42\nRef: track:TRK-108";
    const refs = parseCommentRefs(body);
    expect(refs).toEqual([
      { kind: "decision", id: "dec-42", raw: "Ref: decision:dec-42" },
      { kind: "track", id: "TRK-108", raw: "Ref: track:TRK-108" },
    ]);
    const parsed = parseCommentBody(body);
    expect(parsed.refs).toHaveLength(2);
    expect(JSON.stringify(parsed.blocks)).toContain("Promoted after team sign-off.");
    expect(JSON.stringify(parsed.blocks)).not.toContain("Ref: decision:dec-42");
  });

  it("detects resolution replies matching 'Resolved in <version|commit>'", () => {
    expect(isResolutionReply("Resolved in v2.4.0")).toEqual({ version: "v2.4.0" });
    expect(isResolutionReply("Resolved in 782cd2145\n\nFixed typo.")).toEqual({
      version: "782cd2145",
    });
    expect(isResolutionReply("Still investigating this edge case.")).toBeNull();
  });

  it("formats anchor labels as a short quoted excerpt, never a selector/id, and sanitizes actor colors", () => {
    const longQuote = "a".repeat(200);
    const label = formatAnchorLabel({ t: "text", q: { exact: longQuote }, v: "1" });
    expect(Array.from(label).length).toBeLessThanOrEqual(62);
    expect(label.endsWith("…”")).toBe(true);
    expect(
      formatAnchorLabel({
        t: "element",
        sel: "section > p:nth-of-type(2)",
        aid: "sec-intro",
        v: "1",
      }),
    ).toBe("Paragraph");
    expect(formatAnchorLabel(null)).toBe("Document passage");
    expect(
      formatAnchorLabel({ t: "text", q: { exact: "Quarterly revenue target" }, v: "1" }),
    ).toBe("“Quarterly revenue target”");

    expect(sanitizeActorColor("#7c3aed")).toBe("#7c3aed");
    expect(sanitizeActorColor("red; background-image: url(evil)")).toBe("#64748b");
  });

  it("never leaks a selector, an id or a path through the anchor label", () => {
    const anchors = [
      { t: "element", sel: "main > section:nth-of-type(3) p", aid: "sec-risks", v: "1" },
      { t: "region", rect: { x: 0.25, y: 0.5, width: 0.25, height: 0.25 }, v: "1" },
      null,
    ] as const;
    for (const anchor of anchors) {
      const label = formatAnchorLabel(anchor);
      expect(label).not.toMatch(/[#>[\]/\\]/);
      expect(label).not.toContain("sec-risks");
      expect(label).not.toContain("nth-of-type");
    }
    // An authored formatter replaces the default entirely.
    expect(formatAnchorLabel(null, { formatAnchorLabel: () => "custom" })).toBe("custom");
    expect(
      formatAnchorLabel(null, { labels: { ...defaultReviewLabels, anchorElement: "Bloc" } }),
    ).toBe("Bloc");
  });
});

describe("DS-3: CommentAuthorship (two-icon stack on AvatarGroup, single role=img)", () => {
  it("renders a single avatar and accessible label for a human author", () => {
    const { container } = render(CommentAuthorship, {
      props: { author: ALICE },
    });

    const imgRoles = container.querySelectorAll('[role="img"]');
    expect(imgRoles).toHaveLength(1);
    expect(imgRoles[0]?.getAttribute("aria-label")).toBe("Comment by Alice Martin");
    expect(imgRoles[0]?.classList.contains("st-avatarGroup")).toBe(true);

    const vignettes = container.querySelectorAll(".st-review-authorship__vignette");
    expect(vignettes).toHaveLength(1);
    expect(vignettes[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(container.textContent).toContain("Alice Martin");
    expect(container.textContent).not.toContain("on behalf of");
  });

  it("renders two icons (agent + sponsoring owner) under one role=img with inner vignettes aria-hidden", () => {
    const { container } = render(CommentAuthorship, {
      props: { author: CLAUDE_AGENT, sponsor: ALICE },
    });

    const imgRoles = container.querySelectorAll('[role="img"]');
    expect(imgRoles).toHaveLength(1);
    expect(imgRoles[0]?.getAttribute("aria-label")).toBe(
      "Comment by Claude Reviewer, agent, on behalf of Alice Martin",
    );

    const vignettes = container.querySelectorAll(".st-review-authorship__vignette");
    expect(vignettes).toHaveLength(2);
    expect(vignettes[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(vignettes[0]?.getAttribute("data-actor-kind")).toBe("agent");
    expect(vignettes[1]?.getAttribute("aria-hidden")).toBe("true");
    expect(vignettes[1]?.getAttribute("data-actor-kind")).toBe("sponsor");

    expect(container.textContent).toContain("Claude Reviewer");
    expect(container.textContent).toContain("on behalf of Alice Martin");
  });

  it("renders NHI actor kind badge and two-icon fallback after clearing live sessions", async () => {
    const fixture = createReviewFixture();
    const sectionKey = encodeAnchor({ t: "element", sel: "p:nth-of-type(1)", aid: "p-1", v: "1" });
    fixture.setCaller({
      userId: ALICE.actorId,
      actorKind: "nhi",
      agentActor: NHI_BOT,
      runId: "run-99",
    });
    const created = await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey },
      body: "Automated check passed.",
      provenance: { toolCallId: formatSyntheticToolCallId("sess-1", 1) },
    });

    const { container, rerender } = render(CommentAuthorship, {
      props: {
        author: created.authorship.author,
        sponsor: created.authorship.sponsor,
      },
    });
    expect(container.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      "Comment by Policy Bot, nhi, on behalf of Alice Martin",
    );

    // Reload simulation: clear live sessions -> generic "Agent" + sponsoring owner
    fixture.clearLiveSessions();
    const listed = await fixture.adapter.list(TENANT, TARGET);
    await rerender({
      author: listed[0]!.authorship.author,
      sponsor: listed[0]!.authorship.sponsor,
    });
    expect(container.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      "Comment by Agent, agent, on behalf of Alice Martin",
    );
    expect(container.querySelectorAll(".st-review-authorship__vignette")).toHaveLength(2);
  });
});

describe("DS-3: CommentPin", () => {
  it("draws only the message count beside the comment glyph, never the thread index, and fires onActivate", async () => {
    const onActivate = vi.fn();
    render(CommentPin, {
      props: {
        index: 2,
        count: 3,
        unread: true,
        active: true,
        label: "Comment thread, 3 comments, 1 unread, on 'Budget'",
        variant: "inline",
        onActivate,
      },
    });

    const btn = screen.getByRole("button", {
      name: "Comment thread, 3 comments, 1 unread, on 'Budget'",
    });
    expect(btn.getAttribute("tabindex")).toBe("0");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.getAttribute("data-unread")).toBe("true");
    expect(btn.getAttribute("data-resolved")).toBe("false");
    // The thread order stays in the data attribute for hosts, never drawn:
    // the only visible number is the message count.
    expect(btn.getAttribute("data-pin-index")).toBe("2");
    expect(btn.textContent?.trim()).toBe("3");
    expect(btn.querySelector(".st-review-pin__glyph svg")).toBeTruthy();
    expect(btn.querySelector(".st-review-pin__count")?.textContent).toBe("3");
    expect(btn.querySelector(".st-review-pin__unread-dot")).toBeTruthy();
    expect(btn.querySelector(".st-review-pin__resolved-badge")).toBeNull();

    await fireEvent.click(btn);
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it("shows the comment glyph alone (no number) for a one-message thread", () => {
    const { container } = render(CommentPin, {
      props: {
        index: 5,
        count: 1,
        label: "Comment thread, 1 comment, on 'Intro'",
        variant: "inline",
      },
    });

    const btn = container.querySelector("button")!;
    expect(btn.textContent?.trim()).toBe("");
    expect(btn.querySelector(".st-review-pin__count")).toBeNull();
    expect(btn.querySelector(".st-review-pin__glyph svg")).toBeTruthy();
  });

  it("renders the resolved check badge beside the glyph and sets tabindex=-1 on margin duplicates", () => {
    const { container } = render(CommentPin, {
      props: {
        index: 4,
        count: 2,
        resolved: true,
        label: "Comment thread, 2 comments, resolved, on 'Intro'",
        variant: "margin",
      },
    });

    const btn = container.querySelector("button")!;
    expect(btn.getAttribute("tabindex")).toBe("-1");
    expect(btn.getAttribute("data-resolved")).toBe("true");
    expect(btn.classList.contains("st-review-pin--resolved")).toBe(true);
    // Resolved is a check badge, not a colour alone: the comment glyph and
    // the message count stay visible next to it.
    expect(btn.querySelector(".st-review-pin__glyph svg")).toBeTruthy();
    expect(btn.querySelector(".st-review-pin__resolved-badge svg")).toBeTruthy();
    expect(btn.textContent?.trim()).toBe("2");
  });

  it("marks clusters with their own class so CSS can stack them apart from single threads", () => {
    const { container } = render(CommentPin, {
      props: {
        index: 1,
        count: 5,
        label: "2 threads clustered, 5 comments, on 'Intro'",
        variant: "cluster",
      },
    });

    const btn = container.querySelector("button")!;
    expect(btn.classList.contains("st-review-pin--cluster")).toBe(true);
    expect(btn.textContent?.trim()).toBe("5");
  });

  it("keeps a 24px minimum target, a stacked cluster shape, and a non-colour active ring in CSS", () => {
    const source = readFileSync(resolve("src/lib/CommentPin.svelte"), "utf8");
    // Target floor never drops below 24px, including the reduced narrow form.
    expect(source).toContain("min-height: 1.5rem");
    expect(source).toContain("min-width: 1.5rem");
    expect(source).toContain("@media (max-width: 47.999rem)");
    // Cluster: an offset sheet behind the pin (stacked shape, not colour).
    expect(source).toMatch(/\.st-review-pin--cluster\s*\{[^}]*3px -3px/s);
    // Active: a double ring shadow on top of the filled state.
    expect(source).toContain(".st-review-pin--active");
    expect(source).toMatch(/\.st-review-pin--active\s*\{[^}]*box-shadow/s);
    expect(source).toContain(".st-review-pin__resolved-badge");
    // Active cluster keeps both signs: the ring layers, and the sheet moved
    // outside the ring (a plain --cluster shadow replaced the ring).
    expect(source).toMatch(/\.st-review-pin--cluster\.st-review-pin--active\s*\{[^}]*0 0 0 4px/s);
    expect(source).toMatch(/\.st-review-pin--cluster\.st-review-pin--active\s*\{[^}]*6px -6px/s);
    // Focus outline sits outside the active ring band (2-4px), not under it.
    expect(source).toMatch(/\.st-review-pin--active:focus-visible\s*\{[^}]*outline-offset:\s*5px/s);
    // Resolved is marked by the badge, not by dimming the glyph/count.
    expect(source).not.toContain("opacity: 0.55");
  });
});

describe("DS-3: CommentComposer", () => {
  it("rejects empty body inline with role=alert and submits via Cmd/Ctrl+Enter", async () => {
    const onSubmit = vi.fn();
    render(CommentComposer, {
      props: {
        author: ALICE,
        autofocus: true,
        onSubmit,
      },
    });

    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(document.activeElement).toBe(textarea);

    // Attempt empty submit
    await fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/empty/i);

    // Regular Enter inserts newline, does NOT submit
    await fireEvent.input(textarea, { target: { value: "Line 1" } });
    await fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();

    // Ctrl+Enter submits
    await fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("Line 1"));
  });

  it("cancels on Escape with stopPropagation so outer layer is not pre-empted, and traps Tab focus", async () => {
    const onCancel = vi.fn();
    const outerKeydown = vi.fn();
    const wrapper = document.createElement("div");
    wrapper.addEventListener("keydown", outerKeydown);
    document.body.appendChild(wrapper);

    try {
      render(CommentComposer, {
        target: wrapper,
        props: {
          author: ALICE,
          autofocus: true,
          trapFocus: true,
          onCancel,
        },
      });

      const textarea = screen.getByRole("textbox");
      const submitBtn = screen.getByRole("button", { name: "Comment" });

      // Shift+Tab from first focusable wraps to last
      await fireEvent.keyDown(textarea, { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(submitBtn);

      // Tab from last focusable wraps back to textarea
      await fireEvent.keyDown(submitBtn, { key: "Tab" });
      expect(document.activeElement).toBe(textarea);

      // Escape cancels and does NOT bubble to outer wrapper when onCancel is bound
      outerKeydown.mockClear();
      await fireEvent.keyDown(textarea, { key: "Escape" });
      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(outerKeydown).not.toHaveBeenCalled();
    } finally {
      wrapper.remove();
    }
  });

  it("lets Escape bubble when onCancel is unbound (permanent reply composer) and keeps focus on textarea after submit", async () => {
    const outerEscape = vi.fn();
    const wrapper = document.createElement("div");
    wrapper.addEventListener("keydown", (event) => {
      if (event.key === "Escape") outerEscape();
    });
    document.body.appendChild(wrapper);

    try {
      const onSubmit = vi.fn(async () => {
        await Promise.resolve();
      });
      render(CommentComposer, {
        target: wrapper,
        props: {
          author: ALICE,
          autofocus: false,
          trapFocus: false,
          onSubmit,
        },
      });

      const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
      textarea.focus();
      expect(document.activeElement).toBe(textarea);

      // Escape bubbles out because onCancel is not bound
      await fireEvent.keyDown(textarea, { key: "Escape" });
      expect(outerEscape).toHaveBeenCalledTimes(1);

      // Focus stays in the reply textarea after async submission completes
      await fireEvent.input(textarea, { target: { value: "Persistent reply" } });
      await fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
      await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("Persistent reply"));
      await waitFor(() => expect(document.activeElement).toBe(textarea));
    } finally {
      wrapper.remove();
    }
  });

  it("rejects over-cap anchor inline and surfaces async 400 cap rejections preserving draft", async () => {
    const onSubmit = vi.fn();
    const { rerender } = render(CommentComposer, {
      props: {
        author: ALICE,
        anchorError: "Selection anchor exceeds the 2048-character limit.",
        onSubmit,
      },
    });

    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    await fireEvent.input(textarea, { target: { value: "Valid text" } });
    await fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("2048");

    // Simulate server 400 rejection on submit -> draft preserved + role=alert
    const failingSubmit = vi.fn().mockRejectedValue(
      new ReviewAdapterError("SECTION_KEY_TOO_LONG", 400, "sectionKey exceeds 2048 characters."),
    );
    await rerender({
      author: ALICE,
      anchorError: null,
      onSubmit: failingSubmit,
    });
    await fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("2048"));
    expect(textarea.value).toBe("Valid text");
  });
});

describe("DS-3: CommentThread integrated with port-shaped fixture adapter", () => {
  it("renders quote, Open/Resolved pill, two-icon agent reply, run link, Ref chips, and resolution record", async () => {
    const fixture = createReviewFixture();
    const sectionKey = encodeAnchor({
      t: "text",
      q: { exact: "Quarterly revenue target", prefix: "The ", suffix: " is due." },
      pos: { start: 4, end: 28 },
      v: "v1",
    });

    const root = await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey },
      body: "Please verify **Q4** `<script>alert(1)</script>` numbers.",
    });

    // Sponsored agent replies with live runId + Ref trailer + resolution record
    fixture.setCaller({
      userId: ALICE.actorId,
      actorKind: "agent",
      agentActor: CLAUDE_AGENT,
      runId: "run-42",
    });
    await fixture.adapter.reply({
      tenant: TENANT,
      target: { ...TARGET, sectionKey },
      threadId: root.threadId,
      body: "Resolved in v1.4.2\n\nVerified against ledger.\n\nRef: decision:dec-12\nRef: track:TRK-77",
      provenance: { toolCallId: "tc-agent-1" },
    });

    // Non-creator participant (Bob) resolves the thread via threadId
    fixture.setCaller({ userId: BOB.actorId, actorKind: "human" });
    await fixture.adapter.setState(TENANT, root.threadId, "closed");

    const comments = await fixture.adapter.list(TENANT, TARGET);
    const [thread] = groupCommentsIntoThreads(comments);
    expect(thread).toBeDefined();

    const onReopen = vi.fn();
    const { container } = render(CommentThread, {
      props: {
        thread: thread!,
        currentUser: ALICE,
        onReopen,
        onEditComment: vi.fn(),
        onDeleteComment: vi.fn(),
      },
    });

    // Anchor quote + "Resolved" label (NEVER "Closed")
    expect(container.textContent).toContain("Quarterly revenue target");
    expect(container.querySelector(".st-review-thread__state")?.textContent?.trim()).toBe("Resolved");

    // Raw HTML escaped (no script tags created!)
    expect(container.querySelectorAll("script")).toHaveLength(0);
    expect(container.textContent).toContain("<script>alert(1)</script>");
    expect(container.querySelector("strong")?.textContent).toBe("Q4");

    // Two authorship blocks: 1 icon for Alice's root, 2 icons for Claude on behalf of Alice
    const authorshipImgs = container.querySelectorAll('.st-review-authorship [role="img"]');
    expect(authorshipImgs).toHaveLength(2);
    expect(authorshipImgs[0]?.getAttribute("aria-label")).toBe("Comment by Alice Martin");
    expect(authorshipImgs[1]?.getAttribute("aria-label")).toBe(
      "Comment by Claude Reviewer, agent, on behalf of Alice Martin",
    );

    // Run link rendered for live runId
    const runLink = container.querySelector(".st-review-thread__run-link");
    expect(runLink?.textContent).toContain("run-42");

    // Resolution record + Ref link chips
    expect(container.querySelector('[data-resolution-record="true"]')).toBeTruthy();
    const chips = container.querySelectorAll(".st-review-ref-chip");
    expect(chips).toHaveLength(2);
    expect(chips[0]?.textContent).toContain("decision:dec-12");
    expect(chips[1]?.textContent).toContain("track:TRK-77");

    // Own-only edit/delete offered ONLY on Alice's human root comment, NOT on Claude's agent reply under Alice's owner id!
    const editButtons = container.querySelectorAll('button[aria-label="Edit comment"]');
    expect(editButtons).toHaveLength(1);
    const deleteButtons = container.querySelectorAll('button[aria-label="Delete comment"]');
    expect(deleteButtons).toHaveLength(1);

    // Closed thread shows resolved placeholder and Reopen button
    expect(container.textContent).toContain("Comment resolved. Reopen to reply.");
    expect(screen.queryByRole("textbox")).toBeNull();
    await fireEvent.click(screen.getAllByRole("button", { name: "Reopen" })[0]!);
    expect(onReopen).toHaveBeenCalledWith(root.threadId);
  });

  it("supports reply, edit, delete, optional reanchor visibility, slot override, and optimistic rollback with role=alert", async () => {
    const fixture = createReviewFixture();
    const root = await fixture.adapter.create({
      tenant: TENANT,
      target: TARGET, // no sectionKey -> orphan thread
      body: "Initial orphan comment",
    });

    const loadThread = async () => {
      const comments = await fixture.adapter.list(TENANT, TARGET);
      return groupCommentsIntoThreads(comments)[0]!;
    };

    let currentThread = await loadThread();
    const onReanchor = vi.fn();

    const { rerender, container } = render(CommentThread, {
      props: {
        thread: currentThread,
        currentUser: ALICE,
        onReply: async (threadId, body) => {
          await fixture.adapter.reply({ tenant: TENANT, target: currentThread.target, threadId, body });
          currentThread = await loadThread();
          await rerender({ thread: currentThread });
        },
        onEditComment: async (commentId, body) => {
          await fixture.adapter.edit(TENANT, commentId, body);
          currentThread = await loadThread();
          await rerender({ thread: currentThread });
        },
        onDeleteComment: async (commentId) => {
          await fixture.adapter.remove(TENANT, commentId);
        },
        onResolve: async (threadId) => {
          await fixture.adapter.setState(TENANT, threadId, "closed");
          currentThread = await loadThread();
          await rerender({ thread: currentThread });
        },
      },
    });

    // Re-anchor hidden when onReanchor is unbound
    expect(screen.queryByRole("button", { name: "Re-anchor" })).toBeNull();

    // Bind onReanchor -> shown for orphaned thread
    await rerender({ thread: currentThread, onReanchor });
    const reanchorBtn = screen.getByRole("button", { name: "Re-anchor" });
    await fireEvent.click(reanchorBtn);
    expect(onReanchor).toHaveBeenCalledWith(root.threadId);

    // Reply via thread composer — focus remains in reply textarea after submit
    const replyBox = screen.getByRole("textbox");
    (replyBox as HTMLElement).focus();
    await fireEvent.input(replyBox, { target: { value: "Follow-up reply" } });
    await fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    await waitFor(() => expect(container.textContent).toContain("Follow-up reply"));
    await waitFor(() => expect(document.activeElement).toBe(replyBox));

    // Edit own root comment -> cancel restores focus to re-mounted Edit button, save also restores focus
    const editButtons = container.querySelectorAll('button[aria-label="Edit comment"]');
    await fireEvent.click(editButtons[0]!);
    const editTextareaCancel = container.querySelector(".st-review-thread__edit-form textarea") as HTMLTextAreaElement;
    await fireEvent.keyDown(editTextareaCancel, { key: "Escape" });
    await waitFor(() => {
      const remountedEditBtn = container.querySelectorAll('button[aria-label="Edit comment"]')[0];
      expect(document.activeElement).toBe(remountedEditBtn);
    });

    await fireEvent.click(container.querySelectorAll('button[aria-label="Edit comment"]')[0]!);
    const editTextarea = container.querySelector(".st-review-thread__edit-form textarea") as HTMLTextAreaElement;
    expect(editTextarea.value).toBe("Initial orphan comment");
    await fireEvent.input(editTextarea, { target: { value: "Updated root comment" } });
    await fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(container.textContent).toContain("Updated root comment");
      expect(container.textContent).toContain("edited");
    });
    await waitFor(() => {
      const remountedEditBtn = container.querySelectorAll('button[aria-label="Edit comment"]')[0];
      expect(document.activeElement).toBe(remountedEditBtn);
    });

    // Optimistic rollback with role=alert when adapter rejects resolve (caller lacks comment right).
    // With no localization override the adapter's historical message is preserved (P1-5);
    // the pack copy appears only when its key is overridden (P2-4).
    fixture.setCaller({ userId: BOB.actorId, actorKind: "human", canComment: false });
    await fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Caller 'user-bob' does not hold the comment right.",
      ),
    );
    // State rolled back to Open
    expect(container.querySelector(".st-review-thread__state")?.textContent?.trim()).toBe("Open");

    // The same rejection surfaces the localized pack copy when labels are overridden.
    await rerender({
      thread: currentThread,
      currentUser: ALICE,
      labels: { adapterForbidden: "Permission refusée." },
    });
    await fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Permission refusée."),
    );

    // Slot override for commentBody
    const customBody = createRawSnippet((params: () => { comment: ReviewComment }) => ({
      render: () => `<div data-testid="custom-body">${params().comment.id}</div>`,
    }));
    await rerender({ thread: currentThread, commentBody: customBody });
    expect(container.querySelector('[data-testid="custom-body"]')?.textContent).toBe(root.id);
  });
});

describe("DS-3: ReviewLabels (typed label pack, defaults unchanged, partial override)", () => {
  it("keeps every default label identical to the historical copy", () => {
    expect(defaultReviewLabels).toEqual({
      actionFailed: "Action failed. Please try again.",
      adapterForbidden: "You do not have permission to do that.",
      adapterInvalidAssignee: "The assignee is not a member of this workspace.",
      adapterInvalidBody: "Comment body must not be empty.",
      adapterInvalidState: "Invalid comment state.",
      adapterInvalidTarget: "Invalid comment target.",
      adapterNotFound: "Comment thread not found.",
      adapterProvenanceRequired: "This action requires a tool-call id.",
      addComment: "Add comment",
      anchorElement: "Document passage",
      anchorInvalid: "This selection cannot be used as a comment anchor.",
      anchorListItem: "List item",
      anchorParagraph: "Paragraph",
      anchorTitle: "Title",
      anchorTooLong: "Selection anchor exceeds the {limit}-character limit.",
      assignedTo: "Assigned to {name}",
      badgeAgent: "Agent",
      badgeNhi: "NHI",
      cancel: "Cancel",
      captureCancel: "Cancel",
      captureError: "This pick could not be attached. Choose another block.",
      capturePrompt: "Choose a block in the document, or press Escape to cancel.",
      clusterAnnouncement: "{details}, {on}",
      clusterThreadsMany: "{count} threads clustered",
      clusterThreadsOne: "{count} thread clustered",
      clusterTitle: "Clustered comment threads",
      commentBy: "Comment by {name}",
      commentByKind: "Comment by {name}, {kind}",
      commentByKindSponsor: "Comment by {name}, {kind}, on behalf of {sponsor}",
      commentCountMany: "{count} comments",
      commentCountOne: "{count} comment",
      composerCancel: "Cancel",
      composerEmptyBody: "Comment cannot be empty.",
      composerHint: "Cmd/Ctrl+Enter to submit",
      composerHintCancel: "Cmd/Ctrl+Enter to submit · Esc to cancel",
      composerLabel: "Comment body",
      composerPlaceholder: "Add a comment…",
      composerSubmit: "Comment",
      composerTitle: "Add comment",
      deleteComment: "Delete comment",
      discardConfirm: "Discard draft",
      discardKeep: "Keep editing",
      discardMessage: "You have an unsaved comment draft. Discard it and exit review mode?",
      discardTitle: "Discard unsaved comment draft",
      drawerClose: "Close",
      editComment: "Edit comment",
      edited: "edited",
      editedTitle: "Edited {date}",
      kindAgent: "agent",
      kindHuman: "human",
      kindNhi: "nhi",
      onBehalfOf: "on behalf of {name}",
      orphanAnchorRemoved: "Original location removed",
      orphanAnnouncementMany: "{count} comment threads are now unattached (orphans).",
      orphanAnnouncementOne: "1 comment thread is now unattached (orphan).",
      orphansEmptyMessage: "All comment threads are currently anchored to the document.",
      orphansEmptyTitle: "No unattached threads",
      orphansHeading: "No longer attached",
      orphansOpen: "Open ({count})",
      orphansOpenThread: "Open thread {threadId}",
      panelAllThreads: "All threads",
      panelClose: "Close comments panel",
      panelEmptyFilter: 'No threads match the "{filter}" filter.',
      panelEmptyFilterMine: "mine",
      panelEmptyFilterOpen: "open",
      panelEmptyFilterResolved: "resolved",
      panelEmptyHint: "Select text or click an element in Review mode to start a thread.",
      panelEmptyTitle: "No matching threads",
      panelFilterAll: "All",
      panelFilterGroup: "Filter comment threads",
      panelFilterMine: "Mine",
      panelFilterOpen: "Open",
      panelFilterResolved: "Resolved",
      panelTitle: "Comments",
      panelUnattachedCount: "{count} unattached",
      panelUnreadCount: "{count} unread",
      pinLabel: "Comment thread {index}, {count}",
      pinOn: "on '{excerpt}'",
      pinResolved: "resolved",
      pinsLabel: "Comment pins",
      reanchor: "Re-anchor",
      reopen: "Reopen",
      replyLabel: "Reply to thread",
      replyPlaceholder: "Reply…",
      replyPosted: "Reply posted.",
      replySubmit: "Reply",
      resolve: "Resolve",
      resolvedIn: "Resolved in {version}",
      resolvedNotice: "Comment resolved. Reopen to reply.",
      reviewToggleOpenCount: "{count} open",
      reviewToggleUnreadCount: "{count} unread",
      runLink: "Run {runId}",
      save: "Save",
      stateOpen: "Open",
      stateResolved: "Resolved",
      threadCreated: "Comment thread created.",
      threadReopened: "Thread reopened.",
      threadResolved: "Thread resolved.",
      threadSectionLabel: "Comment thread {threadId}",
      unread: "Unread",
      // Floating surfaces (additive).
      allComments: "All comments",
      backToList: "Back to list",
      dateLocale: "",
      discardOnCloseMessage: "You have an unsaved comment draft. Discard it?",
      goToPassage: "Go to passage",
      surfaceClose: "Close",
    });
    expect(resolveReviewLabels()).toBe(defaultReviewLabels);
  });

  it("merges a partial override over the defaults and fills placeholders", () => {
    const copy = resolveReviewLabels({ panelTitle: "Remarques", unread: undefined });
    expect(copy.panelTitle).toBe("Remarques");
    expect(copy.unread).toBe("Unread");
    expect(copy.resolve).toBe("Resolve");
    expect(fillLabel(copy.commentCountMany, { count: 3 })).toBe("3 comments");
    expect(fillLabel("{count} unread", { count: 2 })).toBe("2 unread");
    expect(fillLabel("no slot here", {})).toBe("no slot here");
  });

  it("renders CommentThread with the default copy, then with a partial override", async () => {
    const fixture = createReviewFixture();
    const sectionKey = encodeAnchor({
      t: "text",
      q: { exact: "Quarterly revenue target" },
      v: "v1",
    });
    await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey },
      body: "Please verify the numbers.",
    });
    const comments = await fixture.adapter.list(TENANT, TARGET);
    const [thread] = groupCommentsIntoThreads(comments);

    const onResolve = vi.fn();
    const { container, rerender } = render(CommentThread, {
      props: { thread: thread!, currentUser: ALICE, onResolve },
    });

    expect(container.querySelector(".st-review-thread__anchor")?.textContent).toBe(
      "“Quarterly revenue target”",
    );
    expect(screen.getByRole("button", { name: "Resolve" })).toBeTruthy();
    expect(container.querySelector(".st-review-thread__state")?.textContent?.trim()).toBe("Open");

    await rerender({
      thread: thread!,
      currentUser: ALICE,
      onResolve,
      labels: { resolve: "Résoudre", reopen: "Réouvrir", unread: "Non lu", stateOpen: "Ouvert" },
    });
    expect(screen.getByRole("button", { name: "Résoudre" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resolve" })).toBeNull();
    expect(container.querySelector(".st-review-thread__state")?.textContent?.trim()).toBe(
      "Ouvert",
    );
    // Untouched keys keep their default.
    expect(container.querySelector(".st-review-thread__anchor")?.textContent).toBe(
      "“Quarterly revenue target”",
    );
  });

  it("labels anchors without a text excerpt by block kind, never by selector, and honours the formatter prop", () => {
    const elementAnchor = {
      t: "element",
      sel: "section > p:nth-of-type(4)",
      aid: "sec-9",
      v: "v1",
    } as const;
    expect(formatAnchorLabel(elementAnchor)).toBe("Paragraph");
    expect(
      formatAnchorLabel(elementAnchor, {
        labels: resolveReviewLabels({ anchorParagraph: "Paragraphe" }),
      }),
    ).toBe("Paragraphe");
    expect(
      formatAnchorLabel(
        { t: "element", sel: "article > h1:nth-of-type(1)", v: "v1" } as const,
      ),
    ).toBe("Title");
    expect(formatAnchorLabel({ t: "element", sel: "ul > li:nth-of-type(2)", v: "v1" } as const)).toBe(
      "List item",
    );
    // Unknown blocks keep the neutral fallback; an aid or a scope path never shows.
    expect(
      formatAnchorLabel({ t: "element", sel: "section:nth-of-type(1)", v: "v1" } as const),
    ).toBe(defaultReviewLabels.anchorElement);
    expect(formatAnchorLabel({ t: "element", sel: "#sec-9", aid: "sec-9", v: "v1" } as const)).toBe(
      defaultReviewLabels.anchorElement,
    );
    expect(formatAnchorLabel(elementAnchor, { formatAnchorLabel: () => "Bloc" })).toBe("Bloc");
  });

  it("falls back to the host's own anchorElement for block kinds in older packs, never to English", () => {
    const older = resolveReviewLabels({ anchorElement: "Passage du document" });
    expect(older.anchorParagraph).toBe("Passage du document");
    expect(older.anchorTitle).toBe("Passage du document");
    expect(older.anchorListItem).toBe("Passage du document");
    expect(
      formatAnchorLabel(
        { t: "element", sel: "div > p:nth-of-type(1)", v: "v1" } as const,
        { labels: older },
      ),
    ).toBe("Passage du document");
    // A kind the host does localize still wins over the fallback.
    const partial = resolveReviewLabels({
      anchorElement: "Passage du document",
      anchorTitle: "Titre",
    });
    expect(partial.anchorTitle).toBe("Titre");
    expect(partial.anchorParagraph).toBe("Passage du document");
  });

  it("builds the plain pin accessible name (thread, message count, excerpt), dropping absent segments", () => {
    expect(
      formatPinAriaLabel({
        index: 2,
        count: 3,
        unreadCount: 1,
        resolved: true,
        excerpt: "Quarterly revenue target",
      }),
    ).toBe("Comment thread 2, 3 comments, 1 unread, resolved, on 'Quarterly revenue target'");
    expect(formatPinAriaLabel({ index: 1, count: 1, excerpt: "Alpha" })).toBe(
      "Comment thread 1, 1 comment, on 'Alpha'",
    );
    // The spoken name carries the thread order (the drawn pin still shows
    // only glyph + count), so two pins worded alike stay distinct.
    expect(formatPinAriaLabel({ index: 7, count: 1, excerpt: "Paragraph" })).toBe(
      "Comment thread 7, 1 comment, on 'Paragraph'",
    );
    expect(formatPinAriaLabel({ index: 99, count: 1, excerpt: "Paragraph" })).toBe(
      "Comment thread 99, 1 comment, on 'Paragraph'",
    );
  });

  it("clamps the pin excerpt on a code-point boundary, never splitting a surrogate pair", () => {
    const emojiPin = formatPinAriaLabel({ index: 1, count: 2, excerpt: "🙂".repeat(100) });
    const excerpt = emojiPin.slice(emojiPin.indexOf("'") + 1, emojiPin.lastIndexOf("'"));
    const cps = Array.from(excerpt);
    expect(cps).toHaveLength(60);
    expect(cps[58]).toBe("🙂");
    expect(cps[59]).toBe("…");
    expect(emojiPin).toBe(`Comment thread 1, 2 comments, on '${"🙂".repeat(59)}…'`);
  });

  it("keeps the historical maxLength signature of formatAnchorLabel additive", () => {
    const longTextAnchor = { t: "text", q: { exact: "x".repeat(200) }, v: "v1" } as const;
    expect(formatAnchorLabel(longTextAnchor)).toBe(`“${"x".repeat(59)}…”`);
    expect(formatAnchorLabel(longTextAnchor, 140)).toBe(`“${"x".repeat(139)}…”`);
  });

  it("keeps the historical numeric overload as the type-level signature", () => {
    // `Parameters<T>` resolves against the last declared overload, which must
    // stay the historical numeric one (P2-5). If the overload order regresses,
    // the tuple below stops type-checking in svelte-check.
    type NumericParams = Parameters<typeof formatAnchorLabel>;
    const params: NumericParams = [null, 140];
    expect(formatAnchorLabel(...params)).toBe(defaultReviewLabels.anchorElement);
  });

  it("builds pin labels from segments without altering punctuation-bearing excerpts (P2-3)", () => {
    // clampString keeps its historical whitespace collapse, but the excerpt's
    // own commas survive: no post-interpolation separator split may reorder it.
    expect(formatPinAriaLabel({ index: 1, count: 1, excerpt: "Hello,  spaced, world" })).toBe(
      "Comment thread 1, 1 comment, on 'Hello, spaced, world'",
    );
    // An excerpt whose inner ", , " would yield an empty segment under the old
    // join-then-split is preserved verbatim: the historical split would have
    // silently dropped the middle segment ("Draft, final").
    expect(formatPinAriaLabel({ index: 1, count: 1, excerpt: "Draft, , final" })).toBe(
      "Comment thread 1, 1 comment, on 'Draft, , final'",
    );
  });

  it("drops absent optional pin segments from a localized template without dangling separators (P2-3)", () => {
    const labels = resolveReviewLabels({
      pinLabel: "Fil {index} — {count}",
      pinResolved: "résolu",
      pinOn: "sur « {excerpt} »",
      commentCountOne: "{count} commentaire",
      commentCountMany: "{count} commentaires",
      panelUnreadCount: "{count} non lu",
    });
    expect(formatPinAriaLabel({ index: 1, count: 1, labels })).toBe("Fil 1 — 1 commentaire");
    expect(
      formatPinAriaLabel({
        index: 2,
        count: 2,
        unreadCount: 1,
        resolved: true,
        excerpt: "Extrait",
        labels,
      }),
    ).toBe("Fil 2 — 2 commentaires, 1 non lu, résolu, sur « Extrait »");
  });

  it("maps package adapter error codes onto the pack and keeps host copy external (P2-4)", () => {
    const fr = resolveReviewLabels({
      anchorTooLong: "L'ancre dépasse la limite de {limit} caractères.",
      adapterNotFound: "Fil introuvable.",
      adapterForbidden: "Permission refusée.",
      adapterInvalidBody: "Le commentaire ne peut pas être vide.",
      actionFailed: "Échec de l'action.",
    });
    expect(
      formatReviewError(
        new ReviewAdapterError("NOT_FOUND", 404, "Thread 'x' was not found in tenant 'y'."),
        fr,
      ),
    ).toBe("Fil introuvable.");
    expect(
      formatReviewError(
        new ReviewAdapterError("SECTION_KEY_TOO_LONG", 400, "sectionKey exceeds 2048 characters."),
        fr,
      ),
    ).toBe("L'ancre dépasse la limite de 2048 caractères.");
    expect(
      formatReviewError(
        new ReviewAdapterError("INVALID_BODY", 400, "Comment body must not be empty."),
        fr,
      ),
    ).toBe("Le commentaire ne peut pas être vide.");
    // An adapter code outside the package contract keeps the host-authored message.
    expect(
      formatReviewError(new ReviewAdapterError("CUSTOM" as never, 400, "Host copy."), fr),
    ).toBe("Host copy.");
    // Package anchor errors map through their `code` property, not only their message.
    expect(formatReviewError(new AnchorTooLongError(3000, 2048), fr)).toBe(
      "L'ancre dépasse la limite de 2048 caractères.",
    );
    // Ordinary host-authored errors stay external; non-error rejections fall back to the pack.
    expect(formatReviewError(new Error("Host boom."), fr)).toBe("Host boom.");
    expect(formatReviewError("boom", fr)).toBe("Échec de l'action.");
    // No override for a code's key: the historical adapter message is preserved
    // byte-for-byte even when other keys are overridden (P1-5).
    expect(
      formatReviewError(
        new ReviewAdapterError("FORBIDDEN", 403, "Caller 'user-bob' does not hold the comment right."),
        resolveReviewLabels({ adapterNotFound: "Fil introuvable." }),
      ),
    ).toBe("Caller 'user-bob' does not hold the comment right.");
    expect(
      formatReviewError(
        new ReviewAdapterError("NOT_FOUND", 404, "Thread 'x' was not found in tenant 'y'."),
      ),
    ).toBe("Thread 'x' was not found in tenant 'y'.");
    // Anchor encode failures map through the pack only when overridden (P2-4).
    expect(
      formatAnchorEncodeError(
        { code: "INVALID_ANCHOR", message: "bad anchor shape", maxLength: 2048 },
        resolveReviewLabels({ anchorInvalid: "Ancre invalide." }),
      ),
    ).toBe("Ancre invalide.");
    expect(
      formatAnchorEncodeError({
        code: "ANCHOR_TOO_LONG",
        message: "Encoded anchor length (3000) exceeds the 2048-character cap.",
        maxLength: 2048,
      }),
    ).toBe("Encoded anchor length (3000) exceeds the 2048-character cap.");
  });

  it("preserves the historical main Error.code matching without an override (P2-7)", () => {
    const historical =
      "Encoded anchor length (3000) exceeds the 2048-character sectionKey cap.";
    const withCode = (code: unknown, message = "Host-authored copy.") =>
      Object.assign(new Error(message), { code });
    // No override: `main` only normalised an exact `section_key_too_long`
    // code, or the historical message tokens — everything else is preserved.
    expect(formatReviewError(new AnchorTooLongError(3000, 2048))).toBe(historical);
    expect(formatReviewError(withCode("ANCHOR_TOO_LONG"))).toBe("Host-authored copy.");
    expect(formatReviewError(withCode("Anchor_Too_Long"))).toBe("Host-authored copy.");
    expect(formatReviewError(withCode("SECTION_KEY_TOO_LONG"))).toBe("Host-authored copy.");
    expect(formatReviewError(withCode(["section_key_too_long"]))).toBe("Host-authored copy.");
    expect(formatReviewError(withCode("section_key_too_long"))).toBe(
      "Selection anchor exceeds the 2048-character limit.",
    );
    expect(formatReviewError(new Error("boom ANCHOR_TOO_LONG boom"))).toBe(
      "Selection anchor exceeds the 2048-character limit.",
    );
    expect(formatReviewError(new Error("Host boom."))).toBe("Host boom.");
    // With an `anchorTooLong` override, package anchor codes localise in any case.
    const fr = resolveReviewLabels({
      anchorTooLong: "L'ancre dépasse la limite de {limit} caractères.",
    });
    const frenchTooLong = "L'ancre dépasse la limite de 2048 caractères.";
    expect(formatReviewError(new AnchorTooLongError(3000, 2048), fr)).toBe(frenchTooLong);
    expect(formatReviewError(withCode("anchor_too_long"), fr)).toBe(frenchTooLong);
    expect(formatReviewError(withCode("Section_Key_Too_Long"), fr)).toBe(frenchTooLong);
    // An unrelated override does not widen the historical matching.
    const unrelated = resolveReviewLabels({ adapterNotFound: "Fil introuvable." });
    expect(formatReviewError(new AnchorTooLongError(3000, 2048), unrelated)).toBe(historical);
    expect(formatReviewError(withCode("ANCHOR_TOO_LONG"), unrelated)).toBe(
      "Host-authored copy.",
    );
  });

  it("localises the edit composer through the labels pack (P1-1)", async () => {
    const fixture = createReviewFixture();
    const sectionKey = encodeAnchor({
      t: "text",
      q: { exact: "Quarterly revenue target" },
      v: "v1",
    });
    await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey },
      body: "Please verify the numbers.",
    });
    const comments = await fixture.adapter.list(TENANT, TARGET);
    const [thread] = groupCommentsIntoThreads(comments);

    const labels = {
      editComment: "Modifier le commentaire",
      save: "Enregistrer",
      cancel: "Annuler",
      composerPlaceholder: "Rédigez le commentaire…",
      composerLabel: "Corps du commentaire",
      composerHintCancel: "Cmd/Ctrl+Entrée pour publier · Échap pour annuler",
      composerEmptyBody: "Le commentaire ne peut pas être vide.",
      actionFailed: "Échec de l'action.",
    };
    const onEditComment = vi.fn(async () => {
      throw "network";
    });
    const { container } = render(CommentThread, {
      props: {
        thread: thread!,
        currentUser: ALICE,
        onEditComment,
        labels,
      },
    });

    await fireEvent.click(screen.getByRole("button", { name: "Modifier le commentaire" }));
    const editForm = container.querySelector(".st-review-thread__edit-form")!;
    expect(editForm.querySelector("textarea")?.getAttribute("placeholder")).toBe(
      "Rédigez le commentaire…",
    );
    expect(editForm.querySelector("textarea")?.getAttribute("aria-label")).toBe(
      "Modifier le commentaire",
    );
    expect(editForm.querySelector(".st-review-composer__hint")?.textContent).toBe(
      "Cmd/Ctrl+Entrée pour publier · Échap pour annuler",
    );
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Annuler" })).toBeTruthy();

    // Empty edit submission is refused with the localized copy, not "Comment cannot be empty."
    await fireEvent.input(editForm.querySelector("textarea")!, { target: { value: "" } });
    await fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(container.textContent).toContain("Le commentaire ne peut pas être vide."),
    );
    expect(onEditComment).not.toHaveBeenCalled();

    // A failing edit surfaces the localized generic failure, not "Action failed. Please try again."
    await fireEvent.input(editForm.querySelector("textarea")!, {
      target: { value: "Corps modifié." },
    });
    await fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(container.textContent).toContain("Échec de l'action."));
    expect(onEditComment).toHaveBeenCalledWith(expect.any(String), "Corps modifié.");

    // None of the four edit-composer English defaults remains visible (P1-1).
    expect(container.textContent).not.toContain("Add a comment…");
    expect(container.textContent).not.toContain("Cmd/Ctrl+Enter to submit · Esc to cancel");
    expect(container.textContent).not.toContain("Comment cannot be empty.");
    expect(container.textContent).not.toContain("Action failed. Please try again.");
  });

  it("restores edit focus through a structural attribute when the localized label breaks selectors (P2-2)", async () => {
    const fixture = createReviewFixture();
    const sectionKey = encodeAnchor({
      t: "text",
      q: { exact: "Quarterly revenue target" },
      v: "v1",
    });
    await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey },
      body: "Please verify the numbers.",
    });
    const comments = await fixture.adapter.list(TENANT, TARGET);
    const [thread] = groupCommentsIntoThreads(comments);

    // Quotes, a backslash and a newline: the historical aria-label selector
    // interpolation produced an invalid CSS selector and lost focus.
    const labels = { editComment: 'Modifier \\ "le" commentaire\nsur deux lignes' };
    const { container } = render(CommentThread, {
      props: {
        thread: thread!,
        currentUser: ALICE,
        onEditComment: vi.fn(),
        labels,
      },
    });

    await fireEvent.click(screen.getByRole("button", { name: labels.editComment }));
    const editTextarea = container.querySelector(
      ".st-review-thread__edit-form textarea",
    ) as HTMLTextAreaElement;
    expect(editTextarea).toBeTruthy();

    await fireEvent.keyDown(editTextarea, { key: "Escape" });
    await waitFor(() => {
      const remountedEditBtn = container.querySelector("button[data-comment-action='edit']");
      expect(document.activeElement).toBe(remountedEditBtn);
    });
  });
});
