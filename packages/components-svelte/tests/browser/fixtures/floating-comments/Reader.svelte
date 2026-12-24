<script lang="ts">
  import {
    createFixtureCommentsAdapter,
    encodeAnchor,
    type CollaborationActor,
    type InboundHostPort,
    type ReviewComment,
  } from "@sentropic/design-system-review-core";
  import CommentLayer from "../../../../src/lib/CommentLayer.svelte";
  import Button from "../../../../src/lib/Button.svelte";
  import { createReviewFrameSource, type CommentLayerFrameSource } from "../../../../src/lib/comment-frame-source.js";
  import { REVIEW_LABELS_FR } from "../../../../src/lib/review-labels.js";

  // Options of the witness: ?lang=en|fr, ?threads=popover|panel, ?child=<origin>.
  const options = new URLSearchParams(location.search);
  const french = options.get("lang") === "fr";
  const pageOrigin = options.get("child") ?? "";
  const RELEASE = "release-1";
  const TARGET = { kind: "artifact", id: "report" } as const;

  const actor = (actorId: string, displayLabel: string, color: string): CollaborationActor =>
    ({ actorId, displayLabel, color, kind: "human" });
  const ME = actor("user-me", "Camille Roy", "#2563eb");
  const SAM = actor("user-sam", "Sam Tremblay", "#7c3aed");
  const NOA = actor("user-noa", "Noa Girard", "#b45309");
  const people = [ME, SAM, NOA];

  const store = createFixtureCommentsAdapter({
    caller: { userId: ME.actorId, actorKind: "human" },
    workspaceMembers: people.map((person) => person.actorId),
    authorshipResolver: { resolveHumanActor: (id) => people.find((person) => person.actorId === id) },
  });
  const as = (person: CollaborationActor) => store.setCaller({ userId: person.actorId, actorKind: "human" });
  const block = (tag: string, position: number, aid: string) =>
    encodeAnchor({ t: "element", sel: `${tag}:nth-of-type(${position})`, aid, v: RELEASE });

  let comments = $state<ReviewComment[]>([]);
  let source = $state<CommentLayerFrameSource | null>(null);
  let frameEl = $state<HTMLIFrameElement>();
  let readerEl = $state<HTMLElement>();

  const refresh = async () => {
    comments = await store.adapter.list("ws", TARGET);
  };

  async function seed() {
    const open = async (person: CollaborationActor, sectionKey: string, body: string) => {
      as(person);
      return (await store.adapter.create({ tenant: "ws", target: { ...TARGET, sectionKey }, body })).threadId;
    };
    const answer = async (person: CollaborationActor, threadId: string, body: string) => {
      as(person);
      await store.adapter.reply({ tenant: "ws", target: TARGET, threadId, body });
    };
    await open(SAM, block("p", 1, "intro"), "Peut-on nommer les premières équipes ici ?");
    const budget = await open(SAM, block("p", 2, "budget"), "La reprise des documents est-elle comprise dans cette enveloppe ?");
    await answer(ME, budget, "Oui, pour les documents publiés depuis janvier.");
    await answer(NOA, budget, "Il faudra préciser le sort des plus anciens.");
    await open(NOA, block("p", 3, "planning"), "Le 11 janvier tombe pendant la formation.");
    await open(SAM, block("p", 3, "planning"), "Prévoir un point après chaque vague.");
    await open(NOA, block("figure", 1, "figure"), "La troisième vague est-elle confirmée ?");
    const closed = await open(ME, block("p", 4, "next"), "Ajouter la date du premier bilan.");
    await store.adapter.setState("ws", closed, "closed");
    await open(NOA, block("p", 9, "removed"), "Ce paragraphe a été retiré.");
    as(ME);
    await refresh();
  }

  /** The bridge as Pages drives it: the live size of the frame goes with every message. */
  function connect() {
    const frameWindow = frameEl?.contentWindow;
    if (!frameEl || !frameWindow || source) return;
    const frame = frameEl;
    const bridge = createReviewFrameSource({ targetOrigin: pageOrigin, release: RELEASE, frameWindow });
    window.addEventListener("message", (event) => {
      const outcome = bridge.host.handleWindowEvent({
        source: event.source, origin: event.origin, data: event.data, portCount: event.ports.length,
      });
      if (outcome.outcome !== "send-bind") return;
      const { port1, port2 } = new MessageChannel();
      const port: InboundHostPort = { postMessage: (data) => port1.postMessage(data), close: () => port1.close(), onmessage: null };
      bridge.host.attachPort(port, 1);
      port1.onmessage = (message) => {
        bridge.host.setViewport({ width: frame.clientWidth, height: frame.clientHeight });
        port.onmessage?.(message);
        const phase = bridge.host.getPhase();
        if (phase === "bound") source ??= bridge.source;
        else if (phase === "closed") console.error("the review session closed");
      };
      frameWindow.postMessage(outcome.message, pageOrigin, [port2]);
    });
    frameWindow.postMessage(bridge.host.beginHandshake(), pageOrigin);
  }

  // Full screen is asked for the layer: its pins and surfaces go with the page.
  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void readerEl?.querySelector(".st-review-layer")?.requestFullscreen();
  }

  void seed();
</script>

{#snippet frame()}
  <iframe bind:this={frameEl} title={french ? "Page publiée" : "Published page"} src={`${pageOrigin}/page.html`} sandbox="allow-scripts allow-same-origin" onload={connect}></iframe>
{/snippet}

<main class="reader" bind:this={readerEl}>
  <header class="reader__header">
    <p>{french ? "Rapport d'étape" : "Progress report"}</p>
    <Button variant="secondary" size="sm" onclick={toggleFullscreen}>{french ? "Plein écran" : "Full screen"}</Button>
  </header>
  <CommentLayer
    class="reader__layer"
    mode="review"
    target={TARGET}
    artifactVersion={RELEASE}
    {comments}
    currentUser={ME}
    anchorSource={source}
    {frame}
    threadSurface={options.get("threads") === "panel" ? "panel" : "popover"}
    labels={french ? REVIEW_LABELS_FR : undefined}
    onCreate={async ({ sectionKey, body }) => {
      await store.adapter.create({ tenant: "ws", target: { ...TARGET, sectionKey }, body });
      await refresh();
    }}
    onReply={async (threadId, body) => {
      await store.adapter.reply({ tenant: "ws", target: TARGET, threadId, body });
      await refresh();
    }}
    onResolve={async (threadId) => {
      await store.adapter.setState("ws", threadId, "closed");
      await refresh();
    }}
    onReopen={async (threadId) => {
      await store.adapter.setState("ws", threadId, "open");
      await refresh();
    }}
  />
</main>
