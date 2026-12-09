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
import CommentComposer from "./lib/CommentComposer.svelte";
import CommentLayer from "./lib/CommentLayer.svelte";
import CommentThread from "./lib/CommentThread.svelte";
import OrphanList from "./lib/OrphanList.svelte";
import ThreadPanel from "./lib/ThreadPanel.svelte";
import type {
  CommentLayerFrameSource,
  FrameSourceGeometry,
  FrameSourcePick,
} from "./lib/comment-frame-source.js";
import { defaultReviewLabels, type ReviewLabels } from "./lib/review-labels.js";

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

// Full French pack: every key of `ReviewLabels` is overridden, so no English
// default can render anywhere in the kit. `satisfies` rejects typo'd keys; the
// runtime key-list assertion in the sweep test rejects a partial pack.
const FR_LABELS = {
  threadCreated: "Fil de commentaires créé.",
  orphanAnnouncementOne: "1 fil de commentaires n'est plus rattaché (orphelin).",
  orphanAnnouncementMany: "{count} fils de commentaires ne sont plus rattachés (orphelins).",
  panelTitle: "Commentaires",
  panelFilterGroup: "Filtrer les fils de commentaires",
  panelFilterAll: "Tous",
  panelFilterOpen: "Ouverts",
  panelFilterResolved: "Résolus",
  panelFilterMine: "Les miens",
  panelAllThreads: "Tous les fils",
  threadResolved: "Fil résolu.",
  threadReopened: "Fil réouvert.",
  replyPosted: "Réponse publiée.",
  panelClose: "Fermer le panneau de commentaires",
  panelUnreadCount: "{count} non lus",
  panelUnattachedCount: "{count} non rattachés",
  panelEmptyTitle: "Aucun fil correspondant",
  panelEmptyHint:
    "Sélectionnez du texte ou cliquez sur un élément en mode Révision pour créer un fil.",
  panelEmptyFilter: "Aucun fil ne correspond au filtre « {filter} ».",
  panelEmptyFilterOpen: "ouverts",
  panelEmptyFilterResolved: "résolus",
  panelEmptyFilterMine: "les miens",
  unread: "Non lu",
  stateOpen: "Ouvert",
  stateResolved: "Résolu",
  commentCountOne: "{count} commentaire",
  commentCountMany: "{count} commentaires",
  assignedTo: "Assigné à {name}",
  threadSectionLabel: "Fil de commentaires {threadId}",
  reanchor: "Rattacher",
  resolve: "Résoudre",
  reopen: "Réouvrir",
  resolvedIn: "Résolu dans {version}",
  edited: "modifié",
  editedTitle: "Modifié le {date}",
  runLink: "Exécution {runId}",
  editComment: "Modifier le commentaire",
  deleteComment: "Supprimer le commentaire",
  save: "Enregistrer",
  cancel: "Annuler",
  replyPlaceholder: "Répondre…",
  replySubmit: "Répondre",
  replyLabel: "Répondre au fil",
  resolvedNotice: "Commentaire résolu. Réouvrez pour répondre.",
  orphansHeading: "Plus rattachés",
  orphansEmptyTitle: "Aucun fil non rattaché",
  orphansEmptyMessage: "Tous les fils de commentaires sont rattachés au document.",
  orphansOpenThread: "Ouvrir le fil {threadId}",
  orphansOpen: "Ouvrir ({count})",
  orphanAnchorRemoved: "Emplacement d'origine supprimé",
  composerTitle: "Ajouter un commentaire",
  addComment: "Ajouter un commentaire",
  capturePrompt: "Choisissez un bloc dans le document, ou appuyez sur Échap pour annuler.",
  captureCancel: "Annuler",
  captureError: "Ce choix n'a pas pu être rattaché. Choisissez un autre bloc.",
  clusterTitle: "Fils de commentaires regroupés",
  discardTitle: "Abandonner le brouillon non enregistré",
  discardMessage: "Vous avez un brouillon non enregistré. L'abandonner et quitter le mode Révision ?",
  discardKeep: "Continuer l'édition",
  discardConfirm: "Abandonner le brouillon",
  pinsLabel: "Repères de commentaires",
  clusterThreadsOne: "{count} fil regroupé",
  clusterThreadsMany: "{count} fils regroupés",
  pinOn: "sur « {excerpt} »",
  pinLabel: "Fil {index}, {count}",
  pinResolved: "résolu",
  clusterAnnouncement: "{details}, {on}",
  anchorElement: "Passage du document",
  composerPlaceholder: "Rédigez le commentaire…",
  composerLabel: "Corps du commentaire",
  composerSubmit: "Commenter",
  composerCancel: "Annuler",
  composerEmptyBody: "Le commentaire ne peut pas être vide.",
  composerHintCancel: "Cmd/Ctrl+Entrée pour publier · Échap pour annuler",
  composerHint: "Cmd/Ctrl+Entrée pour publier",
  actionFailed: "Échec de l'action. Veuillez réessayer.",
  anchorTooLong: "L'ancre de sélection dépasse la limite de {limit} caractères.",
  adapterNotFound: "Fil de commentaires introuvable.",
  adapterForbidden: "Vous n'avez pas la permission d'effectuer cette action.",
  adapterProvenanceRequired: "Cette action nécessite un identifiant d'appel d'outil.",
  adapterInvalidAssignee: "Le destinataire n'est pas membre de l'espace de travail.",
  adapterInvalidBody: "Le commentaire ne peut pas être vide.",
  adapterInvalidState: "État de commentaire invalide.",
  adapterInvalidTarget: "Cible de commentaire invalide.",
} satisfies Partial<ReviewLabels>;

