<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import AppShell from "./AppShell.svelte";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";
  import ChatComposer from "./ChatComposer.svelte";
  import ChatSessionList from "./ChatSessionList.svelte";
  import ChatThread from "./ChatThread.svelte";
  import EmptyState from "./EmptyState.svelte";
  import IconButton from "./IconButton.svelte";
  import StatusDot from "./StatusDot.svelte";
  import { Menu, X } from "./lucide/index.js";
  import {
    DEFAULT_SESSION_STATUS_LABELS,
    DEFAULT_SESSION_STATUS_TONES,
    type ChatCodeIntentMap,
    type ChatCodePane,
    type ChatCodeTone,
    type ChatSession,
    type ChatSessionGroup
  } from "./chat-code.js";

  type ChatComposerSubmit = (payload: {
    message: string;
    source: "submit" | "keyboard";
    event?: SubmitEvent | KeyboardEvent;
  }) => void | Promise<void>;

  type ChatCodeWorkspaceProps = Omit<HTMLAttributes<HTMLDivElement>, "class" | "onselect" | "onsubmit"> & {
    /** `embedded` drops the outer frame so a host chrome (AppChrome) wraps the workspace. */
    layout?: "standalone" | "embedded";
    /** Id of the `<main>` landmark (for example `main-panel`). Generated when unset. */
    mainId?: string;
    /** Extra visible strings: `terminal`, `showTerminal`, `hideTerminal`, `conversation`, `panes`, `pending` (`{count}`). */
    labels?: Record<string, string>;
    /** Workspace title shown in the top bar when no session is selected. */
    title?: string;
    groups?: ChatSessionGroup[];
    sessions?: ChatSession[];
    /** Selected session id (bindable). */
    activeId?: string;
    controlled?: boolean;
    statusLabels?: Record<string, string>;
    statusTones?: Record<string, ChatCodeTone>;
    agentLabels?: Record<string, string>;
    locale?: string;
    /** Session-list landmark name and toggle label. */
    sessionsLabel?: string;
    /** Accessible name of the conversation log. */
    threadLabel?: string;
    /** Primary action for the selected session (for example "Take over"). Hidden when unset. */
    sessionActionLabel?: string;
    /** Intent kind carried by the session action. */
    sessionActionKind?: ChatCodeIntentMap["st-session-action"]["action"];
    sessionActionDisabled?: boolean;
    sessionActionBusy?: boolean;
    onsessionaction?: (session: ChatSession, intent: ChatCodeIntentMap["st-session-action"]) => void;
    /** Terminal context panel shown (bindable). `undefined` = layout default. */
    terminalOpen?: boolean;
    /** Visible pane on compact layouts (bindable); both panes stay mounted. */
    activePane?: ChatCodePane;
    /** Width in px under which the terminal folds behind its toggle by default. */
    wideBreakpoint?: number;
    /** Requests awaiting a decision, shown next to the session title. */
    pendingCount?: number;
    /** Layout-only panel change; the host may mirror it, never authorizes with it. */
    onpanechange?: (intent: ChatCodeIntentMap["st-pane-change"]) => void;
    onselect?: (id: string, session: ChatSession) => void;
    /** Compact layout (side pane behind a toggle). `undefined` = automatic under `compactBreakpoint`. */
    compact?: boolean;
    /** Width in px at or under which the workspace switches to compact (AppShell stacks at max-width 48rem). */
    compactBreakpoint?: number;
    /** Side pane open in compact mode (bindable). Ignored on wide layouts. */
    sidePaneOpen?: boolean;
    openSessionsLabel?: string;
    closeSessionsLabel?: string;
    /** Empty state shown in the main area when there is no session at all. */
    emptyTitle?: string;
    emptyMessage?: string;
    sessionListEmptyLabel?: string;
    /** Shared-contract name (ChatSessionListProperties) of `sessionListEmptyLabel`. */
    emptyLabel?: string;
    /** Built-in composer bindings (ignored when `composer` is provided). */
    composerValue?: string;
    composerPlaceholder?: string;
    composerDisabled?: boolean;
    composerBusy?: boolean;
    composerStoppable?: boolean;
    composerClearOnSubmit?: boolean;
    composerPreserveWhitespace?: boolean;
    composerError?: string;
    composerSendLabel?: string;
    composerStopLabel?: string;
    composerInputLabel?: string;
    onsubmit?: ChatComposerSubmit;
    onstop?: () => void;
    /** Conversation content (ChatMessage list). */
    children?: Snippet;
    /** Replaces the built-in composer. */
    composer?: Snippet;
    /** Replaces the built-in empty state. */
    empty?: Snippet;
    /** Application header above the session controls inside AppShell. */
    appHeader?: Snippet;
    /** Extra actions at the end of the top bar. */
    headerActions?: Snippet;
    /** Replaces the session list in the side pane (keeps the toggle behaviour). */
    sidePane?: Snippet;
    /** Interactive terminal, mounted once in the context panel and never re-created. */
    terminal?: Snippet;
    class?: string;
  };

  let {
    layout = "standalone",
    mainId: mainIdProp,
    labels,
    title = "Sessions",
    groups,
    sessions,
    activeId = $bindable(),
    controlled = false,
    statusLabels,
    statusTones,
    agentLabels,
    locale,
    sessionsLabel = "Sessions",
    threadLabel = "Conversation",
    sessionActionLabel,
    sessionActionKind = "take",
    sessionActionDisabled = false,
    sessionActionBusy = false,
    onsessionaction,
    terminalOpen = $bindable(),
    activePane = $bindable("conversation"),
    wideBreakpoint = 1200,
    pendingCount = 0,
    onpanechange,
    onselect,
    compact,
    compactBreakpoint = 768,
    sidePaneOpen = $bindable(false),
    openSessionsLabel = "Show sessions",
    closeSessionsLabel = "Hide sessions",
    emptyTitle = "No session",
    emptyMessage,
    sessionListEmptyLabel,
    emptyLabel,
    composerValue = $bindable(""),
    composerPlaceholder,
    composerDisabled = false,
    composerBusy = false,
    composerStoppable = false,
    composerClearOnSubmit = true,
    composerPreserveWhitespace = false,
    composerError,
    composerSendLabel,
    composerStopLabel,
    composerInputLabel,
    onsubmit,
    onstop,
    children,
    composer,
    empty,
    appHeader,
    headerActions,
    sidePane,
    terminal,
    class: className,
    ...rest
  }: ChatCodeWorkspaceProps = $props();

  const uid = $props.id();
  const paneId = `st-chatCodeWorkspace-${uid}-pane`;
  const mainId = $derived(mainIdProp ?? `st-chatCodeWorkspace-${uid}-main`);
  const terminalId = `st-chatCodeWorkspace-${uid}-terminal`;
  const conversationId = `st-chatCodeWorkspace-${uid}-conversation`;
  const tabId = (pane: ChatCodePane) => `st-chatCodeWorkspace-${uid}-tab-${pane}`;
  const label = (key: string, fallback: string) => labels?.[key] ?? fallback;
  // Typed here, not cast in markup: svelte-package keeps markup verbatim, so a
  // TS `as` in a template expression ships unparseable plain-JS Svelte.
  const paneTabs = $derived<{ pane: ChatCodePane; text: string; controls: string }[]>([
    { pane: "conversation", text: label("conversation", "Conversation"), controls: conversationId },
    { pane: "terminal", text: label("terminal", "Terminal"), controls: terminalId }
  ]);

  let rootEl: HTMLDivElement | undefined = $state();
  let toggleEl: HTMLElement | undefined = $state();
  let measuredWidth = $state<number | undefined>(undefined);

  const isCompact = $derived(
    compact ?? (measuredWidth !== undefined ? measuredWidth <= compactBreakpoint : false)
  );
  const paneVisible = $derived(!isCompact || sidePaneOpen);
  const tier = $derived(
    isCompact ? "compact" : measuredWidth !== undefined && measuredWidth < wideBreakpoint ? "medium" : "wide"
  );
  const tabbed = $derived(isCompact && Boolean(terminal));
  const terminalVisible = $derived(
    Boolean(terminal) && (isCompact ? activePane === "terminal" : (terminalOpen ?? tier === "wide"))
  );

  function setPane(pane: ChatCodePane) {
    activePane = pane;
    onpanechange?.({ pane, open: true });
  }

  function setSidePane(open: boolean) {
    sidePaneOpen = open;
    onpanechange?.({ pane: "sessions", open });
  }

  function onTabKeydown(event: KeyboardEvent) {
    const next: ChatCodePane | undefined = ({
      ArrowLeft: "conversation", Home: "conversation", ArrowRight: "terminal", End: "terminal"
    } as Record<string, ChatCodePane>)[event.key];
    if (!next) return;
    event.preventDefault();
    setPane(next);
    rootEl?.querySelector<HTMLElement>(`#${tabId(next)}`)?.focus();
  }

  function setTerminal(open: boolean) {
    terminalOpen = open;
    onpanechange?.({ pane: "terminal", open });
  }

  function runSessionAction(session: ChatSession) {
    if (sessionActionDisabled || sessionActionBusy) return;
    onsessionaction?.(session, { id: session.id, action: sessionActionKind });
  }

  const allSessions = $derived<ChatSession[]>(
    groups ? groups.flatMap((group) => group.sessions) : (sessions ?? [])
  );
  const activeSession = $derived(allSessions.find((session) => session.id === activeId));
  const activeGroup = $derived(
    groups?.find((group) => group.sessions.some((session) => session.id === activeId))
  );
  const hasSessions = $derived(allSessions.length > 0);

  const statusLabel = (status: string) =>
    statusLabels?.[status] ?? DEFAULT_SESSION_STATUS_LABELS[status] ?? status;
  const statusTone = (status: string): ChatCodeTone =>
    statusTones?.[status] ?? DEFAULT_SESSION_STATUS_TONES[status] ?? "neutral";
  const agentLabel = (agent: string) => agentLabels?.[agent] ?? agent;

  const classes = () =>
    ["st-chatCodeWorkspace", isCompact ? "st-chatCodeWorkspace--compact" : null, className]
      .filter(Boolean)
      .join(" ");

  $effect(() => {
    const node = rootEl;
    if (!node || compact !== undefined || typeof ResizeObserver === "undefined") return;
    measuredWidth = node.getBoundingClientRect().width || undefined;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) measuredWidth = width;
    });
    observer.observe(node);
    return () => observer.disconnect();
  });

  function handleSelect(id: string, session: ChatSession) {
    onselect?.(id, session);
    if (isCompact && sidePaneOpen) {
      setSidePane(false);
      queueMicrotask(() => toggleEl?.focus());
    }
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== "Escape" || !isCompact || !sidePaneOpen) return;
    const target = event.target as Node | null;
    const pane = rootEl?.querySelector(`#${paneId}`);
    // From inside the drawer or from its toggle (focus stays there after a click).
    if (!target || !(pane?.contains(target) || toggleEl?.contains(target))) return;
    event.preventDefault();
    setSidePane(false);
    toggleEl?.focus();
  }

  function captureToggle(node: HTMLElement) {
    toggleEl = node.querySelector("button") ?? node;
  }
