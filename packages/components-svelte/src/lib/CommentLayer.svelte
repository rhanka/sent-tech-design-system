<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type {
    AnchorPayload,
    CollaborationActor,
    CommentTarget,
    ReviewComment,
    ReviewThread,
    ThreadFilter,
    ThreadReadState,
  } from "@sentropic/design-system-review-core";
  import type {
    CommentLayerFrameSource,
    FrameSourceGeometry,
    FrameSourcePick,
  } from "./comment-frame-source.js";
  import type { ReviewAnchorLabelFormatter, ReviewLabels } from "./review-labels.js";

  export type ReviewMode = "view" | "review";

  export interface CommentLayerCreatePayload {
    target: CommentTarget;
    sectionKey: string;
    body: string;
  }

  export interface CommentLayerComposerContext {
    anchor: AnchorPayload;
    sectionKey: string | null;
    error: string | null;
    submit: (body: string) => Promise<void>;
    cancel: () => void;
    /** Text typed so far; a composer that reports it never loses it. */
    draft: string;
    setDraft: (body: string) => void;
  }

  export type CommentLayerProps = Omit<HTMLAttributes<HTMLDivElement>, "class"> & {
    /** Artifact root element (e.g. bearing `data-review-root`). Optional when wrapping slotted `children`. */
    rootEl?: HTMLElement | null;
    /** Host-controlled review mode (`"view"` leaves artifact untouched; `"review"` overlays pins & picking). */
    mode?: ReviewMode;
    /** Target identity (`kind` + `id`) used to mint new comment targets even when `comments` is empty. */
    target: Pick<CommentTarget, "kind" | "id">;
    /** Current rendered artifact version stamped into new anchors as `v` and passed to `resolveAnchor`. */
    artifactVersion: string;
    /** Flat comments for this artifact. */
    comments: readonly ReviewComment[];
    currentUser: CollaborationActor;
    activeThreadId?: string | null;
    readState?: ThreadReadState | null;
    canModerate?: boolean;
    /** Explicit visibility control for the integrated `ThreadPanel` (auto-opens in review mode when panel callbacks are bound). */
    panelOpen?: boolean;
    /** Active filter forwarded to the integrated `ThreadPanel`. */
    panelFilter?: ThreadFilter;
    /** Explicit `<48rem` bottom-sheet override forwarded to the integrated `ThreadPanel`. */
    panelCompact?: boolean;
    /** Debounce before showing the floating "Add comment" trigger after text selection (default 150ms). */
    selectionSettleMs?: number;
    class?: string;
    onCreate?: (payload: CommentLayerCreatePayload) => void | Promise<void>;
    onSelect?: (threadId: string | null) => void;
    onMarkRead?: (threadId: string) => void;
    onModeChange?: (mode: ReviewMode) => void;
    /** Called whenever resolved vs orphaned thread partition changes against the live DOM. */
    onOrphansChange?: (orphaned: ReviewThread[]) => void;
    onPanelFilterChange?: (filter: ThreadFilter) => void;
    onPanelClose?: () => void;
    /** Forwarded panel/thread mutation callbacks wired into the integrated `ThreadPanel`. */
    onReply?: (threadId: string, body: string) => void | Promise<void>;
    onResolve?: (threadId: string) => void | Promise<void>;
    onReopen?: (threadId: string) => void | Promise<void>;
    onEditComment?: (commentId: string, body: string) => void | Promise<void>;
    onDeleteComment?: (commentId: string) => void | Promise<void>;
    onReanchor?: (threadId: string) => void | Promise<void>;
    /** Optional slotted artifact content (used when `rootEl` is not supplied externally). */
    children?: Snippet;
    /** Optional custom composer slot `{ anchor, sectionKey, error, submit, cancel }`. */
    composer?: Snippet<[CommentLayerComposerContext]>;
    /**
     * Virtual frame source (cross-origin child bridge). Mutually exclusive
     * with `rootEl`/`children`: when set, the layer joins watched handles to
     * its threads and positions pins from child viewport geometry instead of
     * resolving anchors against a local DOM root. The frame path uses SVG
     * geometry attributes and external classes only — no inline styles — so
     * it runs under a parent CSP of `script-src 'self'; style-src 'self'`.
     */
    anchorSource?: CommentLayerFrameSource | null;
    /**
     * Shell-provided frame rendered inside the layer's clipped wrapper
     * (normally the visible document iframe). Fills the wrapper content box
     * in external CSS so one SVG user unit equals one child CSS pixel.
     */
    frame?: Snippet;
    /**
     * Whether the current user may capture new picks. Read-only reviewers
     * open either state with capture disabled. Defaults to `true` (existing
     * consumers keep picking).
     */
    canComment?: boolean;
    /**
     * Frame path only. `popover` opens the composer and the threads beside the
     * commented block, over the frame, and the side panel on request only.
     * `panel` (default) keeps them under the frame and in the panel.
     */
    threadSurface?: "popover" | "panel";
    /**
     * Floating threads: the reader asked for the panel with the "All comments"
     * button. Needed when the host controls `panelOpen`; the same button closes
     * an open panel through `onPanelClose`.
     */
    onPanelOpen?: () => void;
    /**
     * Floating threads: `none` removes the "Add comment" and "All comments"
     * buttons from the frame. The host then calls the exported `startCapture()`
     * and drives `panelOpen` from its own controls.
     */
    controls?: "overlay" | "none";
    /** Localized copy override for the layer and its panel/thread children, merged over `defaultReviewLabels`. */
    labels?: Partial<ReviewLabels>;
    /** Optional override for every anchor description (quote excerpt by default). */
    formatAnchorLabel?: ReviewAnchorLabelFormatter | null;
  };
