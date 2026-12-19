<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import StatusDot from "./StatusDot.svelte";
  import {
    DEFAULT_SESSION_STATUS_LABELS,
    DEFAULT_SESSION_STATUS_TONES,
    formatRelativeTime,
    type ChatCodeTone,
    type ChatSession,
    type ChatSessionGroup
  } from "./chat-code.js";

  type ChatSessionListProps = Omit<HTMLAttributes<HTMLElement>, "class" | "onselect"> & {
    /** Grouped sessions (for example by machine). Wins over `sessions`. */
    groups?: ChatSessionGroup[];
    /** Flat list, rendered as a single unlabelled group. */
    sessions?: ChatSession[];
    /** Selected session id (bindable). */
    activeId?: string;
    /** Emit selection intents without changing the current row. */
    controlled?: boolean;
    /** Accessible name (navigation landmark, or group when `landmark` is false). */
    label?: string;
    /** Render a `<nav>` landmark (default). Set false when a parent landmark (an AppShell aside) already wraps the list. */
    landmark?: boolean;
    statusLabels?: Record<string, string>;
    statusTones?: Record<string, ChatCodeTone>;
    agentLabels?: Record<string, string>;
    /** Locale used to format `updatedAt`. */
    locale?: string;
    /** Text when there is no session at all. */
    emptyLabel?: string;
    /** Custom empty rendering (replaces `emptyLabel`). */
    empty?: Snippet;
    onselect?: (id: string, session: ChatSession) => void;
    class?: string;
  };

  let {
    groups,
    sessions,
    activeId = $bindable(),
    controlled = false,
    label = "Sessions",
    landmark = true,
    statusLabels,
    statusTones,
    agentLabels,
    locale,
    emptyLabel = "No session",
    empty,
    onselect,
    class: className,
    ...rest
  }: ChatSessionListProps = $props();

  const uid = $props.id();

  const resolvedGroups = $derived<ChatSessionGroup[]>(
    groups ?? (sessions ? [{ id: "all", label: "", sessions }] : [])
  );
  const flat = $derived(resolvedGroups.flatMap((group) => group.sessions));
  const isEmpty = $derived(flat.length === 0);
  // Roving tabindex: the active row, else the first enabled row, is the single tab stop.
  const tabStopId = $derived(
    flat.find((s) => s.id === activeId && !s.disabled)?.id ?? flat.find((s) => !s.disabled)?.id
  );

  let listEl: HTMLElement | undefined = $state();

  const classes = () => ["st-chatSessionList", className].filter(Boolean).join(" ");

  const statusLabel = (status: string) => statusLabels?.[status] ?? DEFAULT_SESSION_STATUS_LABELS[status] ?? status;
  const statusTone = (status: string): ChatCodeTone =>
    statusTones?.[status] ?? DEFAULT_SESSION_STATUS_TONES[status] ?? "neutral";
  const agentLabel = (agent: string) => agentLabels?.[agent] ?? agent;
  const timeLabel = (session: ChatSession) =>
    session.relativeTime ?? formatRelativeTime(session.updatedAt, locale);

  function select(session: ChatSession, event?: MouseEvent) {
    if (session.disabled) {
      event?.preventDefault();
      return;
    }
    if (controlled) event?.preventDefault();
    else activeId = session.id;
    onselect?.(session.id, session);
  }

  const rowClick = (session: ChatSession) => (event: MouseEvent) => select(session, event);

  function rows(): HTMLElement[] {
    return Array.from(
      listEl?.querySelectorAll<HTMLElement>(".st-chatSessionList__item:not([aria-disabled='true'])") ?? []
    );
  }

  // Only recover focus if a live catalogue update removes or disables the
  // focused row. Updates while the owner is typing must leave focus alone.
  $effect.pre(() => {
    const next = flat;
    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement) || !listEl?.contains(focused)) return;
    const id = focused.dataset.sessionId;
    if (!id || next.some(row => row.id === id && !row.disabled)) return;
    const index = rows().indexOf(focused);
    void tick().then(() => {
      if (!listEl?.isConnected || (document.activeElement !== document.body && document.activeElement !== focused)) return;
      const available = rows();
      const selected = available.find(row => row.dataset.sessionId === activeId);
      (selected ?? available[Math.min(index, available.length - 1)])?.focus();
    });
  });

  function onKeydown(event: KeyboardEvent) {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const list = rows();
    const index = list.indexOf(document.activeElement as HTMLElement);
    if (index === -1) return;
    event.preventDefault();
    let next = index;
    if (event.key === "ArrowDown") next = Math.min(list.length - 1, index + 1);
    if (event.key === "ArrowUp") next = Math.max(0, index - 1);
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = list.length - 1;
    list[next]?.focus();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<svelte:element
  this={landmark ? "nav" : "div"}
  {...rest}
  class={classes()}
  role={landmark ? undefined : "group"}
  aria-label={label}
  bind:this={listEl}
  onkeydown={onKeydown}
>
  {#if isEmpty}
    <div class="st-chatSessionList__empty">
      {#if empty}{@render empty()}{:else}<p>{emptyLabel}</p>{/if}
    </div>
  {:else}
    {#each resolvedGroups as group (group.id)}
      {@const headingId = `st-chatSessionList-${uid}-${group.id}`}
      <div class="st-chatSessionList__group" role={group.label ? "group" : undefined} aria-labelledby={group.label ? headingId : undefined}>
        {#if group.label}
          <h3 class="st-chatSessionList__groupHeading" id={headingId}>
            {#if group.tone}<StatusDot tone={group.tone} size={8} aria-hidden="true" />{/if}
            <span class="st-chatSessionList__groupLabel">{group.label}</span>
            {#if group.description}<span class="st-chatSessionList__groupDesc">{group.description}</span>{/if}
          </h3>
        {/if}
        <ul class="st-chatSessionList__list">
          {#each group.sessions as session (session.id)}
            {@const active = session.id === activeId}
            {@const time = timeLabel(session)}
            <li>
              <svelte:element
                this={session.href ? "a" : "button"}
                type={session.href ? undefined : "button"}
                href={session.href && !session.disabled ? session.href : undefined}
                class="st-chatSessionList__item"
                class:st-chatSessionList__item--active={active}
                aria-current={active ? (session.href ? "page" : "true") : undefined}
                aria-disabled={session.disabled ? "true" : undefined}
                tabindex={session.id === tabStopId ? 0 : -1}
                data-session-id={session.id}
                data-status={session.status}
                role={session.href && session.disabled ? "link" : undefined}
                onclick={rowClick(session)}
              >
                <span class="st-chatSessionList__title">{session.title}</span>
                <span class="st-chatSessionList__meta">
                  {#if session.status}
                    <StatusDot tone={statusTone(session.status)} label={statusLabel(session.status)} pulse={session.status === "working"} />
                  {/if}
                  {#if session.agent}
                    <span class="st-chatSessionList__agent" data-agent={session.agent}>{agentLabel(session.agent)}</span>
                  {/if}
                  {#if time}<span class="st-chatSessionList__time">{time}</span>{/if}
                </span>
              </svelte:element>
            </li>
          {/each}
        </ul>
      </div>
    {/each}
  {/if}
</svelte:element>

<style>
  .st-chatSessionList {
    background: var(--st-component-chatSessionList-background, transparent);
    color: var(--st-semantic-text-primary);
    display: grid;
    gap: var(--st-spacing-4, 1rem);
    padding: var(--st-spacing-3, 0.75rem);
  }

  .st-chatSessionList__group {
    display: grid;
    gap: var(--st-spacing-1, 0.25rem);
  }

  .st-chatSessionList__groupHeading {
    align-items: center;
    color: var(--st-semantic-text-secondary);
    display: flex;
    font-size: 0.75rem;
    font-weight: 650;
    gap: var(--st-spacing-2, 0.5rem);
    margin: 0;
    padding: 0 var(--st-spacing-2, 0.5rem);
  }

  .st-chatSessionList__groupLabel {
    color: var(--st-semantic-text-primary);
    font-family: var(--st-font-mono, monospace);
  }

  .st-chatSessionList__groupDesc {
    font-weight: 400;
  }

  .st-chatSessionList__list {
    display: grid;
    gap: 0.125rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .st-chatSessionList__item {
    background: transparent;
    border: 0;
    border-radius: var(--st-radius-small, 0.375rem);
    box-sizing: border-box;
    color: var(--st-component-sideNav-itemText, var(--st-semantic-text-secondary));
    cursor: pointer;
    display: grid;
    font: inherit;
    gap: 0.125rem;
    padding: var(--st-spacing-2, 0.5rem) var(--st-spacing-3, 0.75rem);
    position: relative;
    text-align: start;
    text-decoration: none;
    width: 100%;
  }

  .st-chatSessionList__item:hover:not(.st-chatSessionList__item--active):not([aria-disabled="true"]) {
    background: var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle));
  }

  .st-chatSessionList__item:focus-visible {
    outline: var(--st-focus-width, 2px) solid var(--st-focus-color, var(--st-semantic-border-interactive));
    outline-offset: calc(-1 * var(--st-focus-width, 2px));
  }

  .st-chatSessionList__item--active {
    background: var(--st-component-sideNav-activeBackground, var(--st-semantic-surface-subtle));
    color: var(--st-component-sideNav-activeText, var(--st-semantic-text-primary));
  }

  .st-chatSessionList__item--active::before {
    background: var(--st-semantic-action-primary);
    border-radius: 999px;
    content: "";
    inset-block: var(--st-spacing-2, 0.5rem);
    inset-inline-start: 0;
    position: absolute;
    width: 3px;
  }

  .st-chatSessionList__item[aria-disabled="true"] {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .st-chatSessionList__title {
    color: var(--st-semantic-text-primary);
    font-size: 0.875rem;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-chatSessionList__item--active .st-chatSessionList__title {
    font-weight: 650;
  }

  .st-chatSessionList__meta {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    font-size: 0.75rem;
    gap: var(--st-spacing-1, 0.25rem) var(--st-spacing-2, 0.5rem);
  }

  .st-chatSessionList__agent {
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-pill, 999px);
    font-family: var(--st-font-mono, monospace);
    font-size: 0.6875rem;
    line-height: 1.4;
    padding: 0 0.375rem;
  }

  .st-chatSessionList__time {
    color: var(--st-semantic-text-secondary);
    font-variant-numeric: tabular-nums;
    margin-inline-start: auto;
  }

  .st-chatSessionList__empty {
    color: var(--st-semantic-text-secondary);
    font-size: 0.875rem;
    padding: var(--st-spacing-2, 0.5rem);
  }

  .st-chatSessionList__empty p {
    margin: 0;
  }
</style>
