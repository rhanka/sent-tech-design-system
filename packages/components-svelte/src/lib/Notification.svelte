<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type NotificationProps = Omit<HTMLAttributes<HTMLElement>, "class"> & {
    tone?: "info" | "success" | "warning" | "error";
    title: string;
    message?: string;
    dismissible?: boolean;
    dismissLabel?: string;
    locale?: string;
    onDismiss?: () => void;
    class?: string;
    actions?: Snippet;
    children?: Snippet;
  };

  let {
    tone = "info",
    title,
    message,
    dismissible = false,
    dismissLabel,
    locale = "fr-FR",
    onDismiss,
    class: className,
    actions,
    children,
    ...rest
  }: NotificationProps = $props();

  const isFr = $derived(locale.toLowerCase().startsWith("fr"));
  const resolvedDismissLabel = $derived(dismissLabel ?? (isFr ? "Fermer" : "Dismiss"));

  const classes = () =>
    ["st-notification", `st-notification--${tone}`, className].filter(Boolean).join(" ");

  const canDismiss = () => dismissible && typeof onDismiss === "function";
  const role = () => (tone === "error" ? "alert" : "status");

  const onDismissClick = () => onDismiss?.();
</script>

<section {...rest} class={classes()} role={role()}>
  <div class="st-notification__content">
    <h2 class="st-notification__title">{title}</h2>
    {#if message}
      <p class="st-notification__message">{message}</p>
    {/if}
    {@render children?.()}
  </div>
  <div class="st-notification__meta">
    {#if actions}
      <div class="st-notification__actions">
        {@render actions()}
      </div>
    {/if}
    {#if canDismiss()}
      <button
        type="button"
        class="st-notification__close"
        aria-label={resolvedDismissLabel}
        title={resolvedDismissLabel}
        onclick={onDismissClick}
      >
        ×
      </button>
    {/if}
  </div>
</section>

<style>
  .st-notification {
    background: var(--st-component-notification-background, var(--st-semantic-surface-raised));
    border: 1px solid var(--st-component-notification-border, var(--st-semantic-border-subtle));
    border-radius: 0;
    color: var(--st-component-notification-text, var(--st-semantic-text-primary));
    box-sizing: border-box;
    display: grid;
    gap: var(--st-spacing-4, 1rem);
    position: relative;
    text-align: center;
    padding: var(--st-spacing-4, 1rem);
    width: min(100%, 32rem);
  }


  .st-notification__content {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
  }

  .st-notification__title {
    font-size: 0.9375rem;
    margin: 0;
  }

  .st-notification__message {
    color: var(--st-semantic-text-secondary);
    font-size: 0.875rem;
    line-height: 1.5;
    margin: 0;
  }

  .st-notification__meta {
    display: contents;
  }

  .st-notification__actions {
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    justify-content: center;
  }

  .st-notification:has(.st-notification__close) .st-notification__content {
    padding-inline: 2rem;
  }

  .st-notification__close {
    align-items: center;
    background: transparent;
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-border-radius-full, 999px);
    color: var(--st-semantic-text-secondary);
    cursor: var(--st-cursor-interactive, pointer);
    display: inline-flex;
    font-size: 0.875rem;
    height: 1.75rem;
    justify-content: center;
    min-width: 1.75rem;
    inset-block-start: var(--st-spacing-4, 1rem);
    inset-inline-end: var(--st-spacing-4, 1rem);
    position: absolute;
    padding: 0;
    width: 1.75rem;
  }

  .st-notification__close:hover {
    background: var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle));
  }
  @media (width < 600px) {
    .st-notification:has(.st-notification__close) .st-notification__content {
      padding-inline: 2.75rem;
    }

    .st-notification__close {
      width: 44px;
      height: 44px;
    }

    :global(.st-notification__actions:has(> :is(button, a[href]):first-child):not(:has(> :nth-child(3)))) {
      direction: ltr;
      width: 100%;
    }

    :global(.st-notification__actions:has(> :is(button, a[href]):first-child):not(:has(> :nth-child(3))) > :is(button, a[href])) {
      flex: 1 1 0;
      min-width: 0;
    }

    :global(.st-notification__actions:has(> :is(button, a[href]):first-child):not(:has(> :nth-child(3))) > :is(button, a[href])) {
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 48px;
      min-height: 44px;
      max-height: 48px;
      padding: 0 var(--st-spacing-2, 0.5rem);
      text-align: center;
      white-space: normal;
      word-break: normal;
      overflow-wrap: normal;
      width: 100%;
    }
  }
</style>
