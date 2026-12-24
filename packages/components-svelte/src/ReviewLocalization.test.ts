import { fireEvent, render, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFixtureCommentsAdapter,
  encodeAnchor,
  type AnchorPayload,
  type CollaborationActor,
  type CommentTarget,
  type ReviewComment,
  type ReviewThread,
} from "@sentropic/design-system-review-core";
import CommentAuthorship from "./lib/CommentAuthorship.svelte";
import CommentComposer from "./lib/CommentComposer.svelte";
import CommentLayer from "./lib/CommentLayer.svelte";
import CommentThread from "./lib/CommentThread.svelte";
import OrphanList from "./lib/OrphanList.svelte";
import ReviewModeToggle from "./lib/ReviewModeToggle.svelte";
import ThreadPanel from "./lib/ThreadPanel.svelte";
import type {
  CommentLayerFrameSource,
  FrameSourceGeometry,
  FrameSourcePick,
} from "./lib/comment-frame-source.js";
import {
  defaultReviewLabels,
  fillLabel,
  resolveReviewLabels,
  REVIEW_LABELS_FR,
  type ReviewLabels,
} from "./lib/review-labels.js";
import { formatAnchorEncodeError } from "./lib/review-markdown.js";

const TENANT = "ws-fr";
const TARGET: Pick<CommentTarget, "kind" | "id"> = { kind: "artifact", id: "art-fr-1" };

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

const AGENT: CollaborationActor = {
  actorId: "agent-claude",
  kind: "agent",
  displayLabel: "Claude Reviewer",
  color: "#7c3aed",
};

const NHI: CollaborationActor = {
  actorId: "nhi-policy",
  kind: "nhi",
  displayLabel: "Policy Bot",
  color: "#b45309",
};

// The shipped French pack overrides every key, so no English default can render
// anywhere in the kit: the key-list assertion of the sweep rejects a partial pack.
const FR_LABELS = REVIEW_LABELS_FR;

// Distinctive synthetic pack (P1-3): every key carries a unique marker, so a
// label whose French value is byte-identical to the English default (`Agent`,
// `NHI`, `agent`, `nhi`) can still prove that the override is consumed — an
// exact rendered-value assertion against the marker fails if the component
// falls back to the default. Placeholders keep their slots (in their original
// order) so interpolation by the component is still exercised.
const SYNTH_LABELS = Object.fromEntries(
  Object.entries(defaultReviewLabels).map(([key, template]) => {
    const placeholders = [...template.matchAll(/\{(\w+)\}/g)]
      .map((match) => `{${match[1]}}`)
      .join(" ");
    return [key, placeholders ? `ZZSYNTH-${key}-ZZ ${placeholders}` : `ZZSYNTH-${key}-ZZ`];
  }),
) as unknown as ReviewLabels;

// --- Localisation sweep helpers (P1-3) -----------------------------------
// A snapshot collects every package-owned string surface of a rendered state:
// every text node outside host-authored prose (comment bodies and their
// previews — package copy lives in paragraphs, badges, hints, headings,
// buttons, live regions and chips alike), plus `aria-label`, resolved
// `aria-labelledby` targets, associated `<label>` text, `title`,
// `placeholder` and `alt` attributes. The sweep is called on each state while
// it is still open (dialogs, composers, popovers, picker, compact Drawer),
// never only after dismissal.

const HOST_CONTENT_SELECTOR = [
  ".st-review-thread__body",
  ".st-review-panel__card-preview",
  ".st-review-orphans__preview",
  ".st-review-layer__cluster-preview",
].join(", ");

function sweepStrings(container: HTMLElement): string[] {
  const strings: string[] = [];
  const push = (value: string | null | undefined) => {
    if (value !== null && value !== undefined && value.trim().length > 0) {
      strings.push(value.trim());
    }
  };
  const isHostContent = (el: Element | null) =>
    el !== null && el.closest(HOST_CONTENT_SELECTOR) !== null;
  for (const el of [container, ...container.querySelectorAll("*")]) {
    if (isHostContent(el)) continue;
    push(el.getAttribute("aria-label"));
    push(el.getAttribute("title"));
    push(el.getAttribute("placeholder"));
    push(el.getAttribute("alt"));
    // Accessible names derived through `aria-labelledby` are resolved to the
    // referenced elements' text instead of trusting rendered text alone.
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      for (const id of labelledBy.split(/\s+/)) {
        if (id.length > 0) push(el.ownerDocument.getElementById(id)?.textContent);
      }
    }
    // Accessible names derived from an associated `<label>` element.
    if (
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    ) {
      for (const label of el.labels ?? []) push(label.textContent);
    }
  }
  // Every remaining text node: paragraphs, status badges, composer hints,
  // compact-panel counters, chips and sr-only live regions included.
  const walker = container.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode()) !== null) {
    const parent = node.parentElement;
    if (parent === null || isHostContent(parent)) continue;
    if (parent.tagName === "SCRIPT" || parent.tagName === "STYLE") continue;
    push(node.textContent);
  }
  return strings;
}

