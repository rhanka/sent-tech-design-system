<script lang="ts">
  import { onMount } from "svelte";
  import {
    CommentLayer,
    createReviewFrameSource,
    type CommentLayerFrameSource,
  } from "@sentropic/design-system-svelte";
  import {
    createFixtureCommentsAdapter,
    encodeAnchor,
    type CollaborationActor,
    type CommentTarget,
    type ReviewComment,
    type ReviewFrameHost,
  } from "@sentropic/design-system-review-core";

  const RELEASE = "edition-bridge-pr2-test";
  const TENANT = "ws";
  const TARGET: Pick<CommentTarget, "kind" | "id"> = { kind: "artifact", id: "dossier-pr2" };

  const ALICE: CollaborationActor = {
    actorId: "user-alice",
    kind: "human",
    displayLabel: "Alice Martin",
    color: "#2563eb",
  };

  const params = new URLSearchParams(window.location.search);
  const CHILD_ORIGIN = params.get("child") ?? "";
  const childUrl = `${CHILD_ORIGIN}/child.html`;

  let threads = $state<ReviewComment[]>([]);
  let source = $state<CommentLayerFrameSource | null>(null);
  let frameEl: HTMLIFrameElement | null = $state(null);
  let hostRef: ReviewFrameHost | null = null;

  const selected: string[] = [];
  (window as unknown as { __pr2: Record<string, unknown> }).__pr2 = {
    selected,
    get hasSource() {
      return source !== null;
    },
    get phase() {
      return hostRef?.getPhase() ?? "none";
    },
    get hasFrame() {
      return frameEl !== null;
    },
  };

  const fixture = createFixtureCommentsAdapter({
    caller: { userId: ALICE.actorId, actorKind: "human" },
    workspaceMembers: [ALICE.actorId],
    authorshipResolver: {
      resolveHumanActor: (id) => (id === ALICE.actorId ? ALICE : undefined),
    },
  });

  async function seed() {
    const skOpen = encodeAnchor({
      t: "element",
      sel: "section:nth-of-type(1) > p:nth-of-type(1)",
      aid: "block-a",
      v: RELEASE,
    });
    const skResolved = encodeAnchor({
      t: "element",
      sel: "section:nth-of-type(1) > p:nth-of-type(2)",
      aid: "block-b",
      v: RELEASE,
    });
    await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey: skOpen },
      body: "Open thread on block A.",
    });
    const resolved = await fixture.adapter.create({
      tenant: TENANT,
      target: { ...TARGET, sectionKey: skResolved },
      body: "Resolved thread on block B.",
    });
    await fixture.adapter.setState(TENANT, resolved.threadId, "closed");
    threads = await fixture.adapter.list(TENANT, TARGET);
  }

  async function handleCreate(payload: {
    target: CommentTarget;
    sectionKey: string;
    body: string;
  }) {
    await fixture.adapter.create({
      tenant: TENANT,
      target: payload.target,
      body: payload.body,
    });
    threads = await fixture.adapter.list(TENANT, TARGET);
  }

  async function refresh() {
    threads = await fixture.adapter.list(TENANT, TARGET);
  }

  function startHandshake() {
    if (hostRef !== null) return;
    if (frameEl?.contentWindow === null || frameEl?.contentWindow === undefined) return;
    if (!CHILD_ORIGIN.startsWith("https://")) {
      console.error("missing ?child= origin");
      return;
    }
    const frameWindow = frameEl.contentWindow;
    const created = createReviewFrameSource({
      targetOrigin: CHILD_ORIGIN,
      release: RELEASE,
      frameWindow,
    });
    source = created.source;
    hostRef = created.host;
    const hello = hostRef.beginHandshake();
    const onMessage = (event: MessageEvent) => {
      if (hostRef === null || frameEl === null) return;
      const outcome = hostRef.handleWindowEvent({
        source: event.source,
        origin: event.origin,
        data: event.data,
        portCount: event.ports.length,
      });
      if (outcome.outcome === "send-bind") {
        const channel = new MessageChannel();
        const adapter = {
          postMessage: (data: string) => channel.port1.postMessage(data),
          close: () => channel.port1.close(),
          onmessage: null as
            | ((event: { data: unknown; ports?: readonly unknown[] }) => void)
            | null,
        };
        hostRef.attachPort(adapter, 1);
        channel.port1.onmessage = (portEvent: MessageEvent) =>
          adapter.onmessage?.({ data: portEvent.data, ports: portEvent.ports });
        frameWindow.postMessage(outcome.message, CHILD_ORIGIN, [channel.port2]);
      }
    };
    window.addEventListener("message", onMessage);
    frameWindow.postMessage(hello, CHILD_ORIGIN);
    // The host clips geometry against the frame viewport; publish the live
    // iframe size once the port is bound (polled: the host has no bound hook).
    const publishViewport = () => {
      if (hostRef === null || frameEl === null) return;
      if (hostRef.getPhase() === "bound") {
        hostRef.setViewport({
          width: Math.max(1, Math.round(frameEl.clientWidth)),
          height: Math.max(1, Math.round(frameEl.clientHeight)),
        });
        return;
      }
      window.setTimeout(publishViewport, 100);
    };
    publishViewport();
  }

  onMount(() => {
    void seed();
  });
</script>

{#snippet frame()}
  <iframe
    bind:this={frameEl}
    title="Dossier document"
    src={childUrl}
    sandbox="allow-scripts allow-same-origin"
    width="100%"
    height="600"
    onload={startHandshake}
  ></iframe>
{/snippet}

  <CommentLayer
    mode="review"
    target={TARGET}
    artifactVersion={RELEASE}
    comments={threads}
    currentUser={ALICE}
    anchorSource={source}
    {frame}
    onSelect={(threadId) => {
      if (threadId !== null) selected.push(threadId);
    }}
    onCreate={handleCreate}
    onReply={async (threadId, body) => {
      await fixture.adapter.reply({ tenant: TENANT, target: TARGET, threadId, body });
      await refresh();
    }}
    onResolve={async (threadId) => {
      await fixture.adapter.setState(TENANT, threadId, "closed");
      await refresh();
    }}
    onReopen={async (threadId) => {
      await fixture.adapter.setState(TENANT, threadId, "open");
      await refresh();
    }}
  />