</script>

{#snippet topBar()}
  {@render appHeader?.()}
  <div class="st-chatCodeWorkspace__bar">
    {#if isCompact}
      <span class="st-chatCodeWorkspace__toggle" use:captureToggle>
        <IconButton
          size="sm"
          variant="ghost"
          aria-label={sidePaneOpen ? closeSessionsLabel : openSessionsLabel}
          aria-expanded={sidePaneOpen}
          aria-controls={paneId}
          onclick={() => setSidePane(!sidePaneOpen)}
        >
          {#if sidePaneOpen}<X size={18} aria-hidden="true" />{:else}<Menu size={18} aria-hidden="true" />{/if}
        </IconButton>
      </span>
    {/if}
    <div class="st-chatCodeWorkspace__heading">
      {#if activeSession}
        <p class="st-chatCodeWorkspace__title">{activeSession.title}</p>
        <p class="st-chatCodeWorkspace__subtitle">
          {#if activeGroup?.label}<span>{activeGroup.label}</span>{/if}
          {#if activeSession.agent}<span class="st-chatCodeWorkspace__agent">{agentLabel(activeSession.agent)}</span>{/if}
          {#if activeSession.status}
            <StatusDot tone={statusTone(activeSession.status)} label={statusLabel(activeSession.status)} />
          {/if}
          {#if pendingCount > 0}
            <Badge tone="warning">{label("pending", "{count} pending").replace("{count}", String(pendingCount))}</Badge>
          {/if}
        </p>
      {:else}
        <p class="st-chatCodeWorkspace__title">{title}</p>
      {/if}
    </div>
    <div class="st-chatCodeWorkspace__barActions">
      {#if activeSession && sessionActionLabel}
        <Button
          size="sm"
          variant={sessionActionKind === "release" ? "secondary" : "primary"}
          disabled={sessionActionDisabled || sessionActionBusy || activeSession.disabled}
          aria-busy={sessionActionBusy || undefined}
          data-session-action={sessionActionKind}
          onclick={() => runSessionAction(activeSession)}>{sessionActionLabel}</Button
        >
      {/if}
      {#if terminal && !isCompact}
        <Button
          size="sm"
          variant="ghost"
          class="st-chatCodeWorkspace__terminalToggle"
          aria-expanded={terminalVisible}
          aria-controls={terminalId}
          onclick={() => setTerminal(!terminalVisible)}
        >
          {terminalVisible ? label("hideTerminal", "Hide terminal") : label("showTerminal", "Show terminal")}
        </Button>
      {/if}
      {@render headerActions?.()}
    </div>
  </div>
  {#if tabbed}
    <!-- svelte-ignore a11y_interactive_supports_focus -->
    <div class="st-chatCodeWorkspace__tabs" role="tablist" aria-label={label("panes", "Session panes")} onkeydown={onTabKeydown}>
      {#each paneTabs as { pane, text, controls } (pane)}
        <Button
          size="sm"
          variant={activePane === pane ? "secondary" : "ghost"}
          role="tab"
          id={tabId(pane)}
          class="st-chatCodeWorkspace__tab"
          aria-selected={activePane === pane}
          aria-controls={controls}
          tabindex={activePane === pane ? 0 : -1}
          onclick={() => setPane(pane)}>{text}</Button
        >
      {/each}
    </div>
  {/if}
{/snippet}

{#snippet pane()}
  <div class="st-chatCodeWorkspace__pane" id={paneId} hidden={!paneVisible}>
    {#if sidePane}
      {@render sidePane()}
    {:else}
      <ChatSessionList
        {groups}
        {sessions}
        {controlled}
        bind:activeId
        label={sessionsLabel}
        {statusLabels}
        {statusTones}
        {agentLabels}
        {locale}
        landmark={false}
        emptyLabel={sessionListEmptyLabel ?? emptyLabel}
        onselect={handleSelect}
      />
    {/if}
  </div>
{/snippet}

{#snippet mainArea()}
  <div
    class="st-chatCodeWorkspace__main"
    id={conversationId}
    role={tabbed ? "tabpanel" : undefined}
    aria-labelledby={tabbed ? tabId("conversation") : undefined}
  >
    {#if isCompact && sidePaneOpen}
      <!-- Pointer-only scrim: keyboard users close with Escape or the toggle. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="st-chatCodeWorkspace__scrim" aria-hidden="true" onclick={() => setSidePane(false)}></div>
    {/if}
    {#if !hasSessions && !sidePane}
      <div class="st-chatCodeWorkspace__empty">
        {#if empty}{@render empty()}{:else}<EmptyState title={emptyTitle} message={emptyMessage} />{/if}
      </div>
    {:else}
      <ChatThread label={threadLabel} class="st-chatCodeWorkspace__thread">
        {@render children?.()}
      </ChatThread>
      <div class="st-chatCodeWorkspace__composer">
        {#if composer}
          {@render composer()}
        {:else}
          <ChatComposer
            bind:value={composerValue}
            placeholder={composerPlaceholder}
            disabled={composerDisabled || !activeSession || activeSession.disabled}
            busy={composerBusy}
            stoppable={composerStoppable}
            clearOnSubmit={composerClearOnSubmit}
            preserveWhitespace={composerPreserveWhitespace}
            error={composerError}
            sendLabel={composerSendLabel}
            stopLabel={composerStopLabel}
            inputAriaLabel={composerInputLabel}
            {onsubmit}
            {onstop}
          />
        {/if}
      </div>
    {/if}
  </div>
{/snippet}

{#snippet contextArea()}
  <div
    class="st-chatCodeWorkspace__terminal"
    id={terminalId}
    role={tabbed ? "tabpanel" : undefined}
    aria-labelledby={tabbed ? tabId("terminal") : undefined}
  >
    {@render terminal?.()}
  </div>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  {...rest}
  bind:this={rootEl}
  class={classes()}
  data-compact={isCompact ? "true" : "false"}
  data-layout={layout}
  data-tier={tier}
  data-active-pane={tabbed ? activePane : undefined}
  data-pane-open={paneVisible ? "true" : "false"}
  data-terminal-open={terminalVisible ? "true" : "false"}
  onkeydown={onKeydown}
>
  <AppShell
    variant="workspace"
    class="st-chatCodeWorkspace__shell"
    {mainId}
    navigationLabel={sessionsLabel}
    contextLabel={label("terminal", "Terminal")}
    topChrome={topBar}
    navigationPanel={pane}
    main={mainArea}
    contextPanel={terminal ? contextArea : undefined}
  />
</div>

<style>
  .st-chatCodeWorkspace {
    background: var(--st-component-chatCodeWorkspace-background, var(--st-semantic-surface-default));
    block-size: var(--st-component-chatCodeWorkspace-height, 100%);
    border: 1px solid var(--st-component-chatCodeWorkspace-border, var(--st-semantic-border-subtle));
    border-radius: var(--st-component-chatCodeWorkspace-radius, var(--st-radius-md, 0.5rem));
    box-sizing: border-box;
    min-block-size: 0;
    overflow: hidden;
    position: relative;
  }

  .st-chatCodeWorkspace[data-layout="embedded"] {
    border: 0;
    border-radius: 0;
  }

  /* Hidden, never unmounted: the host terminal keeps its node and subscription. */
  .st-chatCodeWorkspace[data-terminal-open="false"] :global(.st-appShell__contextPanel) {
    display: none;
  }

  /* Intermediate width: list and thread keep their columns, the terminal
     opens over the thread from the inline end. */
  .st-chatCodeWorkspace[data-tier="medium"] :global(.st-appShell__contextPanel) {
    box-shadow: var(--st-component-chatCodeWorkspace-drawerShadow, var(--st-shadow-floating, none));
    inline-size: min(var(--st-appShell-context-width), 70%);
    inset-block: 0;
    inset-inline-end: 0;
    position: absolute;
    z-index: calc(var(--st-component-chatCodeWorkspace-drawer-zIndex, 20) - 2);
  }

  /* Compact: one pane at a time. The hidden thread keeps its box (scroll,
     draft) but leaves focus and the accessibility tree. */
  .st-chatCodeWorkspace--compact :global(.st-appShell__body) {
    flex-direction: row;
  }

  .st-chatCodeWorkspace--compact :global(.st-appShell__contextPanel) {
    border: 0;
    flex: 1 1 0;
    inline-size: auto;
    max-block-size: none;
  }

  .st-chatCodeWorkspace[data-active-pane="terminal"] :global(.st-appShell__main) {
    inset: 0;
    pointer-events: none;
    position: absolute;
    visibility: hidden;
  }

  /* Same 48rem edge as AppShell: when a host keeps the medium or wide layout
     under it (compact={false} or a lower compactBreakpoint), the AppShell
     column stacking is undone so the terminal overlay geometry still holds. */
  @media (max-width: 48rem) {
    .st-chatCodeWorkspace:not(.st-chatCodeWorkspace--compact) :global(.st-appShell__body) {
      flex-flow: row nowrap;
    }

    .st-chatCodeWorkspace:not(.st-chatCodeWorkspace--compact) :global(.st-appShell__navigationPanel) {
      border-block-end: 0;
      border-inline-end: 1px solid var(--st-component-appShell-border, var(--st-semantic-border-subtle));
      inline-size: var(--st-appShell-navigation-width);
      max-block-size: none;
    }

    .st-chatCodeWorkspace:not(.st-chatCodeWorkspace--compact) :global(.st-appShell__contextPanel) {
      border-block-end: 0;
      border-inline-start: 1px solid var(--st-component-appShell-border, var(--st-semantic-border-subtle));
      max-block-size: none;
    }

    .st-chatCodeWorkspace[data-tier="wide"] :global(.st-appShell__contextPanel) {
      inline-size: var(--st-appShell-context-width);
    }
  }

  .st-chatCodeWorkspace__tabs {
    border-block-start: 1px solid var(--st-semantic-border-subtle);
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    padding: var(--st-spacing-2, 0.5rem) max(var(--st-spacing-3, 0.75rem), env(safe-area-inset-right))
      var(--st-spacing-2, 0.5rem) max(var(--st-spacing-3, 0.75rem), env(safe-area-inset-left));
  }

  .st-chatCodeWorkspace__tabs :global(.st-chatCodeWorkspace__tab) {
    flex: 1 1 0;
  }

  .st-chatCodeWorkspace--compact .st-chatCodeWorkspace__terminal {
    padding-block-end: env(safe-area-inset-bottom);
  }

  .st-chatCodeWorkspace__terminal {
    block-size: 100%;
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  .st-chatCodeWorkspace :global(.st-chatCodeWorkspace__shell) {
    block-size: 100%;
    min-block-size: 0;
  }

  .st-chatCodeWorkspace__bar {
    align-items: center;
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    min-block-size: 3.5rem;
    padding: var(--st-spacing-2, 0.5rem) var(--st-spacing-4, 1rem);
  }

  .st-chatCodeWorkspace--compact .st-chatCodeWorkspace__bar {
    padding-inline: max(var(--st-spacing-2, 0.5rem), env(safe-area-inset-left))
      max(var(--st-spacing-3, 0.75rem), env(safe-area-inset-right));
  }

  .st-chatCodeWorkspace__toggle {
    display: inline-flex;
  }

  .st-chatCodeWorkspace__heading {
    display: grid;
    flex: 1 1 auto;
    gap: 0.125rem;
    min-inline-size: 0;
  }

  .st-chatCodeWorkspace__title {
    font-size: 0.9375rem;
    font-weight: 650;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-chatCodeWorkspace__subtitle {
    align-items: center;
    color: var(--st-semantic-text-secondary);
    display: flex;
    flex-wrap: wrap;
    font-size: 0.75rem;
    gap: var(--st-spacing-1, 0.25rem) var(--st-spacing-2, 0.5rem);
    margin: 0;
  }

  .st-chatCodeWorkspace__agent {
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-pill, 999px);
    font-family: var(--st-font-mono, monospace);
    font-size: 0.6875rem;
    padding: 0 0.375rem;
  }

  .st-chatCodeWorkspace__barActions {
    align-items: center;
    display: inline-flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-chatCodeWorkspace__pane {
    block-size: 100%;
    overflow-y: auto;
  }

  .st-chatCodeWorkspace__pane[hidden] {
    display: none;
  }

  /* Compact: the navigation aside becomes an overlay drawer over the body,
     opened from the top-bar toggle. Hidden entirely while closed. */
  .st-chatCodeWorkspace--compact :global(.st-appShell__navigationPanel) {
    border-block-end: 0;
    border-inline-end: 1px solid var(--st-component-appShell-border, var(--st-semantic-border-subtle));
    box-shadow: var(--st-component-chatCodeWorkspace-drawerShadow, var(--st-shadow-floating, none));
    inline-size: min(20rem, 85%);
    inset-block: 0;
    inset-inline-start: 0;
    max-block-size: none;
    position: absolute;
    z-index: var(--st-component-chatCodeWorkspace-drawer-zIndex, 20);
  }

  .st-chatCodeWorkspace--compact[data-pane-open="false"] :global(.st-appShell__navigationPanel) {
    display: none;
  }

  /* Rendered inside <main>, positioned against the AppShell body: it dims the
     body, never the top bar. On the compact Terminal tab <main> is hidden and
     inert to the pointer, so the scrim opts back in to stay visible and close
     the drawer on click over the terminal. */
  .st-chatCodeWorkspace__scrim {
    background: var(--st-component-chatCodeWorkspace-scrim, var(--st-semantic-surface-overlay));
    inset: 0;
    pointer-events: auto;
    position: absolute;
    visibility: visible;
    z-index: calc(var(--st-component-chatCodeWorkspace-drawer-zIndex, 20) - 1);
  }

  .st-chatCodeWorkspace__main {
    --st-component-chatThread-maxHeight: none;
    --st-component-chatThread-minHeight: 0;
    --st-component-chatThread-radius: 0;
    block-size: 100%;
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  .st-chatCodeWorkspace__main :global(.st-chatCodeWorkspace__thread) {
    flex: 1 1 auto;
    min-block-size: 0;
    padding: var(--st-spacing-4, 1rem);
  }

  .st-chatCodeWorkspace__composer {
    border-block-start: 1px solid var(--st-semantic-border-subtle);
    flex: 0 0 auto;
    padding: var(--st-spacing-3, 0.75rem) var(--st-spacing-4, 1rem);
    padding-block-end: max(var(--st-spacing-3, 0.75rem), env(safe-area-inset-bottom));
  }

  .st-chatCodeWorkspace--compact .st-chatCodeWorkspace__composer {
    padding-inline: max(var(--st-spacing-3, 0.75rem), env(safe-area-inset-left))
      max(var(--st-spacing-3, 0.75rem), env(safe-area-inset-right));
  }

  /* Narrow code and long output scroll inside their block, never the page. */
  .st-chatCodeWorkspace__main {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .st-chatCodeWorkspace__main :global(pre) {
    max-inline-size: 100%;
    overflow-x: auto;
    overflow-wrap: normal;
  }

  .st-chatCodeWorkspace__empty {
    align-items: safe center;
    min-block-size: 0;
    overflow: auto;
    display: flex;
    flex: 1 1 auto;
    justify-content: center;
    padding: var(--st-spacing-6, 1.5rem);
  }
</style>