function sweepTokens(value: string): string[] {
  // Hyphenated words stay one token, so fixture ids such as "t-fr-open" can
  // never masquerade as the single-word label "open".
  return value.match(/[A-Za-zÀ-ÖØ-öø-ÿ]+(?:-[A-Za-zÀ-ÖØ-öø-ÿ]+)*/g) ?? [];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Pattern for an English template with placeholders as wildcards, so the
 * sweep matches the *actual* interpolated values rendered (whatever thread
 * id, count, name or excerpt the fixture carried) instead of fixed sample
 * values. Templates without a literal word of length >= 2 (only
 * `clusterAnnouncement`: "{details}, {on}") cannot be matched safely — any
 * comma sentence would qualify — so they return null and are covered by the
 * exact interpolated-value assertions on their surfaces instead.
 */
function englishDefaultPattern(template: string): RegExp | null {
  const literal = template.replace(/\{(\w+)\}/g, " ");
  if (!/[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/.test(literal)) return null;
  const source = template
    .split(/\{(\w+)\}/)
    .map((part, index) =>
      index % 2 === 1 ? ".+?" : escapeRegExp(part).replace(/\s+/g, "\\s+"),
    )
    .join("");
  // Letter boundaries keep a French cognate prefix from matching an English
  // literal ("commentaires" must not satisfy the "comment" pattern).
  return new RegExp(`(?<![A-Za-zÀ-ÖØ-öø-ÿ])${source}(?![A-Za-zÀ-ÖØ-öø-ÿ])`);
}

/**
 * Fails when any English default survives in the snapshot. Single-word
 * labels without placeholders ("Save", "Open", "Close") must not appear as a
 * standalone token; every other template must not match its
 * wildcard-interpolated pattern in any collected string or in the joined
 * snapshot. The only skip is a key whose pack value is byte-identical to the
 * English default (French cognates `kindAgent`, `kindNhi`, `badgeAgent`,
 * `badgeNhi`) — those keys are proven consumed by exact assertions against
 * the distinctive synthetic pack, which is never identical.
 */
function expectNoEnglishDefaults(
  container: HTMLElement,
  context: string,
  pack: Partial<ReviewLabels> = FR_LABELS,
): void {
  const packValues = pack as unknown as Record<string, string | undefined>;
  const strings = sweepStrings(container);
  const snapshot = strings.join(" ").replace(/\s+/g, " ");
  const snapshotTokens = new Set(strings.flatMap(sweepTokens));
  for (const [key, englishTemplate] of Object.entries(defaultReviewLabels)) {
    if (packValues[key] === englishTemplate) continue;
    const literalTokens = sweepTokens(englishTemplate.replace(/\{(\w+)\}/g, " "));
    const hasPlaceholder = /\{(\w+)\}/.test(englishTemplate);
    if (!hasPlaceholder && literalTokens.length === 1) {
      const token = literalTokens[0]!;
      expect(
        snapshotTokens.has(token),
        `${key} single-word default "${token}" visible (${context})`,
      ).toBe(false);
      continue;
    }
    const pattern = englishDefaultPattern(englishTemplate);
    if (pattern === null) continue;
    for (const value of [...strings, snapshot]) {
      expect(
        pattern.test(value),
        `${key} default "${englishTemplate}" visible as "${value}" (${context})`,
      ).toBe(false);
    }
  }
}

interface CommentSpec {
  id: string;
  author: CollaborationActor;
  sponsor?: CollaborationActor;
  body: string;
  createdAt?: string;
  updatedAt?: string;
  runId?: string;
}

function buildThread(
  threadId: string,
  specs: CommentSpec[],
  state: "open" | "closed",
  anchor: AnchorPayload | null,
): ReviewThread {
  return {
    threadId,
    target: { kind: "artifact", id: TARGET.id },
    state,
    anchor,
    comments: specs.map((spec) => ({
      id: spec.id,
      tenant: { workspaceId: TENANT },
      target: { kind: "artifact", id: TARGET.id },
      threadId,
      author: {
        id: spec.author.actorId,
        kind: spec.author.kind,
        displayLabel: spec.author.displayLabel,
      },
      state,
      body: spec.body,
      createdAt: spec.createdAt ?? "2025-12-01T09:00:00.000Z",
      ...(spec.updatedAt !== undefined ? { updatedAt: spec.updatedAt } : {}),
      authorship: {
        author: spec.author,
        ...(spec.sponsor !== undefined ? { sponsor: spec.sponsor } : {}),
        ...(spec.runId !== undefined ? { runId: spec.runId } : {}),
      },
    })),
  };
}

const TEXT_ANCHOR: AnchorPayload = {
  t: "text",
  q: { exact: "Quarterly revenue target is 42M €" },
  aid: "para-1",
  v: "v1",
};

function makeArtifactRoot(html: string): HTMLElement {
  const root = document.createElement("article");
  root.setAttribute("data-review-root", "");
  root.innerHTML = html;
  document.body.appendChild(root);
  root.getBoundingClientRect = () =>
    ({ top: 0, left: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
  let yCursor = 20;
  for (const el of Array.from(root.querySelectorAll("*"))) {
    const top = yCursor;
    yCursor += 60;
    (el as HTMLElement).getBoundingClientRect = () =>
      ({ top, left: 16, right: 760, bottom: top + 40, width: 744, height: 40 }) as DOMRect;
    (el as HTMLElement).scrollIntoView = vi.fn();
  }
  return root;
}

function createFixture() {
  return createFixtureCommentsAdapter({
    caller: { userId: ALICE.actorId, actorKind: "human" },
    workspaceMembers: [ALICE.actorId, BOB.actorId],
    authorshipResolver: {
      resolveHumanActor: (id) => (id === ALICE.actorId ? ALICE : id === BOB.actorId ? BOB : undefined),
    },
  });
}

interface Stub {
  source: CommentLayerFrameSource;
  gates: Array<(pick: FrameSourcePick | null) => void>;
  gateNextCapture: boolean;
  emit: (geometry: FrameSourceGeometry[]) => void;
  cannedPick: FrameSourcePick | null;
}

function createStubSource(): Stub {
  const listeners = new Set<(geometry: FrameSourceGeometry[]) => void>();
  const emitted: Array<{ handle: number; sectionKey: string }> = [];
  let geometry: FrameSourceGeometry[] = [];
  const stub: Stub = {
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
        emitted.push(...entries);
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
        if (stub.gateNextCapture) {
          stub.gateNextCapture = false;
          return new Promise<FrameSourcePick | null>((resolve) => {
            stub.gates.push(resolve);
          });
        }
        return Promise.resolve(stub.cannedPick);
      },
      cancelCapture: () => {},
      reveal: () => {},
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

describe("DS-3: review anchor formatter coverage (P2-1)", () => {
  it("applies the custom anchor formatter to DOM pins, panel cards and orphan null anchors", async () => {
    const root = makeArtifactRoot(
      "<p data-anchor-id=\"para-1\">Quarterly revenue target is 42M € across all regions.</p>",
    );
    const fixture = createFixture();
    const skText = encodeAnchor({
      t: "text",
      q: { exact: "42M €", prefix: "Quarterly revenue target is ", suffix: " across" },
      aid: "para-1",
      v: "v1",
    });
    await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey: skText },
      body: "Vérifiez les chiffres.",
    });
    // No sectionKey -> thread with a null anchor, listed in the orphan section.
    await fixture.adapter.create({ tenant: TENANT, target: TARGET, body: "Fil détaché." });
    const comments: ReviewComment[] = await fixture.adapter.list(TENANT, TARGET);

    const { container } = render(CommentLayer, {
      props: {
        rootEl: root,
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        formatAnchorLabel: () => "BLOC PERSONNALISÉ",
        onReply: vi.fn(),
      },
    });

    await waitFor(() => expect(container.querySelector(".st-review-pin")).toBeTruthy());
    // DOM pin path: the formatter output feeds the pin accessible name (P2-1).
    expect(container.querySelector(".st-review-pin")?.getAttribute("aria-label")).toContain(
      "BLOC PERSONNALISÉ",
    );
    // Panel card anchor keeps the formatter output (already routed through it).
    expect(container.querySelector(".st-review-panel__card-anchor")?.textContent).toBe(
      "BLOC PERSONNALISÉ",
    );
    // Null anchors in the orphan section honour the formatter too (P2-1).
    expect(container.querySelector(".st-review-orphans__excerpt")?.textContent).toBe(
      "BLOC PERSONNALISÉ",
    );
    expect(container.textContent).not.toContain("Original location removed");
    expect(root.isConnected).toBe(true);
  });

  it("applies the custom anchor formatter to virtual frame pins (P2-1)", async () => {
    const fixture = createFixture();
    const sk = encodeAnchor({ t: "element", sel: "p:nth-of-type(1)", aid: "block-a", v: "v1" });
    await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey: sk },
      body: "Bloc annoté.",
    });
    const comments: ReviewComment[] = await fixture.adapter.list(TENANT, TARGET);
    const stub = createStubSource();

    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments,
        currentUser: ALICE,
        anchorSource: stub.source,
        formatAnchorLabel: () => "BLOC CADRE PERSONNALISÉ",
        onReply: vi.fn(),
      },
    });

    const handle = 0;
    stub.emit([{ handle, state: "visible", rect: { x: 100, y: 100, width: 80, height: 40 } }]);
    sizeFrame(container, 800, 600);

    await waitFor(() => {
      expect(container.querySelector(".st-review-layer__pin-slot .st-review-pin")).toBeTruthy();
    });
    const pin = container.querySelector(".st-review-layer__pin-slot .st-review-pin")!;
    expect(pin.getAttribute("aria-label")).toContain("BLOC CADRE PERSONNALISÉ");
    expect(pin.getAttribute("aria-label")).not.toContain("Document passage");
  });
});