</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import {
    countUnreadComments,
    countUnreadThreads,
    createAnchorFromElement,
    createAnchorFromSelection,
    decodeAnchor,
    groupCommentsIntoThreads,
    isUnread,
    layoutPins,
    resolveAnchor,
    tryEncodeAnchor,
    type PositionedPin,
  } from "@sentropic/design-system-review-core";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";
  import CommentAction from "./CommentAction.svelte";
  import CommentComposer from "./CommentComposer.svelte";
  import CommentPin from "./CommentPin.svelte";
  import CommentThread, { type CommentThreadHeaderContext } from "./CommentThread.svelte";
  import ThreadPanel from "./ThreadPanel.svelte";
  import { ArrowLeft, Check, MessageSquarePlus, PanelRight, Target, X } from "./lucide/index.js";
  import {
    formatAnchorEncodeError,
    formatAnchorLabel,
    formatPinAriaLabel,
    handleFocusTrapKeydown,
  } from "./review-markdown.js";
  import {
    isSurfaceAreaUsable,
    layoutPinBox,
    pinEdge,
    PIN_SLOT_HEIGHT_PX,
    PIN_TOUCH_SLOT_PX,
    placeSurface,
    spreadPins,
    stackPins,
    SURFACE_INSET_PX,
    type PinRect,
    type SurfaceArea,
    type SurfacePlacement,
  } from "./pin-placement.js";
  import { anchorExcerpt, fillLabel, resolveReviewLabels, type ReviewLabels as Labels } from "./review-labels.js";

  interface OverlayBox {
    top: number;
    left: number;
    width: number;
    height: number;
  }

  interface ResolvedEntry {
    thread: ReviewThread;
    anchorKind: "text" | "element" | "region";
    element: Element;
    range: Range | null;
    box: OverlayBox;
    index: number;
  }

  interface PinCluster {
    id: string;
    entries: ResolvedEntry[];
    box: OverlayBox;
    primaryIndex: number;
    totalComments: number;
    unreadCount: number;
    allResolved: boolean;
    anyActive: boolean;
    variant: "inline" | "element" | "cluster";
    ariaLabel: string;
    /** Final pin-anchor coordinates inside the overlay (never cut by its edge). */
    pinLeft: number;
    pinTop: number;
    pinWidth: number;
    pinPlacement: "outside" | "corner";
  }

  interface PendingSelection {
    anchor: AnchorPayload;
    top: number;
    left: number;
  }

  interface ComposerSession {
    anchor: AnchorPayload;
    sectionKey: string | null;
    error: string | null;
    top: number;
    left: number;
    /** Frame path: the picked rectangle, in frame pixels. */
    pick?: OverlayBox;
    invoker: HTMLElement | null;
  }

  const COMMENTABLE_FALLBACK_SELECTOR =
    "p, h1, h2, h3, h4, h5, h6, li, figure, table, blockquote, pre, [data-anchor-id]";
  const INTERACTIVE_SUPPRESSED_SELECTOR =
    'a, button, input, select, textarea, summary, [role="button"], [role="link"]';
  const HIGHLIGHT_OPEN = "st-review-text";
  const HIGHLIGHT_ACTIVE = "st-review-text-active";
  const HIGHLIGHT_RESOLVED = "st-review-text-resolved";

  let {
    rootEl = null,
    mode = "view",
    target,
    artifactVersion,
    comments,
    currentUser,
    activeThreadId,
    readState = null,
    canModerate = false,
    panelOpen,
    panelFilter,
    panelCompact,
    selectionSettleMs = 150,
    class: className,
    onCreate,
    onSelect,
    onMarkRead,
    onModeChange,
    onOrphansChange,
    onPanelFilterChange,
    onPanelClose,
    onReply,
    onResolve,
    onReopen,
    onEditComment,
    onDeleteComment,
    onReanchor,
    children,
    composer,
    anchorSource = null,
    frame,
    canComment = true,
    threadSurface = "panel",
    onPanelOpen,
    controls = "overlay",
    labels: labelsProp,
    formatAnchorLabel: formatAnchorLabelProp,
    ...rest
  }: CommentLayerProps = $props();

  // Merged over the defaults, which define every key: none is missing here.
  const copy = $derived(resolveReviewLabels(labelsProp) as Required<Labels>);
  const anchorFormatter = $derived(formatAnchorLabelProp ?? null);

  const isFrameMode = $derived(anchorSource != null);
  // The shell frame renders as soon as the snippet is provided so the
  // iframe loads (and the handshake starts) before the source is bound.
  const showFrame = $derived(anchorSource != null || frame !== undefined);

  let layerEl: HTMLElement | undefined = $state();
  let slotHostEl: HTMLElement | undefined = $state();
  let overlayEl: HTMLElement | undefined = $state();
  let frameWrapperEl: HTMLElement | undefined = $state();
  let panelHostEl: HTMLElement | undefined = $state();
  let clusterPopoverEl: HTMLElement | undefined = $state();
  let selectionTriggerEl: HTMLElement | undefined = $state();
  let confirmDialogEl: HTMLElement | undefined = $state();

  let domRevision = $state(0);
  let hoverBox = $state<OverlayBox | null>(null);
  let flashBox = $state<OverlayBox | null>(null);
  let pendingSelection = $state<PendingSelection | null>(null);
  let composerSession = $state<ComposerSession | null>(null);
  let draftBody = $state("");
  let confirmDiscardOpen = $state(false);
  let openClusterId = $state<string | null>(null);
  let liveAnnouncement = $state("");
  let internalActiveThreadId = $state<string | null>(null);
  let panelDismissed = $state(false);

  const effectiveActiveThreadId = $derived(
    activeThreadId !== undefined ? activeThreadId : internalActiveThreadId,
  );
  const hasPanelCallbacks = $derived(
    onReply !== undefined ||
      onResolve !== undefined ||
      onReopen !== undefined ||
      onEditComment !== undefined ||
      onDeleteComment !== undefined ||
      onReanchor !== undefined,
  );
  const panelMounted = $derived(panelOpen !== undefined || hasPanelCallbacks);
  // With floating threads the panel is an optional overview: only a request opens it.
  let panelRequested = $state(false);
  const threadsFloat = $derived(isFrameMode && threadSurface === "popover");
  const effectivePanelOpen = $derived.by(() => {
    if (panelOpen !== undefined) return panelOpen;
    if (mode !== "review" || !hasPanelCallbacks) return false;
    return threadsFloat ? panelRequested : !panelDismissed;
  });

  // Virtual frame path: pins are focusable buttons inside SVG `foreignObject`
  // slots positioned with numeric geometry attributes (CSP-safe under
  // `style-src 'self'`). The floating surface is ordinary HTML in the middle
  // cell of a grid whose two outer cells are empty SVGs sized the same way.
  let coarsePointer = $state(false);
  const framePinSlot = $derived(
    threadsFloat && coarsePointer ? PIN_TOUCH_SLOT_PX : PIN_SLOT_HEIGHT_PX,
  );
  /** Handle of the block being commented: no thread handle reaches it. */
  const DRAFT_HANDLE = 1_000_000;

  interface FramePinEntry {
    thread: ReviewThread;
    handle: number;
    box: OverlayBox;
    /** Parent order of the thread (stable keyboard order). */
    order: number;
  }

  interface FramePinCluster {
    id: string;
    /** Anchored block shared by the threads of the pin. */
    sectionKey: string;
    entries: FramePinEntry[];
    box: OverlayBox;
    x: number;
    y: number;
    slotWidth: number;
    placement: "outside" | "corner";
    primaryIndex: number;
    totalComments: number;
    unreadCount: number;
    allResolved: boolean;
    anyActive: boolean;
    ariaLabel: string;
  }

  let frameGeometry = $state<FrameSourceGeometry[]>([]);
  let frameHandles = $state(new Map<string, number>());
  let frameDroppedThreadIds = $state(new Set<string>());
  let frameSize = $state({ width: 0, height: 0 });
  let frameArmed = $state(false);
  let frameCaptureStale = $state(false);
  let frameInvoker: HTMLElement | null = null;
  let frameArea = $state<SurfaceArea | null>(null);
  /** Block whose list of threads is open (or was, behind the thread chosen in it). */
  let openFrameKey = $state<string | null>(null);
  let surfaceEl: HTMLElement | undefined = $state();
  /** Height the surface would take without a limit; 0 until it is measured. */
  let surfaceHeight = $state(0);
  let surfaceInFlow = $state(false);
  let surfacePlacement = $state<SurfacePlacement | null>(null);
  /** Last known place of the anchor: the surface stays there when the block scrolls away. */
  let surfaceAnchor: OverlayBox | null = null;
  let placedSurfaceKey: string | null = null;
  /** Size of the frame at the last placement: another size chooses the side afresh. */
  let placedFrame = { width: 0, height: 0 };
  let controlsEl = $state<HTMLElement>();
  /** The corner that the buttons of the layer hold: a pin under them could not be pressed. */
  let controlsBox = $state.raw<PinRect | null>(null);
  /** Block of the open surface: its pin takes the focus back. */
  let placedSectionKey: string | null = null;
  /** Block just commented: its new thread opens in place as soon as the host lists it. */
  let createdThread = $state<{ sectionKey: string; known: ReadonlySet<string> } | null>(null);
  /** Reply being typed in each thread, kept while the reader looks elsewhere. */
  const replyDrafts = new Map<string, string>();
  /** The discard question comes from the surface, not from leaving review mode. */
  let discardOnClose = $state(false);
  /** What the reader asked for when the discard question stopped it. */
  let afterDiscard: (() => void) | null = null;
  let focusedSurfaceId: string | null = null;

  let prevMode: ReviewMode = untrack(() => mode);
  let prevOrphanIds = new Set<string>();
  let mutationQueued = false;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  let selectionTimer: ReturnType<typeof setTimeout> | undefined;
  let selectionTriggerReleaseTimer: ReturnType<typeof setTimeout> | undefined;
  let selectionTriggerPressed = false;
  let clusterInvoker: HTMLElement | null = null;
  let confirmReturnFocus: HTMLElement | null = null;

  const effectiveRoot = $derived.by<HTMLElement | null>(() => {
    // Re-read domRevision only for anchor resolution; root lookup tracks rootEl/slotHostEl.
    if (rootEl) return rootEl;
    if (!slotHostEl) return null;
    const explicit = slotHostEl.querySelector<HTMLElement>("[data-review-root]");
    return explicit ?? slotHostEl;
  });

  const threads = $derived(groupCommentsIntoThreads(comments));

  function relativeBox(
    rootRect: DOMRect,
    rect: { top: number; left: number; width: number; height: number },
  ): OverlayBox {
    return {
      top: rect.top - rootRect.top,
      left: rect.left - rootRect.left,
      width: rect.width,
      height: rect.height,
    };
  }

  function safeRangeRect(range: Range, fallbackEl: Element): DOMRect {
    if (typeof range.getBoundingClientRect === "function") {
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        return rect;
      }
    }
    return fallbackEl.getBoundingClientRect();
  }

  function compareDomOrder(a: ResolvedEntry, b: ResolvedEntry): number {
    if (a.element !== b.element) {
      const pos = a.element.compareDocumentPosition(b.element);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    }
    if (a.range && b.range) {
      try {
        const cmp = a.range.compareBoundaryPoints(Range.START_TO_START, b.range);
        if (cmp !== 0) return cmp;
      } catch {
        // Detached ranges fall through to geometric comparison.
      }
    }
    if (a.box.top !== b.box.top) return a.box.top - b.box.top;
    const aTime = a.thread.comments[0]?.createdAt ?? "";
    const bTime = b.thread.comments[0]?.createdAt ?? "";
    return aTime < bTime ? -1 : aTime > bTime ? 1 : 0;
  }

  const resolution = $derived.by(() => {
    // Depend on domRevision and mode so observer/scroll/resize updates and mode toggles
    // re-measure rootEl vs layerEl and re-resolve anchors.
    void domRevision;
    void mode;
    const root = effectiveRoot;
    const layer = layerEl;
    const resolved: ResolvedEntry[] = [];
    const orphaned: ReviewThread[] = [];

    if (!root) {
      return { resolved, orphaned, rootHeight: 0, overlayBox: null as OverlayBox | null };
    }

    const rootRect = root.getBoundingClientRect();
    const overlayBox: OverlayBox | null = layer
      ? (() => {
          const layerRect = layer.getBoundingClientRect();
          return {
            top: rootRect.top - layerRect.top,
            left: rootRect.left - layerRect.left,
            width: rootRect.width,
            height: rootRect.height,
          };
        })()
      : null;

    for (const thread of threads) {
      if (thread.anchor === null) {
        orphaned.push(thread);
        continue;
      }

      const match = resolveAnchor(root, thread.anchor, { artifactVersion });
      if (match.status === "orphan") {
        orphaned.push(thread);
        continue;
      }

      let targetRect: { top: number; left: number; width: number; height: number };
      if (match.kind === "region") {
        targetRect = {
          top: rootRect.top + match.rect.y * rootRect.height,
          left: rootRect.left + match.rect.x * rootRect.width,
          width: match.rect.width * rootRect.width,
          height: match.rect.height * rootRect.height,
        };
      } else if (match.kind === "text" && match.range) {
        targetRect = safeRangeRect(match.range, match.element);
      } else {
        targetRect = match.element.getBoundingClientRect();
      }

      resolved.push({
        thread,
        anchorKind: match.kind,
        element: match.element,
        range: match.range,
        box: relativeBox(rootRect, targetRect),
        index: 0,
      });
    }

    resolved.sort(compareDomOrder);
    resolved.forEach((entry, idx) => {
      entry.index = idx + 1;
    });

    return { resolved, orphaned, rootHeight: rootRect.height, overlayBox };
  });

  const clusters = $derived.by<PinCluster[]>(() => {
    const groups: ResolvedEntry[][] = [];
    const elementGroups = new Map<Element, ResolvedEntry[]>();
    const sectionGroups = new Map<string, ResolvedEntry[]>();

    for (const entry of resolution.resolved) {
      if (entry.anchorKind === "element" || (entry.anchorKind === "text" && entry.range === null)) {
        const existing = elementGroups.get(entry.element);
        if (existing) {
          existing.push(entry);
        } else {
          const bucket = [entry];
          elementGroups.set(entry.element, bucket);
          groups.push(bucket);
        }
      } else if (entry.thread.sectionKey) {
        const existing = sectionGroups.get(entry.thread.sectionKey);
        if (existing) {
          existing.push(entry);
        } else {
          const bucket = [entry];
          sectionGroups.set(entry.thread.sectionKey, bucket);
          groups.push(bucket);
        }
      } else {
        groups.push([entry]);
      }
    }

    const list = groups.map((entries): PinCluster => {
      const first = entries[0]!;
      const totalComments = entries.reduce((sum, e) => sum + e.thread.comments.length, 0);
      const unreadCount = entries.reduce(
        (sum, e) => sum + countUnreadComments(e.thread, currentUser, readState),
        0,
      );
      const allResolved = entries.every((e) => e.thread.state === "closed");
      const anyActive = entries.some((e) => e.thread.threadId === effectiveActiveThreadId);
      const isCluster = entries.length > 1;
      const excerpt = anchorFormatter
        ? anchorFormatter(first.thread.anchor)
        : anchorExcerpt(first.thread.anchor, copy);
      const unreadDetails =
        unreadCount > 0 ? `, ${fillLabel(copy.panelUnreadCount, { count: unreadCount })}` : "";
      const ariaLabel = isCluster
        ? fillLabel(copy.clusterAnnouncement, {
            details: `${fillLabel(copy.clusterThreadsMany, {
              count: entries.length,
            })}, ${fillLabel(
              totalComments === 1 ? copy.commentCountOne : copy.commentCountMany,
              { count: totalComments },
            )}${unreadDetails}${allResolved ? `, ${copy.pinResolved}` : ""}`,
            on: fillLabel(copy.pinOn, { excerpt }),
          })
        : formatPinAriaLabel({
            index: first.index,
            count: totalComments,
            unreadCount,
            resolved: allResolved,
            excerpt,
            labels: copy,
          });

      const placement = layoutPinBox(first.box, totalComments, isCluster, {
        width: resolution.overlayBox?.width ?? 0,
        height: resolution.overlayBox?.height ?? resolution.rootHeight,
      });
      return {
        id: entries.map((e) => e.thread.threadId).join("+"),
        entries,
        box: first.box,
        primaryIndex: first.index,
        totalComments,
        unreadCount,
        allResolved,
        anyActive,
        variant: isCluster ? "cluster" : first.anchorKind === "element" ? "element" : "inline",
        ariaLabel,
        pinLeft: placement.left,
        pinTop: placement.top,
        pinWidth: placement.width,
        pinPlacement: placement.placement,
      };
    });
    const rects = list.map((c) => ({ left: c.pinLeft, top: c.pinTop, width: c.pinWidth }));
    spreadPins(rects, {
      width: resolution.overlayBox?.width ?? 0,
      height: resolution.overlayBox?.height ?? resolution.rootHeight,
    });
    rects.forEach((r, i) => {
      list[i]!.pinLeft = r.left;
      list[i]!.pinTop = r.top;
    });
    return list;
  });

  const gutterPins = $derived.by<Array<{ cluster: PinCluster; positioned: PositionedPin }>>(() => {
    if (clusters.length === 0) return [];
    const byId = new Map(clusters.map((cluster) => [cluster.id, cluster]));
    const positioned = layoutPins(
      clusters.map((cluster) => ({ id: cluster.id, targetY: cluster.box.top })),
      {
        gap: 28,
        minY: 0,
        maxY: resolution.rootHeight > 0 ? Math.max(0, resolution.rootHeight - 24) : undefined,
      },
    );
    return positioned
      .map((item) => {
        const cluster = byId.get(item.id);
        return cluster ? { cluster, positioned: item } : null;
      })
      .filter((entry): entry is { cluster: PinCluster; positioned: PositionedPin } => entry !== null);
  });

  const openCluster = $derived(
    openClusterId ? clusters.find((cluster) => cluster.id === openClusterId) ?? null : null,
  );

  // ---- Virtual frame path (block-level anchors only) ----
  const frameGeometryByHandle = $derived.by(() => {
    const map = new Map<number, FrameSourceGeometry>();
    for (const entry of frameGeometry) {
      map.set(entry.handle, entry);
    }
    return map;
  });

  /**
   * Three-way frame partition. The child frame agent only reports a geometry
   * entry once it has resolved the watched section key against the current
   * child edition, so `state: "missing"` is the authoritative post-resolution
   * "unattached" signal and the thread is an ORPHAN. Until that entry arrives
   * (no geometry yet) the thread is PENDING: neither pinned nor orphaned, so
   * no orphan announcement fires before the agent has resolved.
   */
  const framePartition = $derived.by<{
    attached: ReviewThread[];
    pending: ReviewThread[];
    orphaned: ReviewThread[];
  }>(() => {
    const attached: ReviewThread[] = [];
    const pending: ReviewThread[] = [];
    const orphaned: ReviewThread[] = [];
    if (!isFrameMode) return { attached, pending, orphaned };
    const geometry = frameGeometryByHandle;
    for (const thread of threads) {
      if (
        thread.anchor === null ||
        thread.anchor.t !== "element" ||
        thread.sectionKey === undefined
      ) {
        orphaned.push(thread);
        continue;
      }
      // Dropped by the admission guard (invalid/deferred/over-budget): the child
      // never resolves it, so it can never hold a handle.
      if (frameDroppedThreadIds.has(thread.threadId)) {
        orphaned.push(thread);
        continue;
      }
      const handle = frameHandles.get(thread.threadId);
      if (handle === undefined) {
        pending.push(thread);
        continue;
      }
      const entry = geometry.get(handle);
      if (entry === undefined) {
        pending.push(thread);
        continue;
      }
      if (entry.state === "missing") {
        orphaned.push(thread);
        continue;
      }
      attached.push(thread);
    }
    return { attached, pending, orphaned };
  });

  /** Attached + pending threads, in parent order: everything the panel should list. */
  const framePanelThreads = $derived.by<ReviewThread[]>(() => {
    const pendingIds = new Set(framePartition.pending.map((thread) => thread.threadId));
    return threads.filter(
      (thread) =>
        pendingIds.has(thread.threadId) ||
        framePartition.attached.some((attached) => attached.threadId === thread.threadId),
    );
  });

  const framePins = $derived.by<FramePinCluster[]>(() => {
    if (!isFrameMode) return [];
    const geometry = frameGeometryByHandle;
    const groups = new Map<string, FramePinEntry[]>();
    const order: string[] = [];
    threads.forEach((thread, threadIndex) => {
      const handle = frameHandles.get(thread.threadId);
      if (handle === undefined) return;
      const entry = geometry.get(handle);
      if (entry === undefined || entry.state !== "visible" || entry.rect === undefined) return;
      const key = thread.sectionKey ?? thread.threadId;
      const item: FramePinEntry = {
        thread,
        handle,
        box: {
          top: entry.rect.y,
          left: entry.rect.x,
          width: entry.rect.width,
          height: entry.rect.height,
        },
        order: threadIndex,
      };
      const list = groups.get(key);
      if (list) {
        list.push(item);
      } else {
        groups.set(key, [item]);
        order.push(key);
      }
    });
    const list = order.map((key) => {
      const items = groups.get(key)!;
      const first = items[0]!;
      const totalComments = items.reduce((sum, item) => sum + item.thread.comments.length, 0);
      const unreadCount = items.reduce(
        (sum, item) => sum + countUnreadComments(item.thread, currentUser, readState),
        0,
      );
      const allResolved = items.every((item) => item.thread.state === "closed");
      const anyActive = items.some((item) => item.thread.threadId === effectiveActiveThreadId);
      const isCluster = items.length > 1;
      const excerpt = anchorFormatter
        ? anchorFormatter(first.thread.anchor)
        : anchorExcerpt(first.thread.anchor, copy);
      const unreadDetails =
        unreadCount > 0 ? `, ${fillLabel(copy.panelUnreadCount, { count: unreadCount })}` : "";
      const ariaLabel = isCluster
        ? fillLabel(copy.clusterAnnouncement, {
            details: `${fillLabel(copy.clusterThreadsMany, {
              count: items.length,
            })}, ${fillLabel(
              totalComments === 1 ? copy.commentCountOne : copy.commentCountMany,
              { count: totalComments },
            )}${unreadDetails}${allResolved ? `, ${copy.pinResolved}` : ""}`,
            on: fillLabel(copy.pinOn, { excerpt }),
          })
        : formatPinAriaLabel({
            index: first.order + 1,
            count: totalComments,
            unreadCount,
            resolved: allResolved,
            excerpt,
            labels: copy,
          });
      const placement = layoutPinBox(first.box, totalComments, isCluster, frameSize, framePinSlot);
      return {
        id: items.map((item) => item.thread.threadId).join("+"),
        sectionKey: key,
        entries: items,
        box: first.box,
        // Same outside/corner rule as the direct overlay, via SVG attributes.
        x: placement.left,
        y: placement.top,
        slotWidth: placement.width,
        placement: placement.placement,
        primaryIndex: first.order + 1,
        totalComments,
        unreadCount,
        allResolved,
        anyActive,
        ariaLabel,
      };
    });
    const rects = list.map(({ box, placement, x, y, slotWidth }) => ({
      left: x,
      top: y,
      width: slotWidth,
      edge: pinEdge(box, { top: y, placement }),
    }));
    if (threadsFloat) stackPins(rects, frameSize, framePinSlot, controlsBox);
    else spreadPins(rects, frameSize);
    rects.forEach((r, i) => {
      list[i]!.x = r.left;
      list[i]!.y = r.top;
    });
    return list;
  });

  const openFrameCluster = $derived(
    !threadsFloat && openClusterId
      ? (framePins.find((pin) => pin.id === openClusterId) ?? null)
      : null,
  );

  // ---- Floating surface: the composer, a thread, or the threads of a cluster ----
  const frameActiveThread = $derived(
    framePartition.attached.find((thread) => thread.threadId === effectiveActiveThreadId) ?? null,
  );
  const surfaceThread = $derived(threadsFloat && !composerSession ? frameActiveThread : null);
  const surfaceKey = $derived(
    composerSession ? null : (surfaceThread?.sectionKey ?? openFrameKey),
  );
  const surfaceCluster = $derived(
    surfaceKey === null
      ? []
      : framePartition.attached.filter((thread) => thread.sectionKey === surfaceKey),
  );
  const surfaceKind = $derived.by<"composer" | "thread" | "cluster" | null>(() => {
    if (!threadsFloat || mode !== "review") return null;
    if (composerSession) return "composer";
    if (surfaceThread) return "thread";
    return openFrameKey !== null && surfaceCluster.length > 0 ? "cluster" : null;
  });
  /** Changes when another surface opens: it is then placed, measured and focused afresh. */
  const surfaceId = $derived(
    surfaceKind === null
      ? null
      : `${surfaceKind}:${surfaceThread?.threadId ?? surfaceKey ?? composerSession?.sectionKey ?? ""}`,
  );
  const draftSectionKey = $derived(threadsFloat ? (composerSession?.sectionKey ?? null) : null);
  const surfaceHandle = $derived(
    surfaceKind === null
      ? null
      : surfaceKind === "composer"
        ? DRAFT_HANDLE
        : (frameHandles.get(surfaceCluster[0]?.threadId ?? "") ?? null),
  );
  /** The commented block, outlined while its surface is open. */
  const surfaceBlock = $derived.by<OverlayBox | null>(() => {
    if (surfaceHandle === null) return null;
    const entry = frameGeometryByHandle.get(surfaceHandle);
    if (entry === undefined) return surfaceKind === "composer" ? (composerSession?.pick ?? null) : null;
    const rect = entry.state === "visible" ? entry.rect : undefined;
    return rect ? { left: rect.x, top: rect.y, width: rect.width, height: rect.height } : null;
  });
  /** Place of the anchor now, or null while its block is out of view. */
  const liveSurfaceAnchor = $derived.by<OverlayBox | null>(() => {
    if (surfaceKind === null) return null;
    if (surfaceKind === "composer") return surfaceBlock;
    const pin = framePins.find((candidate) => candidate.sectionKey === surfaceKey);
    return pin ? { left: pin.x, top: pin.y, width: pin.slotWidth, height: framePinSlot } : null;
  });

  const surfaceLabel = $derived.by(() => {
    if (surfaceKind === "composer") return copy.composerTitle;
    if (surfaceKind === "cluster" || surfaceThread === null) return copy.clusterTitle;
    return formatPinAriaLabel({
      index: threads.indexOf(surfaceThread) + 1,
      count: surfaceThread.comments.length,
      unreadCount: countUnreadComments(surfaceThread, currentUser, readState),
      resolved: surfaceThread.state === "closed",
      excerpt: anchorFormatter
        ? anchorFormatter(surfaceThread.anchor)
        : anchorExcerpt(surfaceThread.anchor, copy),
      labels: copy,
    });
  });
  const unreadThreads = $derived(
    threadsFloat ? countUnreadThreads(threads, currentUser, readState) : 0,
  );
  /** The button exists only when it does something: the layer owns the panel, or the host listens. */
  const canRequestPanel = $derived(
    threadsFloat && panelMounted && (panelOpen === undefined || onPanelOpen !== undefined),
  );

  // The choice between floating and flow is made when the surface opens; it then
  // leaves the page only if the area becomes too small, and keeps its draft.
  $effect.pre(() => {
    const id = surfaceId;
    const live = liveSurfaceAnchor;
    const area = frameArea;
    const size = frameSize;
    const natural = surfaceHeight;
    untrack(() => {
      if (id === null) {
        // Its last message was deleted, or its block left the page.
        if (placedSurfaceKey !== null && surfaceEl?.contains(document.activeElement)) {
          returnLostFocus(placedSectionKey, frameInvoker);
        }
        placedSurfaceKey = null;
        surfacePlacement = null;
        return;
      }
      placedSectionKey = surfaceKey;
      const opening = id !== placedSurfaceKey;
      if (opening) {
        placedSurfaceKey = id;
        surfaceAnchor = null;
        surfaceHeight = 0;
        surfaceInFlow =
          surfaceKind === "composer" && (live === null || live.width <= 0 || live.height <= 0);
      }
      if (!isSurfaceAreaUsable(area)) surfaceInFlow = true;
      if (live !== null) surfaceAnchor = live;
      if (surfaceInFlow || area === null) {
        surfacePlacement = null;
        return;
      }
      const resized = size.width !== placedFrame.width || size.height !== placedFrame.height;
      placedFrame = size;
      surfacePlacement = placeSurface(
        surfaceAnchor,
        area,
        size,
        surfaceKind === "composer" ? "composer" : "thread",
        opening ? 0 : natural,
        // The side is kept while the page scrolls. It is chosen again when the frame
        // changes size, and until the surface is measured.
        opening || resized || natural === 0 ? null : (surfacePlacement?.side ?? null),
      );
    });
  });

  // Notify host of orphan partition changes and politely announce newly orphaned
  // threads. In frame mode `framePartition.orphaned` only receives a thread once
  // the frame agent reported it missing (post-resolution), so the announcement
  // cannot fire while a thread is merely pending.
  $effect(() => {
    const orphans = isFrameMode ? framePartition.orphaned : resolution.orphaned;
    onOrphansChange?.(orphans);

    const nextIds = new Set(orphans.map((t) => t.threadId));
    let newlyOrphaned = 0;
    for (const id of nextIds) {
      if (!prevOrphanIds.has(id)) {
        newlyOrphaned += 1;
      }
    }
    if (newlyOrphaned > 0 && mode === "review") {
      liveAnnouncement =
        newlyOrphaned === 1
          ? copy.orphanAnnouncementOne
          : fillLabel(copy.orphanAnnouncementMany, { count: newlyOrphaned });
    }
    prevOrphanIds = nextIds;
  });

  // Virtual frame effects: watch join, wrapper measurement, armed-capture Escape.
  $effect(() => {
    const source = anchorSource;
    if (source == null) return;
    const list = threads;
    void artifactVersion;
    const entries: Array<{ handle: number; sectionKey: string }> = [];
    const threadIds: string[] = [];
    for (const thread of list) {
      if (
        thread.anchor === null ||
        thread.anchor.t !== "element" ||
        thread.sectionKey === undefined
      ) {
        continue;
      }
      threadIds.push(thread.threadId);
      entries.push({ handle: threadIds.length - 1, sectionKey: thread.sectionKey });
    }
    // Last, so that a full watch drops the block being commented, never a thread.
    if (draftSectionKey !== null) {
      entries.push({ handle: DRAFT_HANDLE, sectionKey: draftSectionKey });
    }
    const admission = source.setWatch(entries);
    const accepted = new Set(admission.accepted.map((entry) => entry.handle));
    const nextHandles = new Map<string, number>();
    threadIds.forEach((threadId, handle) => {
      if (accepted.has(handle)) nextHandles.set(threadId, handle);
    });
    frameHandles = nextHandles;
    frameDroppedThreadIds = new Set(threadIds.filter((threadId) => !nextHandles.has(threadId)));
    return source.subscribeGeometry((geometry) => {
      frameGeometry = geometry;
    });
  });

  $effect(() => {
    const node = frameWrapperEl;
    const source = anchorSource;
    if (node === undefined || source == null) return;
    const floating = threadsFloat;
    // The part of the frame that is on screen, less what an on-screen keyboard covers.
    const visual = floating ? window.visualViewport : null;
    const measure = () => {
      const size = untrack(() => frameSize);
      const width = node.clientWidth;
      const height = node.clientHeight;
      if (width !== size.width || height !== size.height) {
        frameSize = { width, height };
      }
      if (!floating) return;
      const box = node.getBoundingClientRect();
      const left = (visual?.offsetLeft ?? 0) - box.left;
      const top = (visual?.offsetTop ?? 0) - box.top;
      const next: SurfaceArea = {
        left: Math.max(0, left) + SURFACE_INSET_PX,
        top: Math.max(0, top) + SURFACE_INSET_PX,
        right: Math.min(width, left + (visual?.width ?? window.innerWidth)) - SURFACE_INSET_PX,
        bottom: Math.min(height, top + (visual?.height ?? window.innerHeight)) - SURFACE_INSET_PX,
      };
      const area = untrack(() => frameArea);
      if (
        area === null ||
        (["left", "top", "right", "bottom"] as const).some((edge) => area[edge] !== next[edge])
      ) {
        frameArea = next;
      }
    };
    measure();
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    window.addEventListener("resize", measure, { passive: true });
    if (floating) {
      window.addEventListener("scroll", measure, { capture: true, passive: true });
      visual?.addEventListener("resize", measure);
      visual?.addEventListener("scroll", measure);
    }
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, { capture: true });
      visual?.removeEventListener("resize", measure);
      visual?.removeEventListener("scroll", measure);
    };
  });

  $effect(() => {
    const node = controlsEl;
    // The buttons keep to the right and bottom edges: they move with the size of the frame.
    void frameSize;
    if (!node) {
      controlsBox = null;
      return;
    }
    const measure = () => {
      controlsBox = { left: node.offsetLeft, top: node.offsetTop, width: node.offsetWidth };
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (!threadsFloat || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(pointer: coarse)");
    const update = () => {
      coarsePointer = query.matches;
    };
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  });

  // Height the surface wants: its own, plus what its messages scroll.
  $effect(() => {
    const node = surfaceEl;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      let height = node.offsetHeight;
      for (const part of node.querySelectorAll<HTMLElement>("[data-surface-scroll]")) {
        height += part.scrollHeight - part.clientHeight;
      }
      surfaceHeight = height;
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  });

  // A surface takes the focus once, when it opens (the composer focuses its own field).
  $effect(() => {
    const node = surfaceEl;
    const id = surfaceId;
    if (id === null) {
      focusedSurfaceId = null;
      return;
    }
    if (!node || id === focusedSurfaceId) return;
    focusedSurfaceId = id;
    if (surfaceKind === "composer") return;
    focusSurface();
    // A thread chosen in the panel or by the host may be out of view.
    if (surfaceThread !== null && untrack(() => liveSurfaceAnchor) === null) goToPassage();
  });

  // Escape closes the surface from inside it or from its pin.
  $effect(() => {
    const node = layerEl;
    if (!node || surfaceKind === null) return;
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || confirmDiscardOpen) return;
      event.preventDefault();
      event.stopPropagation();
      closeSurface();
    };
    node.addEventListener("keydown", onKeydown);
    return () => node.removeEventListener("keydown", onKeydown);
  });

  $effect(() => {
    const created = createdThread;
    if (created === null) return;
    const added = framePartition.attached.filter(
      (thread) => thread.sectionKey === created.sectionKey && !created.known.has(thread.threadId),
    );
    const own = added.find(
      (thread) => thread.comments[0]?.authorship.author.actorId === currentUser.actorId,
    );
    const thread = own ?? added.at(-1);
    if (thread === undefined) return;
    untrack(() => {
      createdThread = null;
      openFrameKey = null;
      handleSelectThread(thread.threadId);
    });
  });

  $effect(() => {
    if (!isFrameMode || mode !== "review" || !frameArmed) return;
    const scope =
      frameWrapperEl?.ownerDocument ?? (typeof document !== "undefined" ? document : null);
    if (scope === null) return;
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancelFrameCapture();
      }
    };
    scope.addEventListener("keydown", onKeydown);
    return () => scope.removeEventListener("keydown", onKeydown);
  });

  /**
   * Starts a comment as the "Add comment" button does: the reader picks a block
   * in the frame. For a host that shows its own button (`controls="none"`).
   */
  export function startCapture(): void {
    const active = layerEl?.ownerDocument.activeElement ?? null;
    leaveSurface(() => void startFrameCapture(active));
  }

  async function startFrameCapture(target: EventTarget | null) {
    const invoker = target as HTMLElement | null;
    const source = anchorSource;
    if (source == null || !canComment || mode !== "review" || frameArmed) return;
    if (threadsFloat) {
      createdThread = null;
      openFrameKey = null;
      if (effectiveActiveThreadId != null) handleSelectThread(null);
      // The sheet of a narrow screen would cover the page to pick in.
      if (effectivePanelOpen && isPanelSheet()) handlePanelClose();
    }
    frameCaptureStale = false;
    frameArmed = true;
    frameInvoker = invoker;
    const pick = await source.capture(artifactVersion);
    frameArmed = false;
    if (pick === null) {
      if (threadsFloat) returnLostFocus(null, invoker);
      return;
    }
    const payload = decodeAnchor(pick.sectionKey);
    if (payload === null) {
      frameCaptureStale = true;
      return;
    }
    openClusterId = null;
    openComposerForAnchor(payload, invoker, 0, 0);
    if (composerSession && threadsFloat) {
      const { x, y, width, height } = pick.rect;
      composerSession.pick = { left: x, top: y, width, height };
    }
  }

  function cancelFrameCapture() {
    anchorSource?.cancelCapture();
    frameArmed = false;
  }

  function activateFrameThread(
    thread: ReviewThread,
    handle: number,
    box: OverlayBox,
    invoker: HTMLElement | null,
  ) {
    openClusterId = null;
    handleSelectThread(thread.threadId);
    onMarkRead?.(thread.threadId);
    anchorSource?.reveal(handle);
    frameInvoker = invoker;
    flashBox = box;
    if (flashTimer !== undefined) clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashBox = null;
      flashTimer = undefined;
    }, 900);
  }

  // ---- Floating surface: opening, leaving, closing ----
  function isPanelSheet(): boolean {
    if (panelCompact !== undefined) return panelCompact;
    return window.matchMedia?.("(max-width: 47.999rem)").matches ?? false;
  }

  function framePinButton(sectionKey: string | null): HTMLElement | null {
    const slots = frameWrapperEl?.querySelectorAll<Element>(".st-review-layer__pin-slot") ?? [];
    for (const slot of slots) {
      if (slot.getAttribute("data-pin-section-key") === sectionKey) {
        return slot.querySelector<HTMLElement>("button");
      }
    }
    return null;
  }

  function focusSurface() {
    const first = surfaceEl?.querySelector<HTMLElement>(".st-review-layer__cluster-item");
    (first ?? surfaceEl)?.focus({ preventScroll: true });
  }

  /** The element that had the focus is gone: its pin takes it, else what opened the surface. */
  function returnLostFocus(sectionKey: string | null, invoker: HTMLElement | null) {
    void tick().then(() => {
      const doc = layerEl?.ownerDocument;
      if (doc && (doc.activeElement === null || doc.activeElement === doc.body)) {
        restoreFocusFallback(framePinButton(sectionKey) ?? invoker);
      }
    });
  }

  /** Runs `next` at once, or after the reader agreed to lose the comment being written. */
  function leaveSurface(next: () => void) {
    if (!threadsFloat || composerSession === null) {
      next();
      return;
    }
    if (draftBody.trim().length > 0) {
      afterDiscard = next;
      discardOnClose = true;
      confirmDiscardOpen = true;
      return;
    }
    composerSession = null;
    draftBody = "";
    next();
  }

  function closeSurface() {
    const invoker = composerSession?.invoker ?? frameInvoker;
    const sectionKey = surfaceKey;
    leaveSurface(() => {
      openFrameKey = null;
      if (effectiveActiveThreadId != null) handleSelectThread(null);
      void tick().then(() => {
        restoreFocusFallback(framePinButton(sectionKey) ?? invoker);
      });
    });
  }

  function goToPassage() {
    if (surfaceHandle !== null) anchorSource?.reveal(surfaceHandle);
  }

  function openFramePin(pin: FramePinCluster, invoker: HTMLElement | null) {
    if (surfaceKind !== "composer" && surfaceKey === pin.sectionKey) {
      closeSurface();
      return;
    }
    leaveSurface(() => {
      if (frameArmed) cancelFrameCapture();
      createdThread = null;
      frameInvoker = invoker;
      if (pin.entries.length === 1) {
        openFrameKey = null;
        openFrameThread(pin.entries[0]!.thread.threadId);
      } else {
        if (effectiveActiveThreadId != null) handleSelectThread(null);
        openFrameKey = pin.sectionKey;
      }
    });
  }

  function openFrameThread(threadId: string) {
    handleSelectThread(threadId);
    onMarkRead?.(threadId);
    const handle = frameHandles.get(threadId);
    if (handle !== undefined) anchorSource?.reveal(handle);
  }

  /** A thread that has a place in the page opens there; the others stay in the panel. */
  function handlePanelSelect(threadId: string | null) {
    if (!threadsFloat || !framePartition.attached.some((thread) => thread.threadId === threadId)) {
      handleSelectThread(threadId);
      return;
    }
    leaveSurface(() => {
      createdThread = null;
      openFrameKey = null;
      if (isPanelSheet()) {
        handlePanelClose();
        // The closing sheet gives the focus back to its opener: the thread takes it after that.
        void tick().then(tick).then(focusSurface);
      }
      handleSelectThread(threadId);
    });
  }

  function togglePanel(invoker: EventTarget | null) {
    if (effectivePanelOpen) {
      handlePanelClose();
      return;
    }
    frameInvoker = invoker as HTMLElement | null;
    // Without this the panel would open on the detail of a thread without a place.
    if (effectiveActiveThreadId != null && frameActiveThread === null) handleSelectThread(null);
    if (panelOpen === undefined) panelRequested = true;
    onPanelOpen?.();
  }

  function keepReplyDraft(threadId: string, body: string) {
    if (body.length > 0) replyDrafts.set(threadId, body);
    else replyDrafts.delete(threadId);
  }

  /** The panel announces its own changes; the floating thread does the same. */
  async function announced(change: void | Promise<void>, sentence: string) {
    await change;
    liveAnnouncement = sentence;
  }

  function handleFrameClusterActivate(cluster: FramePinCluster, event?: MouseEvent) {
    if (threadsFloat) {
      openFramePin(cluster, (event?.currentTarget as HTMLElement | null) ?? null);
      return;
    }
    if (cluster.entries.length === 1) {
      const item = cluster.entries[0]!;
      activateFrameThread(
        item.thread,
        item.handle,
        item.box,
        (event?.currentTarget as HTMLElement | null) ?? null,
      );
      return;
    }
    if (openClusterId === cluster.id) {
      openClusterId = null;
    } else {
      clusterInvoker = (event?.currentTarget as HTMLElement | null) ?? null;
      openClusterId = cluster.id;
    }
  }

  // Guard review -> view exit when an unsaved draft is open.
  $effect(() => {
    const current = mode;
    if (isFrameMode && current !== "review") {
      anchorSource?.cancelCapture();
      frameArmed = false;
    }
    if (prevMode === "review" && current === "view") {
      if (composerSession !== null && draftBody.trim().length > 0) {
        const active = typeof document !== "undefined" ? document.activeElement : null;
        confirmReturnFocus =
          active instanceof HTMLElement && !(overlayEl && overlayEl.contains(active))
            ? active
            : composerSession.invoker;
        discardOnClose = false;
        afterDiscard = null;
        confirmDiscardOpen = true;
      } else {
        clearTransientState();
      }
    } else if (current === "review") {
      confirmDiscardOpen = false;
      confirmReturnFocus = null;
      panelDismissed = false;
    }
    prevMode = current;
  });

  // Sync CSS Custom Highlight API when supported (pin-only fallback otherwise).
  $effect(() => {
    const isReview = mode === "review";
    const entries = resolution.resolved;
    const currentActiveId = effectiveActiveThreadId;

    const applyHighlights = (active: boolean) => {
      if (
        typeof CSS === "undefined" ||
        CSS === null ||
        !("highlights" in CSS) ||
        typeof Highlight === "undefined"
      ) {
        return;
      }
      const registry = (CSS as unknown as { highlights: Map<string, unknown> }).highlights;
      registry.delete(HIGHLIGHT_OPEN);
      registry.delete(HIGHLIGHT_ACTIVE);
      registry.delete(HIGHLIGHT_RESOLVED);
      if (!active) return;

      const openRanges: Range[] = [];
      const activeRanges: Range[] = [];
      const resolvedRanges: Range[] = [];

      for (const entry of entries) {
        if (!entry.range) continue;
        if (entry.thread.threadId === currentActiveId) {
          activeRanges.push(entry.range);
        } else if (entry.thread.state === "closed") {
          resolvedRanges.push(entry.range);
        } else {
          openRanges.push(entry.range);
        }
      }

      if (openRanges.length > 0) registry.set(HIGHLIGHT_OPEN, new Highlight(...openRanges));
      if (activeRanges.length > 0) registry.set(HIGHLIGHT_ACTIVE, new Highlight(...activeRanges));
      if (resolvedRanges.length > 0) {
        registry.set(HIGHLIGHT_RESOLVED, new Highlight(...resolvedRanges));
      }
    };

    applyHighlights(isReview);
    return () => applyHighlights(false);
  });

  // Observe artifact DOM mutations & resizes while in review mode so anchors re-attach after re-render.
  $effect(() => {
    const root = effectiveRoot;
    if (mode !== "review" || !root) return;

    const scheduleRefresh = () => {
      if (mutationQueued) return;
      mutationQueued = true;
      queueMicrotask(() => {
        mutationQueued = false;
        domRevision += 1;
      });
    };

    const observer =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver((records) => {
            // Ignore mutations originating exclusively inside our own overlay if nested.
            const relevant = records.some(
              (rec) => !overlayEl || !overlayEl.contains(rec.target),
            );
            if (relevant) {
              scheduleRefresh();
            }
          })
        : null;

    observer?.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["data-anchor-id", "data-commentable"],
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleRefresh) : null;
    resizeObserver?.observe(root);
    if (layerEl && layerEl !== root) {
      resizeObserver?.observe(layerEl);
    }

    window.addEventListener("resize", scheduleRefresh, { passive: true });
    window.addEventListener("scroll", scheduleRefresh, { capture: true, passive: true });

    return () => {
      observer?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", scheduleRefresh);
      window.removeEventListener("scroll", scheduleRefresh, { capture: true });
    };
  });

  // Picking listeners (click, hover/focus outline, 150ms text selection settle, Alt+Shift+C).
  // Skipped in frame mode (capture runs through the port) and for read-only
  // reviewers (`canComment === false` opens pins with capture disabled).
  $effect(() => {
    const root = effectiveRoot;
    if (mode !== "review" || !root || !canComment || isFrameMode) {
      hoverBox = null;
      return;
    }

    const doc = root.ownerDocument;

    const isInsideOverlay = (node: Node | null): boolean =>
      node !== null &&
      ((overlayEl !== undefined && overlayEl.contains(node)) ||
        (panelHostEl !== undefined && panelHostEl.contains(node)));

    const isEditableElement = (el: EventTarget | null): boolean => {
      if (!el || typeof (el as Element).tagName !== "string") return false;
      const tag = (el as Element).tagName.toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      return (el as HTMLElement).isContentEditable === true;
    };

    const isPassthrough = (el: Element): boolean => {
      const match = el.closest("[data-review-passthrough]");
      return match !== null && root.contains(match);
    };

    const findCommentable = (el: Element): HTMLElement | null => {
      if (!root.contains(el) || isInsideOverlay(el)) return null;
      const explicit = el.closest("[data-commentable]");
      if (explicit && root.contains(explicit)) {
        return explicit as HTMLElement;
      }
      // Block/header anchors carry the closest [data-anchor-id] container aid.
      // Prefer that container over the innermost fallback element so the
      // created anchor keeps the block aid even against a review-core build
      // that only reads aid on the element itself.
      const block = el.closest("[data-anchor-id]");
      if (block && root.contains(block) && block !== root) {
        return block as HTMLElement;
      }
      const fallback = el.closest(COMMENTABLE_FALLBACK_SELECTOR);
      if (fallback && root.contains(fallback)) {
        return fallback as HTMLElement;
      }
      return null;
    };

    const handleRootClick = (event: MouseEvent) => {
      const targetNode = event.target as Element | null;
      if (!targetNode || isInsideOverlay(targetNode)) return;
      if (isPassthrough(targetNode)) return;

      // Suppress clicks on links/buttons inside the artifact during review mode.
      const interactive = targetNode.closest(INTERACTIVE_SUPPRESSED_SELECTOR);
      if (interactive && root.contains(interactive) && !interactive.hasAttribute("data-commentable")) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      // If the user just dragged a non-collapsed text selection inside root, let selection flow own it.
      const selection = doc.defaultView?.getSelection();
      if (
        selection &&
        selection.rangeCount > 0 &&
        !selection.getRangeAt(0).collapsed &&
        root.contains(selection.getRangeAt(0).commonAncestorContainer)
      ) {
        return;
      }

      const commentable = findCommentable(targetNode);
      if (!commentable) return;

      const anchor = createAnchorFromElement(root, commentable, artifactVersion);
      if (!anchor) return;
      const box = relativeBox(root.getBoundingClientRect(), commentable.getBoundingClientRect());
      pendingSelection = null;
      openClusterId = null;
      openComposerForAnchor(anchor, commentable, box.top + box.height, box.left);
    };

    const updateHover = (targetNode: Element | null) => {
      if (!targetNode || isInsideOverlay(targetNode) || isPassthrough(targetNode)) {
        hoverBox = null;
        return;
      }
      const interactive = targetNode.closest(INTERACTIVE_SUPPRESSED_SELECTOR);
      if (interactive && root.contains(interactive) && !interactive.hasAttribute("data-commentable")) {
        hoverBox = null;
        return;
      }
      const commentable = findCommentable(targetNode);
      if (!commentable) {
        hoverBox = null;
        return;
      }
      hoverBox = relativeBox(root.getBoundingClientRect(), commentable.getBoundingClientRect());
    };

    const handlePointerOver = (event: Event) => updateHover(event.target as Element | null);
    const handlePointerLeave = () => {
      hoverBox = null;
    };
    const handleFocusIn = (event: FocusEvent) => updateHover(event.target as Element | null);
    const handleFocusOut = (event: FocusEvent) => {
      const related = event.relatedTarget as Node | null;
      if (!related || !root.contains(related)) {
        hoverBox = null;
      }
    };

    const isTriggerEngaged = (): boolean =>
      selectionTriggerPressed ||
      (selectionTriggerEl !== undefined &&
        doc.activeElement !== null &&
        selectionTriggerEl.contains(doc.activeElement));

    const hasValidRootSelection = (): boolean => {
      const selection = doc.defaultView?.getSelection();
      if (!selection || selection.rangeCount === 0) return false;
      const range = selection.getRangeAt(0);
      return (
        !range.collapsed &&
        range.toString().trim().length > 0 &&
        root.contains(range.commonAncestorContainer) &&
        !isInsideOverlay(range.commonAncestorContainer) &&
        !isEditableElement(doc.activeElement)
      );
    };

    const handleSelectionChange = () => {
      if (selectionTimer !== undefined) {
        clearTimeout(selectionTimer);
        selectionTimer = undefined;
      }
      const selection = doc.defaultView?.getSelection();
      if (!selection || selection.rangeCount === 0) {
        if (!isTriggerEngaged()) {
          pendingSelection = null;
        }
        return;
      }
      const range = selection.getRangeAt(0);
      if (
        range.collapsed ||
        range.toString().trim().length === 0 ||
        !root.contains(range.commonAncestorContainer) ||
        isInsideOverlay(range.commonAncestorContainer) ||
        isEditableElement(doc.activeElement)
      ) {
        if (!isTriggerEngaged()) {
          pendingSelection = null;
        }
        return;
      }

      const cloned = range.cloneRange();
      selectionTimer = setTimeout(() => {
        selectionTimer = undefined;
        if (!root.contains(cloned.commonAncestorContainer)) {
          pendingSelection = null;
          return;
        }
        const anchor = createAnchorFromSelection(root, cloned, artifactVersion);
        if (!anchor) {
          pendingSelection = null;
          return;
        }
        const rootRect = root.getBoundingClientRect();
        const fallbackEl =
          cloned.endContainer.nodeType === Node.ELEMENT_NODE
            ? (cloned.endContainer as Element)
            : cloned.endContainer.parentElement ?? root;
        const rect = safeRangeRect(cloned, fallbackEl);
        pendingSelection = {
          anchor,
          top: rect.bottom - rootRect.top,
          left: Math.max(0, rect.right - rootRect.left),
        };
      }, selectionSettleMs);
    };

    const handleSelectionTriggerPointerRelease = () => {
      if (!selectionTriggerPressed) return;
      if (selectionTriggerReleaseTimer !== undefined) {
        clearTimeout(selectionTriggerReleaseTimer);
      }
      // Keep the trigger mounted past mouseup/pointerup until click fires.
      selectionTriggerReleaseTimer = setTimeout(() => {
        selectionTriggerReleaseTimer = undefined;
        selectionTriggerPressed = false;
        if (!pendingSelection || composerSession) return;
        if (!isTriggerEngaged() && !hasValidRootSelection()) {
          pendingSelection = null;
        }
      }, 0);
    };

    const handleGlobalKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (confirmDiscardOpen) {
          return;
        }
        if (openClusterId && !composerSession) {
          const activeEl = doc.activeElement;
          const onInvoker =
            clusterInvoker !== null &&
            activeEl !== null &&
            (activeEl === clusterInvoker || clusterInvoker.contains(activeEl));
          const inPopover =
            clusterPopoverEl !== undefined &&
            activeEl !== null &&
            clusterPopoverEl.contains(activeEl);
          if (onInvoker || inPopover) {
            event.preventDefault();
            event.stopPropagation();
            const invoker = clusterInvoker;
            openClusterId = null;
            clusterInvoker = null;
            invoker?.focus();
            return;
          }
        }
        if (pendingSelection && !composerSession && !openClusterId) {
          event.preventDefault();
          event.stopPropagation();
          pendingSelection = null;
          return;
        }
      }

      // Alt+Shift+C comments the selection or focused commentable element (Review only, never while typing).
      if (event.altKey && event.shiftKey && event.key.toLowerCase() === "c") {
        const activeEl = doc.activeElement;
        const targetEl = event.target as Element | null;
        if (isEditableElement(activeEl) || isEditableElement(targetEl)) {
          return;
        }

        const selection = doc.defaultView?.getSelection();
        if (
          selection &&
          selection.rangeCount > 0 &&
          !selection.getRangeAt(0).collapsed &&
          root.contains(selection.getRangeAt(0).commonAncestorContainer)
        ) {
          const range = selection.getRangeAt(0);
          const anchor = createAnchorFromSelection(root, range, artifactVersion);
          if (anchor) {
            event.preventDefault();
            event.stopPropagation();
            const rootRect = root.getBoundingClientRect();
            const fallbackEl =
              range.endContainer.nodeType === Node.ELEMENT_NODE
                ? (range.endContainer as Element)
                : range.endContainer.parentElement ?? root;
            const rangeRect = safeRangeRect(range, fallbackEl);
            pendingSelection = null;
            openComposerForAnchor(
              anchor,
              activeEl as HTMLElement | null,
              rangeRect.bottom - rootRect.top,
              Math.max(0, rangeRect.left - rootRect.left),
            );
            return;
          }
        }

        if (activeEl && root.contains(activeEl)) {
          const commentable = findCommentable(activeEl);
          if (commentable) {
            const anchor = createAnchorFromElement(root, commentable, artifactVersion);
            if (anchor) {
              event.preventDefault();
              event.stopPropagation();
              const box = relativeBox(root.getBoundingClientRect(), commentable.getBoundingClientRect());
              openComposerForAnchor(anchor, commentable, box.top + box.height, box.left);
            }
          }
        }
      }
    };

    root.addEventListener("click", handleRootClick, true);
    root.addEventListener("pointerover", handlePointerOver);
    root.addEventListener("pointerleave", handlePointerLeave);
    root.addEventListener("focusin", handleFocusIn);
    root.addEventListener("focusout", handleFocusOut);
    doc.addEventListener("selectionchange", handleSelectionChange);
    doc.addEventListener("keydown", handleGlobalKeydown);
    doc.addEventListener("mouseup", handleSelectionTriggerPointerRelease);
    doc.addEventListener("pointerup", handleSelectionTriggerPointerRelease);
    doc.addEventListener("pointercancel", handleSelectionTriggerPointerRelease);

    return () => {
      if (selectionTimer !== undefined) {
        clearTimeout(selectionTimer);
        selectionTimer = undefined;
      }
      if (selectionTriggerReleaseTimer !== undefined) {
        clearTimeout(selectionTriggerReleaseTimer);
        selectionTriggerReleaseTimer = undefined;
      }
      selectionTriggerPressed = false;
      if (flashTimer !== undefined) {
        clearTimeout(flashTimer);
        flashTimer = undefined;
      }
      root.removeEventListener("click", handleRootClick, true);
      root.removeEventListener("pointerover", handlePointerOver);
      root.removeEventListener("pointerleave", handlePointerLeave);
      root.removeEventListener("focusin", handleFocusIn);
      root.removeEventListener("focusout", handleFocusOut);
      doc.removeEventListener("selectionchange", handleSelectionChange);
      doc.removeEventListener("keydown", handleGlobalKeydown);
      doc.removeEventListener("mouseup", handleSelectionTriggerPointerRelease);
      doc.removeEventListener("pointerup", handleSelectionTriggerPointerRelease);
      doc.removeEventListener("pointercancel", handleSelectionTriggerPointerRelease);
    };
  });

  // Focus the first item on cluster popover open and handle Escape directly on the popover
  // so Escape closes the popover only and restores focus to the invoker pin.
  $effect(() => {
    const node = clusterPopoverEl;
    if (!node) return;
    const firstItem = node.querySelector<HTMLElement>(".st-review-layer__cluster-item");
    (firstItem ?? node).focus();
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        const invoker = clusterInvoker;
        openClusterId = null;
        clusterInvoker = null;
        invoker?.focus();
      }
    };
    node.addEventListener("keydown", onKeydown);
    return () => node.removeEventListener("keydown", onKeydown);
  });

  // Modal exit alertdialog: move focus inside on open, trap Tab/Shift+Tab, and wire Escape
  // to Keep editing so Escape closes ONLY the topmost alertdialog layer.
  $effect(() => {
    const node = confirmDialogEl;
    if (!confirmDiscardOpen || !node) return;
    const doc = node.ownerDocument;
    const keepEditing = node.querySelector<HTMLButtonElement>(".st-review-layer__confirm-keep");
    (keepEditing ?? node).focus();

    const onDialogKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        handleKeepEditing();
        return;
      }
      if (event.key === "Tab") {
        event.stopPropagation();
        handleFocusTrapKeydown(event, node);
      }
    };
    const onDocumentKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        handleKeepEditing();
      } else if (event.key === "Tab" && !node.contains(doc.activeElement)) {
        event.stopPropagation();
        handleFocusTrapKeydown(event, node);
      }
    };
    node.addEventListener("keydown", onDialogKeydown);
    doc.addEventListener("keydown", onDocumentKeydown);
    return () => {
      node.removeEventListener("keydown", onDialogKeydown);
      doc.removeEventListener("keydown", onDocumentKeydown);
    };
  });

  function clearTransientState() {
    hoverBox = null;
    flashBox = null;
    pendingSelection = null;
    selectionTriggerPressed = false;
    if (selectionTriggerReleaseTimer !== undefined) {
      clearTimeout(selectionTriggerReleaseTimer);
      selectionTriggerReleaseTimer = undefined;
    }
    composerSession = null;
    draftBody = "";
    openClusterId = null;
    openFrameKey = null;
    createdThread = null;
    confirmDiscardOpen = false;
    discardOnClose = false;
    afterDiscard = null;
  }

  function openComposerForAnchor(
    anchor: AnchorPayload,
    invoker: HTMLElement | null,
    top: number,
    left: number,
  ) {
    const encoded = tryEncodeAnchor(anchor);
    draftBody = "";
    composerSession = encoded.ok
      ? {
          anchor: encoded.payload,
          sectionKey: encoded.sectionKey,
          error: null,
          top,
          left,
          invoker,
        }
      : {
          anchor,
          sectionKey: null,
          error: formatAnchorEncodeError(encoded, copy),
          top,
          left,
          invoker,
        };
  }

  function handleSelectionTriggerPointerDown(event: PointerEvent | MouseEvent) {
    event.preventDefault();
    selectionTriggerPressed = true;
    if (selectionTriggerReleaseTimer !== undefined) {
      clearTimeout(selectionTriggerReleaseTimer);
      selectionTriggerReleaseTimer = undefined;
    }
  }

  function handleSelectionTriggerFocusOut(event: FocusEvent) {
    if (selectionTriggerPressed) return;
    const related = event.relatedTarget as Node | null;
    if (related && selectionTriggerEl?.contains(related)) return;
    const root = effectiveRoot;
    if (!root) {
      pendingSelection = null;
      return;
    }
    const selection = root.ownerDocument.defaultView?.getSelection();
    if (
      !selection ||
      selection.rangeCount === 0 ||
      selection.getRangeAt(0).collapsed ||
      !root.contains(selection.getRangeAt(0).commonAncestorContainer)
    ) {
      pendingSelection = null;
    }
  }

  function handleSelectionTriggerClick(event: MouseEvent) {
    selectionTriggerPressed = false;
    if (selectionTriggerReleaseTimer !== undefined) {
      clearTimeout(selectionTriggerReleaseTimer);
      selectionTriggerReleaseTimer = undefined;
    }
    if (!pendingSelection) return;
    const { anchor, top, left } = pendingSelection;
    pendingSelection = null;
    openComposerForAnchor(anchor, event.currentTarget as HTMLElement | null, top, left);
  }

  function restoreFocusFallback(preferred: HTMLElement | null) {
    if (preferred?.isConnected && preferred.tabIndex >= 0) {
      preferred.focus();
      return;
    }
    layerEl?.focus();
  }

  async function handleComposerSubmit(body: string) {
    const session = composerSession;
    if (!session || session.sectionKey === null) {
      throw new Error(
        session?.error ??
          formatAnchorEncodeError(
            {
              code: "INVALID_ANCHOR",
              message: "Unable to encode anchor for this selection.",
              maxLength: 0,
            },
            copy,
          ),
      );
    }
    const createdSectionKey = session.sectionKey;
    const invoker = session.invoker;
    const fullTarget: CommentTarget = {
      kind: target.kind,
      id: target.id,
      sectionKey: createdSectionKey,
    };
    const known = new Set(
      threads
        .filter((thread) => thread.sectionKey === createdSectionKey)
        .map((thread) => thread.threadId),
    );
    await onCreate?.({
      target: fullTarget,
      sectionKey: createdSectionKey,
      body,
    });
    composerSession = null;
    draftBody = "";
    liveAnnouncement = copy.threadCreated;
    if (threadsFloat) createdThread = { sectionKey: createdSectionKey, known };

    // Preserve focus after submit: keep any host-assigned focus, otherwise move focus
    // to the integrated ThreadPanel heading (SPEC-r6 §3), then the created pin, invoker, or layer.
    await tick();
    const doc = layerEl?.ownerDocument ?? (typeof document !== "undefined" ? document : null);
    const active = doc?.activeElement ?? null;
    if (active === null || active === doc?.body) {
      const panelHeading = effectivePanelOpen && !threadsFloat
        ? panelHostEl?.querySelector<HTMLElement>(".st-review-panel__heading, .st-drawer__title") ?? null
        : null;
      if (panelHeading) {
        panelHeading.focus();
      } else {
        const matchingPin = overlayEl?.querySelector<HTMLElement>(
          `.st-review-layer__pins [data-pin-section-key="${createdSectionKey.replace(/"/g, '\\"')}"] button.st-review-pin`,
        );
        if (matchingPin) {
          matchingPin.focus();
        } else if (threadsFloat) {
          // The new thread opens here and takes the focus as soon as it is listed.
          restoreFocusFallback(framePinButton(createdSectionKey) ?? invoker);
        } else {
          restoreFocusFallback(invoker);
        }
      }
    }
  }

  function handleComposerCancel() {
    if (threadsFloat) {
      closeSurface();
      return;
    }
    const invoker = composerSession?.invoker ?? null;
    composerSession = null;
    draftBody = "";
    void tick().then(() => {
      restoreFocusFallback(invoker);
    });
  }

  function handleSelectThread(threadId: string | null) {
    if (activeThreadId === undefined) {
      internalActiveThreadId = threadId;
    }
    if (threadId !== null) {
      panelDismissed = false;
    }
    onSelect?.(threadId);
  }

  function handlePanelClose() {
    if (panelOpen === undefined) {
      panelDismissed = true;
      panelRequested = false;
    }
    // Virtual frame path: return focus to the activating pin or shell button.
    if (isFrameMode && frameInvoker?.isConnected === true) {
      const target = frameInvoker;
      frameInvoker = null;
      target.focus();
    }
    onPanelClose?.();
  }

  function activateEntry(entry: ResolvedEntry) {
    openClusterId = null;
    handleSelectThread(entry.thread.threadId);
    onMarkRead?.(entry.thread.threadId);
    if (typeof (entry.element as HTMLElement).scrollIntoView === "function") {
      (entry.element as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
    }
    flashBox = entry.box;
    if (flashTimer !== undefined) clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashBox = null;
      flashTimer = undefined;
    }, 900);
  }

  function handleClusterPinActivate(cluster: PinCluster, event?: MouseEvent) {
    if (cluster.entries.length === 1) {
      activateEntry(cluster.entries[0]!);
      return;
    }
    if (openClusterId === cluster.id) {
      openClusterId = null;
    } else {
      clusterInvoker = (event?.currentTarget as HTMLElement | null) ?? null;
      openClusterId = cluster.id;
    }
  }

  function handleKeepEditing() {
    if (discardOnClose) {
      confirmDiscardOpen = false;
      discardOnClose = false;
      afterDiscard = null;
      surfaceEl?.querySelector<HTMLElement>("textarea")?.focus();
      return;
    }
    const returnTarget = confirmReturnFocus;
    confirmDiscardOpen = false;
    onModeChange?.("review");
    void tick().then(() => {
      if (mode !== "review") {
        confirmReturnFocus = null;
        restoreFocusFallback(returnTarget);
      }
    });
  }

  function handleDiscardDraft() {
    const returnTarget = confirmReturnFocus ?? composerSession?.invoker ?? null;
    const next = afterDiscard;
    confirmReturnFocus = null;
    clearTransientState();
    if (next !== null) {
      next();
      return;
    }
    void tick().then(() => {
      restoreFocusFallback(returnTarget);
    });
  }

  const classes = $derived(
    [
      "st-review-layer",
      `st-review-layer--${mode}`,
      threadsFloat ? "st-review-layer--floating" : undefined,
      className,
    ]
      .filter(Boolean)
      .join(" "),
  );