interface CommentSpec {
  id: string;
  author: CollaborationActor;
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
    await fireEvent.click(composer.getByRole("button", { name: FR_LABELS.composerSubmit }));
    await waitFor(() =>
      expect(composerEl.textContent).toContain(FR_LABELS.composerEmptyBody),
    );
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

    // --- OrphanList -------------------------------------------------------
    const orphanThread = buildThread(
      "t-fr-orphan",
      [{ id: "c4", author: BOB, body: "Fil détaché du document." }],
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

    const orphanEmptyEl = track(
      render(OrphanList, { props: { threads: [], currentUser: ALICE, labels: FR_LABELS } })
        .container,
    );
    expect(orphanEmptyEl.textContent).toContain("Aucun fil non rattaché");
    expect(orphanEmptyEl.textContent).toContain(FR_LABELS.orphansEmptyMessage);

    // --- ThreadPanel: list, badges, detail actions, empty-filter (P1-2) ----
    const attachedThread = buildThread(
      "t-fr-attached",
      [{ id: "c5", author: BOB, body: "Chiffres vérifiés." }],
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

    // Detail view (host-controlled activeThreadId): back link, live
    // announcements through the panel wrappers.
    await fireEvent.click(
      panelEl.querySelector('.st-review-panel__thread-card[data-thread-id="t-fr-attached"]')!,
    );
    await panelRender.rerender({ activeThreadId: "t-fr-attached" });
    await waitFor(() =>
      expect(panel.getByRole("button", { name: "Tous les fils" })).toBeTruthy(),
    );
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

    const allEmptyPanel = track(
      render(ThreadPanel, {
        props: { ...panelProps, threads: [], orphaned: [], filter: "all" as const },
      }).container,
    );
    expect(allEmptyPanel.textContent).toContain("Aucun fil correspondant");
    expect(allEmptyPanel.textContent).toContain(FR_LABELS.panelEmptyHint);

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
      pinLabels.some((label) => label.includes("résolu") && label.includes("Passage du document")),
    ).toBe(true);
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
    // A stale pick surfaces the localized capture error.
    stub.gates.shift()?.({ sectionKey: "pas-une-ancre", rect: { x: 1, y: 1, width: 10, height: 10 } });
    await waitFor(() => expect(frameEl.textContent).toContain(FR_LABELS.captureError));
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
      "Passage du document",
    );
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
    await fireEvent.click(frame.getByRole("button", { name: FR_LABELS.discardConfirm }));
    await waitFor(() => expect(frame.queryByRole("alertdialog")).toBeNull());

    // --- Sweep: no English default may remain visible anywhere -------------
    // Raw-value scan for multi-word defaults only: single-word defaults
    // ("Comment", "Reply", "Save"...) substring-match unrelated English such
    // as the hardcoded authorship aria-label ("Comment by Alice"), so they are
    // covered by the targeted role-based assertions above instead.
    const rawDefaults = Object.values(defaultReviewLabels).filter(
      (value) => value.includes(" "),
    );
    const sweepContainers = [...containers, frameEl];
    // Filled English fragments that can only come from an untranslated label.
    const englishFragmentPatterns: RegExp[] = [
      /No threads match the/,
      /\b1 comment\b/,
      /\b2 comments\b/,
      /\b1 unread\b/,
      /\b2 unread\b/,
      /Thread \d/,
      /Comment thread /,
      /on '.*'/,
      /Open \(/,
      /Open thread /,
      /Assigned to /,
      /Edited /,
      /\bRun \d/,
      /threads clustered/,
      /\bunattached\b/,
      /character limit/,
    ];
    for (const container of sweepContainers) {
      // data-* attributes carry ids and encoded section keys, never copy.
      const html = container.innerHTML.replace(/\sdata-[a-z-]+="[^"]*"/g, "");
      for (const value of rawDefaults) {
        expect(html, `raw default visible: ${value}`).not.toContain(value);
      }
      for (const pattern of englishFragmentPatterns) {
        expect(html, `English fragment visible: ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});