describe("DS-3: full non-English label pack across the review kit", () => {
  it("renders every review component with the full French pack and no English default visible", async () => {
    // The pack must be complete: every key overridden, none left to the defaults.
    expect(Object.keys(FR_LABELS).sort()).toEqual(Object.keys(defaultReviewLabels).sort());

    const containers: HTMLElement[] = [];
    const track = (container: HTMLElement) => {
      containers.push(container);
      return container;
    };

    // --- CommentComposer -------------------------------------------------
    const composerEl = track(
      render(CommentComposer, {
        props: { author: ALICE, labels: FR_LABELS, onSubmit: vi.fn(), onCancel: vi.fn() },
      }).container,
    );
    const composer = within(composerEl);
    expect(composerEl.querySelector("textarea")?.getAttribute("placeholder")).toBe(
      FR_LABELS.composerPlaceholder,
    );
    expect(composerEl.querySelector("textarea")?.getAttribute("aria-label")).toBe(
      FR_LABELS.composerLabel,
    );
    expect(composerEl.querySelector(".st-review-composer__hint")?.textContent).toBe(
      FR_LABELS.composerHintCancel,
    );
    expect(composer.getByRole("button", { name: FR_LABELS.composerSubmit })).toBeTruthy();
    expect(composer.getByRole("button", { name: FR_LABELS.composerCancel })).toBeTruthy();
    // Scan while the composer is still open, before any submission/dismissal.
    expectNoEnglishDefaults(composerEl, "composer open");
    await fireEvent.click(composer.getByRole("button", { name: FR_LABELS.composerSubmit }));
    await waitFor(() =>
      expect(composerEl.textContent).toContain(FR_LABELS.composerEmptyBody),
    );
    expectNoEnglishDefaults(composerEl, "composer empty-body error");
    await fireEvent.input(composerEl.querySelector("textarea")!, { target: { value: "Brouillon." } });
    const failingComposerEl = track(
      render(CommentComposer, {
        props: {
          author: ALICE,
          initialBody: "Brouillon.",
          labels: FR_LABELS,
          onSubmit: () => Promise.reject("réseau"),
        },
      }).container,
    );
    await fireEvent.click(
      within(failingComposerEl).getByRole("button", { name: FR_LABELS.composerSubmit }),
    );
    await waitFor(() =>
      expect(failingComposerEl.textContent).toContain(FR_LABELS.actionFailed),
    );
    expectNoEnglishDefaults(failingComposerEl, "composer failure error");

    // --- CommentThread, reply mode ---------------------------------------
    const openThread = buildThread(
      "t-fr-open",
      [
        {
          id: "c1",
          author: ALICE,
          body: "Vérifiez les chiffres du trimestre.",
          updatedAt: "2025-12-01T10:00:00.000Z",
          runId: "run-1",
        },
        { id: "c2", author: BOB, body: "Je confirme les totaux." },
        {
          id: "c2-agent",
          author: AGENT,
          sponsor: ALICE,
          body: "Recalcul automatique terminé.",
        },
      ],
      "open",
      TEXT_ANCHOR,
    );
    openThread.assignedTo = BOB.actorId;
    const threadEl = track(
      render(CommentThread, {
        props: {
          thread: openThread,
          currentUser: ALICE,
          assigneeLabel: BOB.displayLabel,
          labels: FR_LABELS,
          onReply: vi.fn(),
          onResolve: vi.fn(),
          onEditComment: vi.fn(),
          onDeleteComment: vi.fn(),
        },
      }).container,
    );
    const thread = within(threadEl);
    expect(threadEl.querySelector(".st-review-thread")?.getAttribute("aria-label")).toBe(
      "Fil de commentaires t-fr-open",
    );
    expect(threadEl.querySelector(".st-review-thread__anchor")?.textContent).toBe(
      "“Quarterly revenue target is 42M €”",
    );
    expect(threadEl.querySelector(".st-review-thread__state")?.textContent?.trim()).toBe("Ouvert");
    expect(threadEl.textContent).toContain("Assigné à Bob Tremblay");
    expect(thread.getByRole("button", { name: "Résoudre" })).toBeTruthy();
    const replyBox = thread.getByRole("textbox", { name: "Répondre au fil" });
    expect(replyBox.getAttribute("placeholder")).toBe(FR_LABELS.replyPlaceholder);
    expect(threadEl.querySelector(".st-review-composer__hint")?.textContent).toBe(
      FR_LABELS.composerHint,
    );
    expect(thread.getByRole("button", { name: "Répondre" })).toBeTruthy();
    expect(thread.getByRole("button", { name: "Modifier le commentaire" })).toBeTruthy();
    expect(thread.getByRole("button", { name: "Supprimer le commentaire" })).toBeTruthy();
    expect(threadEl.textContent).toContain("modifié");
    expect(threadEl.querySelector(".st-review-thread__edited")?.getAttribute("title")).toBe(
      "Modifié le 2025-12-01T10:00:00.000Z",
    );
    expect(threadEl.textContent).toContain("Exécution run-1");
    // Sponsored-agent authorship speaks French everywhere (P1-4): accessible
    // name (interpolated), kind badge and the visible sponsor line.
    const authorshipNames = [...threadEl.querySelectorAll('[aria-label^="Commentaire de"]')].map(
      (el) => el.getAttribute("aria-label"),
    );
    expect(authorshipNames).toContain("Commentaire de Alice Martin");
    expect(authorshipNames).toContain(
      "Commentaire de Claude Reviewer, agent, au nom d'Alice Martin",
    );
    expect(threadEl.querySelector(".st-review-authorship__kind")?.textContent?.trim()).toBe(
      FR_LABELS.badgeAgent,
    );
    expect(threadEl.querySelector(".st-review-authorship__sponsor")?.textContent).toContain(
      "au nom d'Alice Martin",
    );
    expectNoEnglishDefaults(threadEl, "thread reply mode");

    // --- CommentThread, edit mode (P1-1 regression) ------------------------
    await fireEvent.click(thread.getByRole("button", { name: "Modifier le commentaire" }));
    const editForm = threadEl.querySelector(".st-review-thread__edit-form")!;
    expect(editForm.querySelector("textarea")?.getAttribute("aria-label")).toBe(
      FR_LABELS.editComment,
    );
    expect(editForm.querySelector("textarea")?.getAttribute("placeholder")).toBe(
      FR_LABELS.composerPlaceholder,
    );
    expect(editForm.querySelector(".st-review-composer__hint")?.textContent).toBe(
      FR_LABELS.composerHintCancel,
    );
    expect(thread.getByRole("button", { name: "Enregistrer" })).toBeTruthy();
    expect(thread.getByRole("button", { name: "Annuler" })).toBeTruthy();
    // Scan with the edit composer still open, before Escape dismisses it.
    expectNoEnglishDefaults(threadEl, "thread edit composer open");
    await fireEvent.input(editForm.querySelector("textarea")!, {
      target: { value: "" },
    });
    await fireEvent.click(thread.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(threadEl.textContent).toContain(FR_LABELS.composerEmptyBody),
    );
    await fireEvent.keyDown(editForm.querySelector("textarea")!, { key: "Escape" });

    // --- CommentThread, resolved mode -------------------------------------
    const resolvedThread = buildThread(
      "t-fr-done",
      [{ id: "c3", author: ALICE, body: "Resolved in v2" }],
      "closed",
      TEXT_ANCHOR,
    );
    const resolvedEl = track(
      render(CommentThread, {
        props: { thread: resolvedThread, currentUser: ALICE, labels: FR_LABELS, onReopen: vi.fn() },
      }).container,
    );
    const resolved = within(resolvedEl);
    expect(resolvedEl.querySelector(".st-review-thread__state")?.textContent?.trim()).toBe(
      "Résolu",
    );
    expect(resolvedEl.textContent).toContain("Résolu dans v2");
    expect(resolvedEl.textContent).toContain(FR_LABELS.resolvedNotice);
    // Header and footer both expose Reopen in resolved mode.
    expect(resolved.getAllByRole("button", { name: "Réouvrir" }).length).toBeGreaterThan(0);
    expectNoEnglishDefaults(resolvedEl, "thread resolved mode");

    // --- OrphanList -------------------------------------------------------
    const orphanThread = buildThread(
      "t-fr-orphan",
      [{ id: "c4", author: NHI, sponsor: ALICE, body: "Fil détaché du document." }],
      "open",
      null,
    );
    const orphanEl = track(
      render(OrphanList, {
        props: {
          threads: [orphanThread],
          currentUser: ALICE,
          labels: FR_LABELS,
          onSelect: vi.fn(),
          onReanchor: vi.fn(),
          onResolve: vi.fn(),
        },
      }).container,
    );
    const orphans = within(orphanEl);
    expect(orphanEl.textContent).toContain("Plus rattachés");
    expect(orphanEl.querySelector(".st-review-orphans__excerpt")?.textContent).toBe(
      FR_LABELS.orphanAnchorRemoved,
    );
    const openButton = orphans.getByRole("button", {
      name: "Ouvrir le fil t-fr-orphan",
    });
    expect(openButton.textContent?.trim()).toBe("Ouvrir (1)");
    expect(orphans.getByRole("button", { name: "Rattacher" })).toBeTruthy();
    expect(orphans.getByRole("button", { name: "Résoudre" })).toBeTruthy();
    // Sponsored NHI authorship in the orphan list (P1-4).
    expect(
      orphanEl.querySelector('[aria-label^="Commentaire de"]')?.getAttribute("aria-label"),
    ).toBe("Commentaire de Policy Bot, nhi, au nom d'Alice Martin");
    expectNoEnglishDefaults(orphanEl, "orphan list");

    const orphanEmptyEl = track(
      render(OrphanList, { props: { threads: [], currentUser: ALICE, labels: FR_LABELS } })
        .container,
    );
    expect(orphanEmptyEl.textContent).toContain("Aucun fil non rattaché");
    expect(orphanEmptyEl.textContent).toContain(FR_LABELS.orphansEmptyMessage);
    expectNoEnglishDefaults(orphanEmptyEl, "orphan list empty");

    // --- ThreadPanel: list, badges, detail actions, empty-filter (P1-2) ----
    const attachedThread = buildThread(
      "t-fr-attached",
      [{ id: "c5", author: AGENT, sponsor: ALICE, body: "Chiffres vérifiés." }],
      "open",
      TEXT_ANCHOR,
    );
    const panelProps = {
      threads: [attachedThread],
      orphaned: [orphanThread],
      currentUser: ALICE,
      labels: FR_LABELS,
      onClose: vi.fn(),
      onResolve: vi.fn(),
      onReopen: vi.fn(),
      onReply: vi.fn(),
    };
    const panelRender = render(ThreadPanel, { props: panelProps });
    const panelEl = track(panelRender.container);
    const panel = within(panelEl);
    expect(panel.getByRole("heading", { name: "Commentaires" })).toBeTruthy();
    expect(panel.getByRole("group", { name: FR_LABELS.panelFilterGroup })).toBeTruthy();
    for (const tab of ["Tous", "Ouverts", "Résolus", "Les miens"]) {
      expect(panel.getByRole("button", { name: new RegExp(`^${tab}`) })).toBeTruthy();
    }
    expect(panelEl.textContent).toContain("2 non lus");
    expect(panelEl.textContent).toContain("1 non rattachés");
    // Single-word `unread` key: the card dot's aria-label must speak French.
    expect(
      panelEl.querySelector(".st-review-panel__unread-dot")?.getAttribute("aria-label"),
    ).toBe("Non lu");
    expect(panel.getByRole("button", { name: FR_LABELS.panelClose })).toBeTruthy();
    expect(panelEl.querySelector(".st-review-panel__card-badges")?.textContent).toContain("Ouvert");
    expect(panelEl.textContent).toContain("1 commentaire");
    // Sponsored-agent authorship on the panel card (P1-4).
    expect(
      panelEl.querySelector('[aria-label^="Commentaire de"]')?.getAttribute("aria-label"),
    ).toBe("Commentaire de Claude Reviewer, agent, au nom d'Alice Martin");
    expectNoEnglishDefaults(panelEl, "panel list");

    // Detail view (host-controlled activeThreadId): back link, live
    // announcements through the panel wrappers.
    await fireEvent.click(
      panelEl.querySelector('.st-review-panel__thread-card[data-thread-id="t-fr-attached"]')!,
    );
    await panelRender.rerender({ activeThreadId: "t-fr-attached" });
    await waitFor(() =>
      expect(panel.getByRole("button", { name: "Tous les fils" })).toBeTruthy(),
    );
    expectNoEnglishDefaults(panelEl, "panel detail");
    await fireEvent.click(panel.getByRole("button", { name: "Résoudre" }));
    await waitFor(() => expect(panelEl.textContent).toContain("Fil résolu."));
    await fireEvent.click(panel.getByRole("button", { name: "Tous les fils" }));
    await panelRender.rerender({ activeThreadId: null });
    await waitFor(() =>
      expect(panel.queryByRole("button", { name: "Tous les fils" })).toBeNull(),
    );

    // Active `mine` filter with only Bob-authored threads: localized filter
    // description, never the internal identifier (P1-2).

    const minePanel = track(
      render(ThreadPanel, {
        props: { ...panelProps, threads: [], orphaned: [orphanThread], filter: "mine" as const },
      }).container,
    );
    expect(minePanel.textContent).toContain("Aucun fil correspondant");
    expect(minePanel.textContent).toContain("Aucun fil ne correspond au filtre « les miens ».");
    expect(minePanel.textContent).not.toContain('No threads match the "mine" filter.');
    expect(minePanel.textContent).not.toContain('"mine"');
    expectNoEnglishDefaults(minePanel, "panel empty mine filter");

    const allEmptyPanel = track(
      render(ThreadPanel, {
        props: { ...panelProps, threads: [], orphaned: [], filter: "all" as const },
      }).container,
    );
    expect(allEmptyPanel.textContent).toContain("Aucun fil correspondant");
    expect(allEmptyPanel.textContent).toContain(FR_LABELS.panelEmptyHint);
    expectNoEnglishDefaults(allEmptyPanel, "panel empty all filter");

    // Compact panel (<48rem Drawer bottom sheet): the Drawer close button
    // takes its accessible name from the pack (P1-4), scanned while open.
    const compactPanelEl = track(
      render(ThreadPanel, {
        props: { ...panelProps, compact: true, onClose: vi.fn() },
      }).container,
    );
    const compactPanel = within(compactPanelEl);
    expect(compactPanel.getByRole("button", { name: FR_LABELS.drawerClose })).toBeTruthy();
    expect(compactPanelEl.querySelector(".st-drawer__close")?.getAttribute("aria-label")).toBe(
      FR_LABELS.drawerClose,
    );
    // The compact-meta badges speak French (P1-3 counterexample): reverting
    // either counter at ThreadPanel.svelte:413/418 to its English default
    // must fail here — exact values plus the all-text sweep below.
    expect(
      compactPanelEl.querySelector(".st-review-panel__unread-count")?.textContent?.trim(),
    ).toBe(fillLabel(FR_LABELS.panelUnreadCount, { count: 2 }));
    expect(
      compactPanelEl.querySelector(".st-review-panel__orphan-count")?.textContent?.trim(),
    ).toBe(fillLabel(FR_LABELS.panelUnattachedCount, { count: 1 }));
    expectNoEnglishDefaults(compactPanelEl, "panel compact drawer open");

    // --- CommentLayer, DOM mode: pins, announcements, composer ------------
    const root = makeArtifactRoot(`
      <p data-anchor-id="para-1">Quarterly revenue target is 42M € across all regions.</p>
      <p data-anchor-id="para-2">Note annexe pour un bloc annoté.</p>
    `);
    const fixture = createFixture();
    const skText2 = encodeAnchor({
      t: "text",
      q: { exact: "42M €", prefix: "Quarterly revenue target is ", suffix: " across" },
      aid: "para-1",
      v: "v1",
    });
    const skElem = encodeAnchor({ t: "element", sel: "p:nth-of-type(2)", aid: "para-2", v: "v1" });
    const textThread = await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey: skText2 },
      body: "Vérifiez les chiffres.",
    });
    fixture.setCaller({ userId: BOB.actorId, actorKind: "human" });
    await fixture.adapter.reply({
      tenant: TENANT,
      target: { ...TARGET, sectionKey: skText2 },
      threadId: textThread.threadId,
      body: "Totaux confirmés par Bob.",
    });
    fixture.setCaller({ userId: ALICE.actorId, actorKind: "human" });
    const elemThread = await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey: skElem },
      body: "Bloc annoté par Alice.",
    });
    await fixture.adapter.setState(TENANT, elemThread.threadId, "closed");
    await fixture.adapter.create({ tenant: TENANT, target: TARGET, body: "Fil détaché." });
    const layerComments = await fixture.adapter.list(TENANT, TARGET);

    const layerEl = track(
      render(CommentLayer, {
        props: {
          rootEl: root,
          mode: "review",
          target: TARGET,
          artifactVersion: "v1",
          comments: layerComments,
          currentUser: ALICE,
          labels: FR_LABELS,
          onReply: vi.fn(),
          onCreate: vi.fn(),
        },
      }).container,
    );
    const layer = within(layerEl);
    await waitFor(() =>
      expect(layerEl.querySelectorAll(".st-review-pin").length).toBeGreaterThanOrEqual(2),
    );
    expect(layer.getByRole("group", { name: "Repères de commentaires" })).toBeTruthy();
    const pinLabels = [...layerEl.querySelectorAll(".st-review-pin")].map((pin) =>
      pin.getAttribute("aria-label") ?? "",
    );
    expect(pinLabels.some((label) => label.startsWith("Fil 1, 2 commentaires"))).toBe(true);
    expect(pinLabels.some((label) => label.includes("sur « 42M € »"))).toBe(true);
    expect(pinLabels.some((label) => label.includes("1 non lu"))).toBe(true);
    expect(
      pinLabels.some((label) => label.includes("résolu") && label.includes("Paragraphe")),
    ).toBe(true);
    expectNoEnglishDefaults(layerEl, "layer pins");
    // Orphan announcement is localized on mount.
    const layerLive = layerEl.querySelector(".st-review-layer__sr-live");
    expect(layerLive?.textContent).toContain(
      "1 fil de commentaires n'est plus rattaché (orphelin).",
    );

    // Element-click composer: dialog, hint, submit and cancel in French.
    await fireEvent.click(root.querySelector("[data-anchor-id='para-1']")!);
    const composerDialog = await waitFor(() =>
      layer.getByRole("dialog", { name: "Ajouter un commentaire" }),
    );
    expect(composerDialog.querySelector("textarea")).toBeTruthy();
    expect(composerDialog.querySelector(".st-review-composer__hint")?.textContent).toBe(
      FR_LABELS.composerHintCancel,
    );
    // Scan with the composer dialog still open, before submitting it.
    expectNoEnglishDefaults(layerEl, "layer composer dialog open");
    await fireEvent.input(composerDialog.querySelector("textarea")!, {
      target: { value: "Nouveau commentaire sur ce passage." },
    });
    await fireEvent.click(layer.getByRole("button", { name: "Commenter" }));
    await waitFor(() =>
      expect(layerEl.querySelector(".st-review-layer__sr-live")?.textContent).toContain(
        "Fil de commentaires créé.",
      ),
    );

    // --- CommentLayer, frame mode: Add comment button + block picker -------
    const frameFixture = createFixture();
    const skCluster = encodeAnchor({ t: "element", sel: "p:nth-of-type(1)", aid: "shared", v: "v1" });
    await frameFixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey: skCluster },
      body: "Premier fil sur le bloc.",
    });
    await frameFixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey: skCluster },
      body: "Second fil sur le bloc.",
    });
    const frameComments = await frameFixture.adapter.list(TENANT, TARGET);
    const stub = createStubSource();
    const frameRender = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments: frameComments,
        currentUser: ALICE,
        anchorSource: stub.source,
        labels: FR_LABELS,
        onCreate: vi.fn(),
      },
    });
    const frameEl = track(frameRender.container);
    const frame = within(frameEl);
    sizeFrame(frameEl, 800, 600);
    stub.emit([
      { handle: 0, state: "visible", rect: { x: 100, y: 100, width: 80, height: 40 } },
      { handle: 1, state: "visible", rect: { x: 100, y: 100, width: 80, height: 40 } },
    ]);
    await waitFor(() =>
      expect(frameEl.querySelector('button[data-pin-variant="cluster"]')).toBeTruthy(),
    );
    expect(frameEl.querySelector('button[data-pin-variant="cluster"]')?.getAttribute("aria-label")).toContain(
      "2 fils regroupés",
    );
    // Cluster popover title from the pack.
    await fireEvent.click(frameEl.querySelector('button[data-pin-variant="cluster"]')!);
    await waitFor(() =>
      expect(frame.getByRole("dialog", { name: "Fils de commentaires regroupés" })).toBeTruthy(),
    );
    // Scan with the cluster popover still open, before Escape dismisses it.
    expectNoEnglishDefaults(frameEl, "frame cluster popover open");
    await fireEvent.keyDown(frameEl.querySelector(".st-review-layer__cluster-popover")!, {
      key: "Escape",
    });

    // The Add comment button and the block picker speak French.
    const addButton = frame.getByRole("button", { name: "Ajouter un commentaire" });
    stub.gateNextCapture = true;
    await fireEvent.click(addButton);
    await waitFor(() => expect(frame.getByRole("status")).toBeTruthy());
    expect(frameEl.textContent).toContain(FR_LABELS.capturePrompt);
    expect(frame.getByRole("button", { name: "Annuler" })).toBeTruthy();
    // Scan with the block picker still armed, before the pick resolves.
    expectNoEnglishDefaults(frameEl, "frame capture picker open");
    // A stale pick surfaces the localized capture error.
    stub.gates.shift()?.({ sectionKey: "pas-une-ancre", rect: { x: 1, y: 1, width: 10, height: 10 } });
    await waitFor(() => expect(frameEl.textContent).toContain(FR_LABELS.captureError));
    expectNoEnglishDefaults(frameEl, "frame capture error");
    // A valid pick opens the composer; the draft discard dialog is localized too.
    stub.gateNextCapture = true;
    await fireEvent.click(frame.getByRole("button", { name: "Ajouter un commentaire" }));
    await waitFor(() => expect(frame.getByRole("status")).toBeTruthy());
    stub.gates.shift()?.({
      sectionKey: encodeAnchor({ t: "element", sel: "p:nth-of-type(3)", aid: "block-c", v: "v1" }),
      rect: { x: 205, y: 410, width: 100, height: 40 },
    });
    const frameComposer = await waitFor(() =>
      frame.getByRole("dialog", { name: "Ajouter un commentaire" }),
    );
    expect(frameComposer.querySelector(".st-review-composer__quote")?.textContent).toContain(
      "Paragraphe",
    );
    // Scan with the frame composer still open, before the mode flip.
    expectNoEnglishDefaults(frameEl, "frame composer open");
    await fireEvent.input(frameComposer.querySelector("textarea")!, {
      target: { value: "Brouillon non enregistré." },
    });

    // Host flips to view mode with a live draft -> localized discard alertdialog.
    await frameRender.rerender({ mode: "view" });
    const discardDialog = await waitFor(() =>
      frame.getByRole("alertdialog", { name: FR_LABELS.discardTitle }),
    );
    expect(discardDialog.textContent).toContain(FR_LABELS.discardMessage);
    expect(frame.getByRole("button", { name: FR_LABELS.discardKeep })).toBeTruthy();
    // Scan with the discard alertdialog still open, before confirming.
    expectNoEnglishDefaults(frameEl, "discard alertdialog open");
    await fireEvent.click(frame.getByRole("button", { name: FR_LABELS.discardConfirm }));
    await waitFor(() => expect(frame.queryByRole("alertdialog")).toBeNull());

    // Every state above was swept by `expectNoEnglishDefaults` while it was
    // still open (composers, edit form, cluster popover, block picker,
    // discard alertdialog, compact Drawer); nothing is scanned only after
    // dismissal. `containers`/`track` above keep those roots reachable for
    // debugging the individual snapshots.
    void containers;
  });

  it("renders the floating surfaces of the frame path in French, with no English default visible", async () => {
    const fixture = createFixture();
    const place = (position: number) =>
      encodeAnchor({ t: "element", sel: `p:nth-of-type(${position})`, aid: `bloc-${position}`, v: "v1" });
    fixture.setCaller({ userId: BOB.actorId, actorKind: "human" });
    for (const [position, body] of [[1, "Premier fil."], [1, "Second fil."], [2, "Fil clos."]] as const) {
      const created = await fixture.adapter.create({
        tenant: TENANT,
        target: { ...TARGET, sectionKey: place(position) },
        body,
      });
      if (position === 2) await fixture.adapter.setState(TENANT, created.threadId, "closed");
    }
    const stub = createStubSource();
    const { container } = render(CommentLayer, {
      props: {
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments: await fixture.adapter.list(TENANT, TARGET),
        currentUser: ALICE,
        anchorSource: stub.source,
        threadSurface: "popover",
        labels: FR_LABELS,
        onCreate: vi.fn(),
        onReply: vi.fn(),
        onResolve: vi.fn(),
        onReopen: vi.fn(),
      },
    });
    const layer = within(container);
    const emit = (first: "visible" | "hidden") =>
      stub.emit([
        first === "hidden"
          ? { handle: 0, state: first }
          : { handle: 0, state: first, rect: { x: 100, y: 100, width: 200, height: 40 } },
        first === "hidden"
          ? { handle: 1, state: first }
          : { handle: 1, state: first, rect: { x: 100, y: 100, width: 200, height: 40 } },
        { handle: 2, state: "visible", rect: { x: 100, y: 300, width: 200, height: 40 } },
      ]);
    emit("visible");
    sizeFrame(container, 1000, 700);
    const pins = await waitFor(() => {
      const found = container.querySelectorAll<HTMLElement>(".st-review-layer__pin-slot button");
      expect(found).toHaveLength(2);
      return found;
    });
    expect(layer.getByRole("button", { name: "Tous les commentaires, 3 non lus" })).toBeTruthy();
    expectNoEnglishDefaults(container, "floating controls");

    await fireEvent.click(pins[0]!);
    expect(layer.getByRole("dialog", { name: FR_LABELS.clusterTitle })).toBeTruthy();
    expectNoEnglishDefaults(container, "floating cluster list");

    await fireEvent.click(layer.getByText("Premier fil.").closest("button")!);
    expect(layer.getByRole("button", { name: FR_LABELS.backToList })).toBeTruthy();
    expect(layer.getByRole("button", { name: FR_LABELS.resolve })).toBeTruthy();
    emit("hidden");
    await waitFor(() => expect(layer.getByRole("button", { name: FR_LABELS.goToPassage })).toBeTruthy());
    expectNoEnglishDefaults(container, "floating thread");
    emit("visible");

    await fireEvent.click(pins[1]!);
    await waitFor(() => expect(layer.getByRole("button", { name: FR_LABELS.reopen })).toBeTruthy());
    expectNoEnglishDefaults(container, "floating resolved thread");
    await fireEvent.click(layer.getByRole("button", { name: FR_LABELS.surfaceClose }));

    stub.gateNextCapture = true;
    await fireEvent.click(layer.getByRole("button", { name: FR_LABELS.addComment }));
    expect(layer.getByText(FR_LABELS.capturePrompt)).toBeTruthy();
    expectNoEnglishDefaults(container, "floating pick");
    stub.gates.shift()?.({ sectionKey: place(3), rect: { x: 100, y: 400, width: 200, height: 40 } });
    const composer = await waitFor(() => layer.getByRole("dialog", { name: FR_LABELS.composerTitle }));
    expectNoEnglishDefaults(container, "floating composer");
    await fireEvent.input(composer.querySelector("textarea")!, { target: { value: "Brouillon." } });
    await fireEvent.click(layer.getByRole("button", { name: FR_LABELS.composerCancel }));
    expect(layer.getByRole("alertdialog").textContent).toContain(FR_LABELS.discardOnCloseMessage);
    expectNoEnglishDefaults(container, "floating discard question");
    await fireEvent.click(layer.getByRole("button", { name: FR_LABELS.discardConfirm }));

    await fireEvent.click(layer.getByRole("button", { name: /^Tous les commentaires/ }));
    expect(layer.getByRole("heading", { name: FR_LABELS.panelTitle })).toBeTruthy();
    expectNoEnglishDefaults(container, "floating panel on request");
  });

  it("localises CommentAuthorship names, badges and sponsor lines directly (P1-4)", () => {
    const cases: Array<{
      author: CollaborationActor;
      sponsor?: CollaborationActor;
      expectedName: string;
      expectedBadge?: string;
      expectedSponsorLine?: string;
    }> = [
      { author: ALICE, expectedName: "Commentaire de Alice Martin" },
      {
        author: AGENT,
        expectedName: "Commentaire de Claude Reviewer, agent",
        expectedBadge: FR_LABELS.badgeAgent,
      },
      {
        author: AGENT,
        sponsor: ALICE,
        expectedName: "Commentaire de Claude Reviewer, agent, au nom d'Alice Martin",
        expectedBadge: FR_LABELS.badgeAgent,
        expectedSponsorLine: "au nom d'Alice Martin",
      },
      {
        author: NHI,
        sponsor: BOB,
        expectedName: "Commentaire de Policy Bot, nhi, au nom de Bob Tremblay",
        expectedBadge: FR_LABELS.badgeNhi,
        expectedSponsorLine: "au nom de Bob Tremblay",
      },
    ];
    for (const testCase of cases) {
      const { container } = render(CommentAuthorship, {
        props: {
          author: testCase.author,
          sponsor: testCase.sponsor,
          labels: FR_LABELS,
        },
      });
      expect(
        container.querySelector('[role="img"]')?.getAttribute("aria-label"),
        testCase.expectedName,
      ).toBe(testCase.expectedName);
      if (testCase.expectedBadge !== undefined) {
        expect(container.querySelector(".st-review-authorship__kind")?.textContent?.trim()).toBe(
          testCase.expectedBadge,
        );
      }
      if (testCase.expectedSponsorLine !== undefined) {
        expect(container.querySelector(".st-review-authorship__sponsor")?.textContent).toContain(
          testCase.expectedSponsorLine,
        );
      }
      expect(container.textContent).not.toContain("Comment by");
      expect(container.textContent).not.toContain("on behalf of");
      expectNoEnglishDefaults(container, `authorship ${testCase.expectedName}`);
      container.remove();
    }
    // Historical English defaults stay byte-identical without a pack.
    const bare = render(CommentAuthorship, { props: { author: AGENT, sponsor: ALICE } });
    expect(bare.container.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      "Comment by Claude Reviewer, agent, on behalf of Alice Martin",
    );
    expect(bare.container.textContent).toContain("on behalf of Alice Martin");
  });

  it("elides « de » before vowel- and H-initial sponsors, never before consonants, and never leaves an orphan « · »", () => {
    const elise: CollaborationActor = {
      actorId: "user-elise",
      kind: "human",
      displayLabel: "Élise Lambert",
      color: "#2563eb",
    };
    const hugo: CollaborationActor = {
      actorId: "user-hugo",
      kind: "human",
      displayLabel: "Hugo Lambert",
      color: "#2563eb",
    };
    const sponsorCases: Array<{
      sponsor: CollaborationActor;
      expectedLine: string;
      expectedName: string;
    }> = [
      {
        sponsor: ALICE,
        expectedLine: "au nom d'Alice Martin",
        expectedName: "Commentaire de Claude Reviewer, agent, au nom d'Alice Martin",
      },
      {
        sponsor: BOB,
        expectedLine: "au nom de Bob Tremblay",
        expectedName: "Commentaire de Claude Reviewer, agent, au nom de Bob Tremblay",
      },
      {
        sponsor: elise,
        expectedLine: "au nom d'Élise Lambert",
        expectedName: "Commentaire de Claude Reviewer, agent, au nom d'Élise Lambert",
      },
      {
        sponsor: hugo,
        expectedLine: "au nom d'Hugo Lambert",
        expectedName: "Commentaire de Claude Reviewer, agent, au nom d'Hugo Lambert",
      },
    ];
    for (const sponsorCase of sponsorCases) {
      const { container } = render(CommentAuthorship, {
        props: { author: AGENT, sponsor: sponsorCase.sponsor, labels: FR_LABELS },
      });
      expect(
        container.querySelector(".st-review-authorship__sponsor")?.textContent,
        sponsorCase.expectedLine,
      ).toBe(`· ${sponsorCase.expectedLine}`);
      expect(container.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
        sponsorCase.expectedName,
      );
      container.remove();
    }

    // No visible content before the sponsor line: the separator is dropped
    // instead of rendering as an orphan dot.
    const noAuthor: CollaborationActor = {
      actorId: "user-empty",
      kind: "human",
      displayLabel: "",
      color: "#2563eb",
    };
    const orphanFree = render(CommentAuthorship, {
      props: { author: noAuthor, sponsor: ALICE, labels: FR_LABELS },
    });
    expect(orphanFree.container.querySelector(".st-review-authorship__sponsor")?.textContent).toBe(
      "au nom d'Alice Martin",
    );
    orphanFree.container.remove();

    // A blank sponsor renders no sponsor line at all (no dangling separator
    // or trailing « de » in either the visible line or the accessible name).
    const blankSponsor: CollaborationActor = { ...ALICE, displayLabel: "  " };
    const blank = render(CommentAuthorship, {
      props: { author: AGENT, sponsor: blankSponsor, labels: FR_LABELS },
    });
    expect(blank.container.querySelector(".st-review-authorship__sponsor")).toBeNull();
    expect(blank.container.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      "Commentaire de Claude Reviewer, agent",
    );
    blank.container.remove();
  });

  it("splits the sponsor line so only the lead plus the first name word is unbreakable, separator in its own aria-hidden element", () => {
    const longAlice: CollaborationActor = {
      ...ALICE,
      actorId: "user-alice-long",
      displayLabel: "Alice Martin Beaumont Whitmore",
    };
    const longHugo: CollaborationActor = {
      actorId: "user-hugo-long",
      kind: "human",
      displayLabel: "Hugo Beaumont Whitmore Sinclair",
      color: "#0e7490",
    };
    const cases: Array<{ sponsor: CollaborationActor; lead: string; rest: string }> = [
      { sponsor: longAlice, lead: "· au nom d'Alice", rest: " Martin Beaumont Whitmore" },
      { sponsor: longHugo, lead: "· au nom d'Hugo", rest: " Beaumont Whitmore Sinclair" },
      { sponsor: BOB, lead: "· au nom de Bob", rest: " Tremblay" },
    ];
    for (const testCase of cases) {
      const { container } = render(CommentAuthorship, {
        props: { author: AGENT, sponsor: testCase.sponsor, labels: FR_LABELS },
      });
      const sponsorEl = container.querySelector(".st-review-authorship__sponsor");
      const separator = container.querySelector(".st-review-authorship__separator");
      const lead = container.querySelector(".st-review-authorship__sponsor-lead");
      const rest = container.querySelector(".st-review-authorship__sponsor-rest");
      expect(separator?.textContent, testCase.lead).toBe("·");
      expect(separator?.getAttribute("aria-hidden")).toBe("true");
      expect(lead?.textContent).toBe(testCase.lead);
      expect(rest?.textContent).toBe(testCase.rest);
      // Lead + rest reproduce the full sponsor line (the accessible name is
      // unchanged, asserted by the elision test above).
      expect(sponsorEl?.textContent).toBe(`${testCase.lead}${testCase.rest}`);
      container.remove();
    }

    // No author and no badge before the sponsor: no separator element at all,
    // and the lead is the bare template plus first word.
    const noAuthor: CollaborationActor = { ...ALICE, displayLabel: "" };
    const orphanFree = render(CommentAuthorship, {
      props: { author: noAuthor, sponsor: longAlice, labels: FR_LABELS },
    });
    expect(orphanFree.container.querySelector(".st-review-authorship__separator")).toBeNull();
    expect(
      orphanFree.container.querySelector(".st-review-authorship__sponsor-lead")?.textContent,
    ).toBe("au nom d'Alice");
    expect(
      orphanFree.container.querySelector(".st-review-authorship__sponsor-rest")?.textContent,
    ).toBe(" Martin Beaumont Whitmore");
    orphanFree.container.remove();

    // ReviewModeToggle: same split — dot in its own aria-hidden element
    // inside the tiny count chunk, absent when the visible label is empty.
    const toggle = render(ReviewModeToggle, {
      props: { mode: "view", openCount: 3, label: "Révision", labels: FR_LABELS },
    });
    expect(
      toggle.container.querySelector(".st-review-toggle__separator")?.textContent,
    ).toBe("·");
    expect(
      toggle.container.querySelector(".st-review-toggle__separator")?.getAttribute("aria-hidden"),
    ).toBe("true");
    expect(toggle.container.querySelector(".st-review-toggle__count")?.textContent).toBe("· 3");
    expect(within(toggle.container).getByRole("button").textContent).toContain("Révision · 3");
    toggle.container.remove();

    const unlabelled = render(ReviewModeToggle, {
      props: { mode: "view", openCount: 3, label: "", labels: FR_LABELS },
    });
    expect(unlabelled.container.querySelector(".st-review-toggle__separator")).toBeNull();
    expect(unlabelled.container.querySelector(".st-review-toggle__count")?.textContent).toBe("3");
    unlabelled.container.remove();
  });

  it("writes the dates in the language of the pack, else in that of the browser", () => {
    const written = "2025-12-01T09:00:00.000Z";
    const thread = buildThread("t-date", [{ id: "c-date", author: ALICE, body: "x" }], "open", TEXT_ANCHOR);
    const shown = (labels?: Partial<ReviewLabels>) => {
      const { container, unmount } = render(CommentThread, { props: { thread, currentUser: ALICE, labels } });
      const time = container.querySelector("time")!;
      expect(time.getAttribute("datetime")).toBe(written);
      const text = time.textContent!.trim();
      unmount();
      return text;
    };
    const inLanguage = (tag?: string) =>
      new Date(written).toLocaleString(tag, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

    expect(inLanguage("fr")).toMatch(/déc/);
    expect(shown(REVIEW_LABELS_FR)).toBe(inLanguage("fr"));
    expect(shown({ dateLocale: "de" })).toBe(inLanguage("de"));
    expect(shown()).toBe(inLanguage());
    // A tag that no platform accepts leaves the thread readable.
    expect(shown({ dateLocale: "fr_CA" })).toBe(inLanguage());
  });

  it("consumes a distinctive synthetic pack where French equals English (P1-3)", () => {
    expect(Object.keys(SYNTH_LABELS).sort()).toEqual(Object.keys(defaultReviewLabels).sort());
    // No synthetic value may coincide with its English default, otherwise the
    // exact assertions below could not prove consumption.
    for (const [key, template] of Object.entries(defaultReviewLabels)) {
      expect(SYNTH_LABELS[key as keyof ReviewLabels], key).not.toBe(template);
    }

    // Authorship: kind wording and badges whose French values are identical
    // to the English defaults (`agent`, `nhi`, `Agent`, `NHI`) are proven
    // consumed by the synthetic markers, in the accessible name and visibly.
    const agentCase = render(CommentAuthorship, {
      props: { author: AGENT, sponsor: ALICE, labels: SYNTH_LABELS },
    });
    expect(agentCase.container.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      `ZZSYNTH-commentByKindSponsor-ZZ Claude Reviewer ${SYNTH_LABELS.kindAgent} Alice Martin`,
    );
    expect(
      agentCase.container.querySelector(".st-review-authorship__kind")?.textContent?.trim(),
    ).toBe(SYNTH_LABELS.badgeAgent);
    expect(agentCase.container.querySelector(".st-review-authorship__sponsor")?.textContent).toContain(
      fillLabel(SYNTH_LABELS.onBehalfOf, { name: "Alice Martin" }),
    );
    expectNoEnglishDefaults(agentCase.container, "synthetic authorship agent", SYNTH_LABELS);

    const nhiCase = render(CommentAuthorship, {
      props: { author: NHI, sponsor: BOB, labels: SYNTH_LABELS },
    });
    expect(nhiCase.container.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      `ZZSYNTH-commentByKindSponsor-ZZ Policy Bot ${SYNTH_LABELS.kindNhi} Bob Tremblay`,
    );
    expect(
      nhiCase.container.querySelector(".st-review-authorship__kind")?.textContent?.trim(),
    ).toBe(SYNTH_LABELS.badgeNhi);
    expectNoEnglishDefaults(nhiCase.container, "synthetic authorship nhi", SYNTH_LABELS);

    // Orphan list: the open button's accessible name interpolates the actual
    // thread id (`t-fr-orphan`), not any fixed sample value.
    const orphanThread = buildThread(
      "t-fr-orphan",
      [{ id: "c4", author: NHI, sponsor: ALICE, body: "Fil détaché du document." }],
      "open",
      null,
    );
    const orphanCase = render(OrphanList, {
      props: {
        threads: [orphanThread],
        currentUser: ALICE,
        labels: SYNTH_LABELS,
        onSelect: vi.fn(),
        onReanchor: vi.fn(),
        onResolve: vi.fn(),
      },
    });
    const orphanButton = within(orphanCase.container).getByRole("button", {
      name: "ZZSYNTH-orphansOpenThread-ZZ t-fr-orphan",
    });
    expect(orphanButton.textContent?.trim()).toBe("ZZSYNTH-orphansOpen-ZZ 1");
    expect(
      orphanCase.container.querySelector('[aria-label^="ZZSYNTH-commentByKindSponsor-ZZ"]'),
    ).toBeTruthy();
    expectNoEnglishDefaults(orphanCase.container, "synthetic orphan list", SYNTH_LABELS);

    // Compact panel: both meta badges and the Drawer close button render the
    // synthetic copy with the actual counts — a hardcoded English revert at
    // ThreadPanel.svelte:413/418 fails these exact assertions and the sweep.
    const attachedThread = buildThread(
      "t-fr-attached",
      [{ id: "c5", author: AGENT, sponsor: ALICE, body: "Chiffres vérifiés." }],
      "open",
      TEXT_ANCHOR,
    );
    const compactCase = render(ThreadPanel, {
      props: {
        threads: [attachedThread],
        orphaned: [orphanThread],
        currentUser: ALICE,
        labels: SYNTH_LABELS,
        compact: true,
        onClose: vi.fn(),
        onResolve: vi.fn(),
        onReopen: vi.fn(),
        onReply: vi.fn(),
      },
    });
    expect(
      compactCase.container.querySelector(".st-review-panel__unread-count")?.textContent?.trim(),
    ).toBe(fillLabel(SYNTH_LABELS.panelUnreadCount, { count: 2 }));
    expect(
      compactCase.container.querySelector(".st-review-panel__orphan-count")?.textContent?.trim(),
    ).toBe(fillLabel(SYNTH_LABELS.panelUnattachedCount, { count: 1 }));
    expect(compactCase.container.querySelector(".st-drawer__close")?.getAttribute("aria-label")).toBe(
      SYNTH_LABELS.drawerClose,
    );
    expectNoEnglishDefaults(compactCase.container, "synthetic compact panel", SYNTH_LABELS);
  });

  it("localises ReviewModeToggle accessible counters (P2-6)", () => {
    const french = render(ReviewModeToggle, {
      props: {
        mode: "view",
        openCount: 3,
        unreadCount: 2,
        label: "Révision",
        labels: FR_LABELS,
      },
    });
    const button = within(french.container).getByRole("button");
    expect(button.getAttribute("aria-label")).toBe("Révision, 3 ouverts, 2 non lus");
    expectNoEnglishDefaults(french.container, "review mode toggle");

    // No pack: historical English counters are preserved.
    const bare = render(ReviewModeToggle, {
      props: { mode: "view", openCount: 3, unreadCount: 2 },
    });
    expect(within(bare.container).getByRole("button").getAttribute("aria-label")).toBe(
      "Review, 3 open, 2 unread",
    );
    expect(within(bare.container).getByRole("button").textContent).toContain("Review · 3");

    // Empty visible label: no orphan « · » before the count, and no leading
    // separator in the accessible name either.
    const unlabelled = render(ReviewModeToggle, {
      props: { mode: "view", openCount: 2, label: "" },
    });
    const unlabelledButton = within(unlabelled.container).getByRole("button");
    expect(unlabelledButton.textContent).not.toContain("·");
    expect(unlabelledButton.textContent).toContain("2");
    expect(unlabelledButton.getAttribute("aria-label")).toBe("2 open");
  });

  it("maps anchor encode failures onto the pack (P2-4)", async () => {
    // Structured codec result -> pack copy when the key is overridden.
    const french = resolveReviewLabels(FR_LABELS);
    expect(
      formatAnchorEncodeError(
        {
          code: "ANCHOR_TOO_LONG",
          message: "oversized English codec copy",
          maxLength: 2048,
        },
        french,
      ),
    ).toBe("L'ancre de sélection dépasse la limite de 2048 caractères.");
    expect(
      formatAnchorEncodeError(
        { code: "INVALID_ANCHOR", message: "bad anchor shape", maxLength: 2048 },
        french,
      ),
    ).toBe(FR_LABELS.anchorInvalid);
    // No override: the codec's historical English message is preserved.
    expect(
      formatAnchorEncodeError({
        code: "INVALID_ANCHOR",
        message: "bad anchor shape",
        maxLength: 2048,
      }),
    ).toBe("bad anchor shape");

    // End-to-end: an element whose anchor id alone busts the section-key cap
    // opens the composer with the localized ANCHOR_TOO_LONG copy.
    const root = makeArtifactRoot(
      `<p data-anchor-id="${"x".repeat(3000)}">Bloc trop grand pour une ancre.</p>`,
    );
    const { container } = render(CommentLayer, {
      props: {
        rootEl: root,
        mode: "review",
        target: TARGET,
        artifactVersion: "v1",
        comments: [],
        currentUser: ALICE,
        labels: FR_LABELS,
        onCreate: vi.fn(),
      },
    });
    const layer = within(container);
    await fireEvent.click(root.querySelector("p")!);
    const dialog = await waitFor(() =>
      layer.getByRole("dialog", { name: FR_LABELS.composerTitle }),
    );
    expect(dialog.textContent).toContain(FR_LABELS.anchorTooLong.replace("{limit}", "2048"));
    expect(dialog.textContent).not.toContain("exceeds the 2048-character cap");
    expectNoEnglishDefaults(container, "oversized anchor composer open");
  });
});