</script>

<div {...rest} bind:this={layerEl} class={classes} data-review-mode={mode} tabindex="-1">
  {#snippet composerBody(session: NonNullable<typeof composerSession>)}
    {#if composer}
      {@render composer({
        anchor: session.anchor,
        sectionKey: session.sectionKey,
        error: session.error,
        submit: handleComposerSubmit,
        cancel: handleComposerCancel,
        draft: draftBody,
        setDraft: (body) => {
          draftBody = body;
        },
      })}
    {:else}
      <CommentComposer
        author={currentUser}
        initialBody={draftBody}
        quotePreview={formatAnchorLabel(session.anchor, {
          labels: copy,
          formatAnchorLabel: anchorFormatter,
        })}
        labels={copy}
        anchorError={session.error}
        layout={threadsFloat ? "floating" : "full"}
        autofocus={true}
        trapFocus={true}
        onSubmit={handleComposerSubmit}
        onCancel={handleComposerCancel}
        onDraftChange={(next) => {
          draftBody = next;
        }}
      />
    {/if}
  {/snippet}

  {#snippet surfaceTools()}
    {#if liveSurfaceAnchor === null && surfaceHandle !== null}
      <CommentAction
        label={copy.goToPassage}
        glyph={Target}
        size="sm"
        placement="bottom"
        onclick={goToPassage}
      />
    {/if}
    <CommentAction
      label={copy.surfaceClose}
      glyph={X}
      size="sm"
      placement="bottom"
      onclick={closeSurface}
    />
  {/snippet}

  {#snippet threadHeader(context: CommentThreadHeaderContext)}
    {@const place = formatAnchorLabel(context.thread.anchor, {
      labels: copy,
      formatAnchorLabel: anchorFormatter,
    })}
    <div class="st-review-layer__surface-header">
      {#if openFrameKey !== null}
        <CommentAction
          label={copy.backToList}
          glyph={ArrowLeft}
          size="sm"
          placement="bottom"
          onclick={() => handleSelectThread(null)}
        />
      {/if}
      <p class="st-review-layer__surface-title" title={place}>{place}</p>
      {#if context.state === "closed"}
        <Badge size="sm" tone="success">{copy.stateResolved}</Badge>
      {:else if onResolve}
        <CommentAction
          label={copy.resolve}
          glyph={Check}
          size="sm"
          placement="bottom"
          disabled={context.pending}
          onclick={context.resolve}
        />
      {/if}
      {@render surfaceTools()}
    </div>
  {/snippet}

  {#snippet surfaceContent()}
    {#if composerSession}
      {@render composerBody(composerSession)}
    {:else if surfaceThread}
      {#key surfaceThread.threadId}
        {@const threadId = surfaceThread.threadId}
        <CommentThread
          thread={surfaceThread}
          {currentUser}
          {canModerate}
          {readState}
          labels={copy}
          formatAnchorLabel={anchorFormatter}
          layout="surface"
          header={threadHeader}
          replyDraft={replyDrafts.get(threadId) ?? ""}
          onReplyDraftChange={(body) => keepReplyDraft(threadId, body)}
          onReply={onReply ? (id, body) => announced(onReply(id, body), copy.replyPosted) : undefined}
          onResolve={onResolve ? (id) => announced(onResolve(id), copy.threadResolved) : undefined}
          onReopen={onReopen ? (id) => announced(onReopen(id), copy.threadReopened) : undefined}
          {onEditComment}
          {onDeleteComment}
          {onReanchor}
        />
      {/key}
    {:else}
      <div class="st-review-layer__surface-header st-review-layer__surface-header--list">
        <p class="st-review-layer__surface-title">
          {fillLabel(copy.clusterThreadsMany, { count: surfaceCluster.length })}
        </p>
        {@render surfaceTools()}
      </div>
      <ul class="st-review-layer__cluster-list" data-surface-scroll="">
        {#each surfaceCluster as thread (thread.threadId)}
          {@const first = thread.comments[0]}
          {@const count = thread.comments.length}
          {@const unread = isUnread(thread, currentUser, readState)}
          <li>
            <button
              type="button"
              class="st-review-layer__cluster-item st-review-layer__cluster-item--thread"
              data-thread-id={thread.threadId}
              data-unread={unread ? "true" : "false"}
              onclick={() => openFrameThread(thread.threadId)}
            >
              <span class="st-review-layer__cluster-author">
                {first?.authorship.author.displayLabel ?? ""}
                {#if unread}
                  <span class="st-review-layer__unread-dot" role="img" aria-label={copy.unread}></span>
                {/if}
              </span>
              <span class="st-review-layer__cluster-preview">{first?.body ?? ""}</span>
              <span class="st-review-layer__cluster-count">
                {fillLabel(count === 1 ? copy.commentCountOne : copy.commentCountMany, { count })}
                {#if thread.state === "closed"}
                  <Badge size="sm" tone="success">{copy.stateResolved}</Badge>
                {/if}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/snippet}

  {#snippet transientState()}
    {#if confirmDiscardOpen}
      <div
        bind:this={confirmDialogEl}
        class="st-review-layer__confirm"
        role="alertdialog"
        aria-modal="true"
        aria-label={copy.discardTitle}
        tabindex="-1"
      >
        <p class="st-review-layer__confirm-text">
          {discardOnClose ? copy.discardOnCloseMessage : copy.discardMessage}
        </p>
        <div class="st-review-layer__confirm-actions">
          <Button type="button" variant="danger" size="sm" onclick={handleDiscardDraft}>
            {copy.discardConfirm}
          </Button>
          <Button type="button" variant="secondary" size="sm" class="st-review-layer__confirm-keep" onclick={handleKeepEditing}>
            {copy.discardKeep}
          </Button>
        </div>
      </div>
    {/if}

    <div class="st-review-layer__sr-live" aria-live="polite" aria-atomic="true">
      {liveAnnouncement}
    </div>
  {/snippet}

  {#if children && !showFrame}
    <div bind:this={slotHostEl} class="st-review-layer__content">
      {@render children()}
    </div>
  {/if}

  {#if showFrame}
    <div bind:this={frameWrapperEl} class="st-review-layer__frame" data-review-frame="true">
      {#if frame}
        {@render frame()}
      {/if}
      {#if mode === "review"}
        <svg
          class="st-review-layer__frame-svg"
          width={frameSize.width}
          height={frameSize.height}
          role="group"
          aria-label={copy.pinsLabel}
        >
          {#if surfaceBlock}
            <rect
              class="st-review-layer__block-outline"
              x={surfaceBlock.left}
              y={surfaceBlock.top}
              width={surfaceBlock.width}
              height={surfaceBlock.height}
              rx="6"
              aria-hidden="true"
            />
          {/if}
          {#if flashBox}
            <rect
              class="st-review-layer__flash-rect"
              x={flashBox.left}
              y={flashBox.top}
              width={flashBox.width}
              height={flashBox.height}
              rx="6"
              aria-hidden="true"
            />
          {/if}
          {#each framePins as pin (pin.id)}
            {@const opened = threadsFloat && surfaceKind !== null && surfaceKey === pin.sectionKey}
            <foreignObject
              class="st-review-layer__pin-slot"
              class:st-review-layer__pin-slot--touch={framePinSlot > PIN_SLOT_HEIGHT_PX}
              x={pin.x}
              y={pin.y}
              width={pin.slotWidth}
              height={framePinSlot}
              data-pin-placement={pin.placement}
              data-pin-section-key={pin.sectionKey}
            >
              <CommentPin
                index={pin.primaryIndex}
                count={pin.totalComments}
                unread={pin.unreadCount > 0}
                resolved={pin.allResolved}
                active={pin.anyActive || opened}
                expanded={threadsFloat ? opened : undefined}
                label={pin.ariaLabel}
                variant={pin.entries.length > 1 ? "cluster" : "element"}
                onclick={(event) => handleFrameClusterActivate(pin, event)}
              />
            </foreignObject>
          {/each}
        </svg>
        {#if threadsFloat}
          {#if controls === "overlay" && (canRequestPanel || (canComment && anchorSource))}
            <div
              bind:this={controlsEl}
              class="st-review-layer__controls"
              class:st-review-layer__controls--away={frameArmed ||
                (surfaceKind !== null && surfacePlacement?.band === true)}
            >
              {#if canComment && anchorSource}
                <CommentAction
                  label={copy.addComment}
                  glyph={MessageSquarePlus}
                  size="touch"
                  variant="secondary"
                  onclick={(event) => {
                    const invoker = event.currentTarget;
                    leaveSurface(() => void startFrameCapture(invoker));
                  }}
                />
              {/if}
              {#if canRequestPanel}
                <CommentAction
                  label={unreadThreads > 0
                    ? `${copy.allComments}, ${fillLabel(copy.panelUnreadCount, { count: unreadThreads })}`
                    : copy.allComments}
                  tooltip={copy.allComments}
                  glyph={PanelRight}
                  size="touch"
                  variant="secondary"
                  expanded={effectivePanelOpen}
                  onclick={(event) => togglePanel(event.currentTarget)}
                >
                  {#if unreadThreads > 0}
                    <span class="st-review-layer__control-badge" aria-hidden="true">
                      {unreadThreads}
                    </span>
                  {/if}
                </CommentAction>
              {/if}
            </div>
          {/if}
          {#if frameArmed || frameCaptureStale}
            <div class="st-review-layer__notice" role="status">
              <span class="st-review-layer__capture-text">
                {frameArmed ? copy.capturePrompt : copy.captureError}
              </span>
              <CommentAction
                label={frameArmed ? copy.captureCancel : copy.surfaceClose}
                glyph={X}
                size="sm"
                onclick={() => {
                  if (frameArmed) cancelFrameCapture();
                  frameCaptureStale = false;
                }}
              />
            </div>
          {/if}
          {#if surfaceKind !== null && surfacePlacement}
            <!-- The two empty SVGs hold the surface at its place: their size
                 comes from attributes, which a strict parent CSP allows. -->
            <div class="st-review-layer__float" data-surface-side={surfacePlacement.side}>
              <svg
                class="st-review-layer__float-start"
                width={surfacePlacement.insets.left}
                height={surfacePlacement.insets.top}
                aria-hidden="true"
              ></svg>
              <div
                bind:this={surfaceEl}
                class="st-review-layer__surface"
                class:st-review-layer__surface--band={surfacePlacement.band}
                class:st-review-layer__surface--end={surfacePlacement.align === "end"}
                role="dialog"
                aria-label={surfaceLabel}
                data-surface-kind={surfaceKind}
                tabindex="-1"
              >
                {@render surfaceContent()}
              </div>
              <svg
                class="st-review-layer__float-end"
                width={surfacePlacement.insets.right}
                height={surfacePlacement.insets.bottom}
                aria-hidden="true"
              ></svg>
            </div>
          {/if}
        {/if}
      {/if}
    </div>
    {#if mode === "review" && threadsFloat && surfaceKind !== null && surfacePlacement === null}
      <!-- No usable place over the frame: the same surface, under it. -->
      <div class="st-review-layer__flow">
        <div
          bind:this={surfaceEl}
          class="st-review-layer__surface st-review-layer__surface--flow"
          role="dialog"
          aria-label={surfaceLabel}
          data-surface-kind={surfaceKind}
          tabindex="-1"
        >
          {@render surfaceContent()}
        </div>
      </div>
    {:else if mode === "review" && !threadsFloat}
      <div class="st-review-layer__flow">
        {#if canComment && anchorSource}
          {#if frameArmed}
            <div class="st-review-layer__capture" role="status">
              <span class="st-review-layer__capture-text">
                {copy.capturePrompt}
              </span>
              <Button type="button" variant="secondary" size="sm" onclick={cancelFrameCapture}>
                {copy.captureCancel}
              </Button>
            </div>
          {:else if !composerSession}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onclick={(event) => startFrameCapture(event.currentTarget)}
            >
              {copy.addComment}
            </Button>
          {/if}
        {/if}
        {#if openFrameCluster}
          <div
            bind:this={clusterPopoverEl}
            class="st-review-layer__cluster-popover st-review-layer__cluster-popover--flow"
            role="dialog"
            aria-label={copy.clusterTitle}
            tabindex="-1"
          >
            <ul class="st-review-layer__cluster-list">
              {#each openFrameCluster.entries as item (item.thread.threadId)}
                {@const preview = item.thread.comments[0]?.body ?? ""}
                {@const threadUnread = isUnread(item.thread, currentUser, readState)}
                <li>
                  <button
                    type="button"
                    class="st-review-layer__cluster-item"
                    data-unread={threadUnread ? "true" : "false"}
                    onclick={() => activateFrameThread(item.thread, item.handle, item.box, clusterInvoker)}
                  >
                    <span class="st-review-layer__cluster-index">{item.thread.comments.length}</span>
                    <span class="st-review-layer__cluster-preview">{preview}</span>
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
        {#if frameCaptureStale}
          <p class="st-review-layer__capture-error" role="status">
            {copy.captureError}
          </p>
        {/if}
        {#if composerSession}
          <div
            class="st-review-layer__composer st-review-layer__composer--flow"
            role="dialog"
            aria-label={copy.composerTitle}
          >
            {@render composerBody(composerSession)}
          </div>
        {/if}
      </div>
    {/if}
    {@render transientState()}
  {:else}
  <div
    bind:this={overlayEl}
    class="st-review-layer__overlay"
    data-review-overlay="true"
    style:top={resolution.overlayBox ? `${resolution.overlayBox.top}px` : undefined}
    style:left={resolution.overlayBox ? `${resolution.overlayBox.left}px` : undefined}
    style:width={resolution.overlayBox ? `${resolution.overlayBox.width}px` : undefined}
    style:height={resolution.overlayBox ? `${resolution.overlayBox.height}px` : undefined}
  >
    {#if mode === "review"}
      {#if hoverBox}
        <div
          class="st-review-layer__hover-outline"
          aria-hidden="true"
          style:top={`${hoverBox.top}px`}
          style:left={`${hoverBox.left}px`}
          style:width={`${hoverBox.width}px`}
          style:height={`${hoverBox.height}px`}
        ></div>
      {/if}

      {#if flashBox}
        <div
          class="st-review-layer__flash"
          aria-hidden="true"
          style:top={`${flashBox.top}px`}
          style:left={`${flashBox.left}px`}
          style:width={`${flashBox.width}px`}
          style:height={`${flashBox.height}px`}
        ></div>
      {/if}

      <div class="st-review-layer__pins" role="group" aria-label={copy.pinsLabel}>
        {#each clusters as cluster (cluster.id)}
          <div
            class="st-review-layer__pin-anchor"
            data-pin-placement={cluster.pinPlacement}
            data-pin-section-key={cluster.entries[0]?.thread.sectionKey ?? undefined}
            style:top={`${cluster.pinTop}px`}
            style:left={`${cluster.pinLeft}px`}
          >
            <CommentPin
              index={cluster.primaryIndex}
              count={cluster.totalComments}
              unread={cluster.unreadCount > 0}
              resolved={cluster.allResolved}
              active={cluster.anyActive}
              label={cluster.ariaLabel}
              variant={cluster.variant}
              onclick={(event) => handleClusterPinActivate(cluster, event)}
            />
          </div>
        {/each}
      </div>

      {#if gutterPins.length > 0}
        <div class="st-review-layer__gutter" aria-hidden="false">
          {#each gutterPins as item (item.cluster.id)}
            <div
              class="st-review-layer__gutter-pin"
              style:top={`${item.positioned.y}px`}
            >
              <CommentPin
                index={item.cluster.primaryIndex}
                count={item.cluster.totalComments}
                unread={item.cluster.unreadCount > 0}
                resolved={item.cluster.allResolved}
                active={item.cluster.anyActive}
                label={item.cluster.ariaLabel}
                variant="margin"
                tabindex={-1}
                onclick={(event) => handleClusterPinActivate(item.cluster, event)}
              />
            </div>
          {/each}
        </div>
      {/if}

      {#if openCluster}
        <div
          bind:this={clusterPopoverEl}
          class="st-review-layer__cluster-popover"
          role="dialog"
          aria-label={copy.clusterTitle}
          tabindex="-1"
          style:top={`${openCluster.box.top + 28}px`}
          style:left={`${Math.max(0, openCluster.box.left)}px`}
        >
          <ul class="st-review-layer__cluster-list">
            {#each openCluster.entries as entry (entry.thread.threadId)}
              {@const preview = entry.thread.comments[0]?.body ?? ""}
              {@const threadUnread = isUnread(entry.thread, currentUser, readState)}
              <li>
                <button
                  type="button"
                  class="st-review-layer__cluster-item"
                  data-unread={threadUnread ? "true" : "false"}
                  onclick={() => activateEntry(entry)}
                >
                  <span class="st-review-layer__cluster-index">{entry.thread.comments.length}</span>
                  <span class="st-review-layer__cluster-preview">{preview}</span>
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      {#if pendingSelection && !composerSession}
        <div
          bind:this={selectionTriggerEl}
          class="st-review-layer__selection-trigger"
          style:top={`${pendingSelection.top}px`}
          style:left={`${pendingSelection.left}px`}
        >
          <Button
            type="button"
            variant="primary"
            size="sm"
            onpointerdown={handleSelectionTriggerPointerDown}
            onmousedown={handleSelectionTriggerPointerDown}
            onfocusout={handleSelectionTriggerFocusOut}
            onclick={handleSelectionTriggerClick}
          >
            {copy.addComment}
          </Button>
        </div>
      {/if}

      {#if composerSession}
        <div
          class="st-review-layer__composer"
          role="dialog"
          aria-label={copy.composerTitle}
          style:top={`${composerSession.top}px`}
          style:left={`${composerSession.left}px`}
        >
          {@render composerBody(composerSession)}
        </div>
      {/if}
    {/if}

    {@render transientState()}
  </div>
  {/if}

  {#if panelMounted}
    <div
      bind:this={panelHostEl}
      class="st-review-layer__panel"
      class:st-review-layer__panel--open={effectivePanelOpen}
    >
      <ThreadPanel
        threads={isFrameMode ? framePanelThreads : resolution.resolved.map((entry) => entry.thread)}
        orphaned={isFrameMode ? framePartition.orphaned : resolution.orphaned}
        {currentUser}
        activeThreadId={threadsFloat && frameActiveThread ? null : effectiveActiveThreadId}
        filter={panelFilter}
        open={effectivePanelOpen}
        {readState}
        {canModerate}
        compact={panelCompact}
        labels={copy}
        formatAnchorLabel={anchorFormatter}
        onSelect={handlePanelSelect}
        onFilterChange={onPanelFilterChange}
        onClose={handlePanelClose}
        {onReply}
        {onResolve}
        {onReopen}
        {onEditComment}
        {onDeleteComment}
        {onReanchor}
        {onMarkRead}
      />
    </div>
  {/if}
</div>

<style>
  .st-review-layer {
    position: relative;
  }

  .st-review-layer__content {
    position: relative;
  }

  .st-review-layer__overlay {
    left: 0;
    pointer-events: none;
    position: absolute;
    top: 0;
    z-index: var(--st-component-review-layer-zIndex, 40);
  }

  /*
   * Virtual frame path (strict parent CSP: `style-src 'self'`, no
   * `unsafe-inline`). All geometry travels through SVG numeric attributes
   * (`x`, `y`, `width`, `height`) — never `style` attributes, runtime
   * `<style>` tags, or CSSOM mutations, which CSP3 checks as inline style
   * (style-src-attr). Presentation comes only from these static classes,
   * shipped in the external shell CSS allowed by `'self'`.
   */
  .st-review-layer__frame {
    border: 0;
    overflow: clip;
    padding: 0;
    position: relative;
  }

  .st-review-layer__frame > :global(iframe) {
    background: transparent;
    border: 0;
    display: block;
    padding: 0;
    width: 100%;
  }

  .st-review-layer__frame-svg {
    height: 100%;
    left: 0;
    overflow: visible;
    pointer-events: none;
    position: absolute;
    top: 0;
    width: 100%;
  }

  .st-review-layer__pin-slot {
    overflow: visible;
    pointer-events: auto;
  }

  .st-review-layer__pin-slot > :global(.st-review-pin) {
    height: 100%;
    width: 100%;
  }

  /* Coarse pointers: the slot grows to 44px, the drawn pin keeps its size in
     the middle of it (a disc when it holds only its icon), and the whole slot
     answers the touch. */
  .st-review-layer__pin-slot--touch > :global(.st-review-pin) {
    display: flex;
    height: 1.75rem;
    margin: 0.5rem auto;
    min-width: 1.75rem;
    width: fit-content;
  }

  .st-review-layer__pin-slot--touch > :global(.st-review-pin)::before {
    content: "";
    height: 2.75rem;
    left: 50%;
    min-width: 2.75rem;
    position: absolute;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 100%;
  }

  .st-review-layer__block-outline {
    fill: none;
    pointer-events: none;
    stroke: var(--st-semantic-border-interactive, #2563eb);
    stroke-dasharray: 5 4;
    stroke-width: 1.5;
  }

  .st-review-layer__flash-rect {
    fill: color-mix(
      in srgb,
      var(--st-component-review-flash, var(--st-semantic-feedback-info, #2563eb)) 18%,
      transparent
    );
    pointer-events: none;
    stroke: var(--st-semantic-border-interactive, #2563eb);
    stroke-width: 2;
  }

  .st-review-layer__flow {
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    justify-items: start;
    margin-top: var(--st-spacing-3, 0.75rem);
  }

  /* Floating threads. The surface sits in the middle cell of a 3 x 3 grid; the
     first and last cells hold two empty SVGs whose width and height attributes
     are its distances to the edges of the frame. */
  .st-review-layer__float {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: auto minmax(0, 1fr) auto;
    inset: 0;
    pointer-events: none;
    position: absolute;
    z-index: 3;
  }

  .st-review-layer__float-start,
  .st-review-layer__float-end {
    display: block;
    visibility: hidden;
  }

  .st-review-layer__float-start {
    grid-area: 1 / 1;
  }

  .st-review-layer__float-end {
    grid-area: 3 / 3;
  }

  .st-review-layer__surface {
    align-self: start;
    background: var(--st-semantic-surface-raised, #ffffff);
    border: 1px solid var(--st-semantic-border-subtle, #cbd5e1);
    border-radius: var(--st-radius-md, 0.5rem);
    box-shadow: 0 12px 32px rgb(15 23 42 / 0.2);
    box-sizing: border-box;
    color: var(--st-semantic-text-primary);
    display: flex;
    flex-direction: column;
    grid-area: 2 / 2;
    justify-self: start;
    max-height: 100%;
    min-height: 0;
    pointer-events: auto;
    /* SURFACE_WIDTH_PX: the placement counts in frame pixels. */
    width: min(360px, 100%);
  }

  .st-review-layer__surface:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive, #2563eb);
    outline-offset: 1px;
  }

  .st-review-layer__surface--band {
    width: 100%;
  }

  .st-review-layer__surface--end {
    align-self: end;
  }

  .st-review-layer__surface--flow {
    box-shadow: none;
    max-height: none;
  }

  /* The surface draws the frame: whatever composer the host renders in it has none. */
  .st-review-layer__surface > :global(.st-review-composer) {
    background: transparent;
    border: 0;
    min-height: 0;
    overflow: auto;
  }

  .st-review-layer__surface-header {
    align-items: center;
    display: flex;
    flex: 1 1 auto;
    /* 32px buttons, 44px targets: 12px apart they never overlap. */
    gap: var(--st-spacing-3, 0.75rem);
    min-width: 0;
  }

  .st-review-layer__surface-header--list {
    border-bottom: 1px solid var(--st-semantic-border-subtle);
    flex: 0 0 auto;
    padding: var(--st-spacing-2, 0.5rem) var(--st-spacing-2, 0.5rem) var(--st-spacing-2, 0.5rem)
      var(--st-spacing-3, 0.75rem);
  }

  .st-review-layer__surface-title {
    color: var(--st-semantic-text-secondary);
    flex: 1 1 auto;
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1.4;
    margin: 0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The frame clips what leaves it: the last tooltips open towards the inside. */
  .st-review-layer__surface-header > :global(.st-tooltip:last-child .st-tooltip__content),
  .st-review-layer__controls > :global(.st-tooltip .st-tooltip__content),
  .st-review-layer__notice > :global(.st-tooltip .st-tooltip__content) {
    left: auto;
    right: 0;
    transform: none;
  }

  .st-review-layer__surface > .st-review-layer__cluster-list {
    align-content: start;
    min-height: 0;
    overflow: auto;
    padding: var(--st-spacing-1, 0.25rem);
  }

  .st-review-layer__controls {
    bottom: var(--st-spacing-4, 1rem);
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    pointer-events: none;
    position: absolute;
    right: var(--st-spacing-4, 1rem);
    z-index: 2;
  }

  .st-review-layer__controls > :global(.st-tooltip) {
    border-radius: var(--st-component-iconButton-radius, 0.375rem);
    box-shadow: 0 4px 14px rgb(15 23 42 / 0.18);
    pointer-events: auto;
  }

  /* Hidden, not removed: the button that opened a surface can take the focus back. */
  .st-review-layer__controls--away {
    visibility: hidden;
  }

  .st-review-layer__control-badge {
    background: var(--st-component-review-unreadDot, var(--st-semantic-feedback-info, #2563eb));
    border: 1.5px solid var(--st-semantic-surface-raised, #ffffff);
    border-radius: 999px;
    box-sizing: border-box;
    color: var(--st-semantic-text-inverse, #ffffff);
    font-size: 0.6875rem;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    line-height: 1;
    min-width: 1.125rem;
    padding: 0.1875rem 0.25rem;
    position: absolute;
    right: -0.375rem;
    text-align: center;
    top: -0.375rem;
  }

  .st-review-layer__notice {
    align-items: center;
    background: var(--st-semantic-surface-raised, #ffffff);
    border: 1px solid var(--st-semantic-border-subtle, #cbd5e1);
    border-radius: var(--st-radius-md, 0.5rem);
    bottom: var(--st-spacing-4, 1rem);
    box-shadow: 0 4px 14px rgb(15 23 42 / 0.18);
    box-sizing: border-box;
    display: flex;
    gap: var(--st-spacing-3, 0.75rem);
    left: 50%;
    max-width: calc(100% - 2 * var(--st-spacing-4, 1rem));
    padding: var(--st-spacing-2, 0.5rem) var(--st-spacing-2, 0.5rem) var(--st-spacing-2, 0.5rem)
      var(--st-spacing-3, 0.75rem);
    position: absolute;
    transform: translateX(-50%);
    width: max-content;
    z-index: 2;
  }

  /* With floating threads the frame takes the height the host gives to the layer, and
     from 48rem up the panel is a column beside the page, never over it. */
  .st-review-layer--floating {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
  }

  @media (min-width: 48rem) {
    .st-review-layer--floating {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .st-review-layer--floating > .st-review-layer__frame,
    .st-review-layer--floating > .st-review-layer__flow {
      grid-column: 1;
    }

    .st-review-layer--floating > .st-review-layer__panel {
      grid-area: 1 / 2;
      max-height: 100%;
      min-height: 0;
      overflow: auto;
    }

    .st-review-layer--floating > .st-review-layer__panel--open {
      display: grid;
      width: min(var(--st-component-review-panel-width, 24rem), 40vw);
    }
  }

  .st-review-layer__capture {
    align-items: center;
    background: var(--st-semantic-surface-raised, #ffffff);
    border: 1px solid var(--st-semantic-border-subtle, #cbd5e1);
    border-radius: var(--st-radius-md, 0.5rem);
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-2, 0.5rem);
    padding: var(--st-spacing-2, 0.5rem) var(--st-spacing-3, 0.75rem);
    pointer-events: auto;
  }

  .st-review-layer__capture-text {
    color: var(--st-semantic-text-primary);
    font-size: 0.8125rem;
  }

  .st-review-layer__capture-error {
    color: var(--st-semantic-feedback-error, #b91c1c);
    font-size: 0.8125rem;
    margin: 0;
  }

  .st-review-layer__cluster-popover--flow {
    max-width: min(24rem, 100%);
    position: static;
  }

  .st-review-layer__composer--flow {
    max-width: min(24rem, 100%);
    min-width: min(18rem, 100%);
    position: static;
  }

  .st-review-layer__hover-outline {
    border: 1.5px dashed
      var(--st-component-review-hoverOutline, var(--st-semantic-border-interactive, #2563eb));
    border-radius: var(--st-radius-sm, 0.375rem);
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
  }

  .st-review-layer__flash {
    background: color-mix(
      in srgb,
      var(--st-component-review-flash, var(--st-semantic-feedback-info, #2563eb)) 18%,
      transparent
    );
    border: 2px solid var(--st-semantic-border-interactive, #2563eb);
    border-radius: var(--st-radius-sm, 0.375rem);
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
    animation: st-review-flash 900ms ease-out forwards;
  }

  @keyframes st-review-flash {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .st-review-layer__flash {
      animation: none;
    }
  }

  .st-review-layer__pins {
    inset: 0;
    pointer-events: none;
    position: absolute;
  }

  .st-review-layer__pin-anchor {
    pointer-events: auto;
    position: absolute;
  }

  .st-review-layer__gutter {
    bottom: 0;
    pointer-events: none;
    position: absolute;
    right: calc(-1 * var(--st-component-review-gutter-offset, 2.5rem));
    top: 0;
    width: var(--st-component-review-gutter-width, 2rem);
  }

  .st-review-layer__gutter-pin {
    pointer-events: auto;
    position: absolute;
    right: 0;
  }

  @media (max-width: 47.999rem) {
    .st-review-layer__gutter {
      display: none;
    }
  }

  .st-review-layer__cluster-popover {
    background: var(--st-semantic-surface-raised, #ffffff);
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-md, 0.5rem);
    box-shadow: 0 12px 32px rgb(15 23 42 / 0.16);
    max-width: 20rem;
    padding: var(--st-spacing-2, 0.5rem);
    pointer-events: auto;
    position: absolute;
    z-index: 60;
  }

  .st-review-layer__cluster-list {
    display: grid;
    gap: var(--st-spacing-1, 0.25rem);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .st-review-layer__cluster-item {
    align-items: center;
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--st-radius-sm, 0.375rem);
    color: var(--st-semantic-text-primary);
    cursor: pointer;
    display: flex;
    font: inherit;
    font-size: 0.8125rem;
    gap: var(--st-spacing-2, 0.5rem);
    padding: var(--st-spacing-1, 0.25rem) var(--st-spacing-2, 0.5rem);
    text-align: start;
    width: 100%;
  }

  .st-review-layer__cluster-item:hover {
    background: var(--st-semantic-surface-subtle, #f1f5f9);
  }

  .st-review-layer__cluster-item:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive, #2563eb);
    outline-offset: 1px;
  }

  .st-review-layer__cluster-item--thread {
    display: grid;
    gap: 0.125rem;
    justify-items: start;
    min-height: 2.75rem;
    padding: var(--st-spacing-2, 0.5rem) var(--st-spacing-3, 0.75rem);
  }

  .st-review-layer__cluster-author {
    align-items: center;
    display: inline-flex;
    font-weight: 600;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-review-layer__cluster-item--thread .st-review-layer__cluster-preview {
    max-width: 100%;
  }

  .st-review-layer__cluster-count {
    align-items: center;
    color: var(--st-semantic-text-secondary);
    display: inline-flex;
    font-size: 0.75rem;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-review-layer__unread-dot {
    background: var(--st-component-review-unreadDot, var(--st-semantic-feedback-info, #2563eb));
    border-radius: 999px;
    display: inline-block;
    height: 0.5rem;
    width: 0.5rem;
  }

  .st-review-layer__cluster-index {
    color: var(--st-semantic-text-secondary);
    font-weight: 700;
  }

  .st-review-layer__cluster-preview {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-review-layer__selection-trigger {
    pointer-events: auto;
    position: absolute;
    transform: translateY(0.25rem);
    z-index: 65;
  }

  .st-review-layer__composer {
    max-width: min(24rem, 92vw);
    min-width: 18rem;
    pointer-events: auto;
    position: absolute;
    z-index: 70;
  }

  .st-review-layer__confirm {
    background: var(--st-semantic-surface-raised, #ffffff);
    border: 1px solid var(--st-semantic-border-strong, #cbd5e1);
    border-radius: var(--st-radius-md, 0.5rem);
    box-shadow: 0 18px 40px rgb(15 23 42 / 0.2);
    display: grid;
    gap: var(--st-spacing-3, 0.75rem);
    left: 50%;
    max-width: 24rem;
    padding: var(--st-spacing-4, 1rem);
    pointer-events: auto;
    position: fixed;
    top: 20%;
    transform: translateX(-50%);
    z-index: 100;
  }

  .st-review-layer__confirm-text {
    color: var(--st-semantic-text-primary);
    font-size: 0.875rem;
    margin: 0;
  }

  .st-review-layer__confirm-actions {
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    justify-content: flex-end;
  }

  .st-review-layer__sr-live {
    border: 0;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    height: 1px;
    overflow: hidden;
    padding: 0;
    position: absolute;
    white-space: nowrap;
    width: 1px;
  }

  :global(::highlight(st-review-text)) {
    background-color: var(
      --st-component-review-highlight-background,
      rgb(250 204 21 / 0.35)
    );
  }

  :global(::highlight(st-review-text-active)) {
    background-color: var(
      --st-component-review-highlight-activeBackground,
      rgb(37 99 235 / 0.25)
    );
  }

  :global(::highlight(st-review-text-resolved)) {
    background-color: var(
      --st-component-review-highlight-resolvedBackground,
      rgb(21 128 61 / 0.16)
    );
  }
</style>
