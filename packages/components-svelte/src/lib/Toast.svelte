<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type ToastProps = Omit<HTMLAttributes<HTMLElement>, "class"> & {
    tone?: "info" | "success" | "warning" | "error";
    title: string;
    message?: string;
    class?: string;
    actions?: Snippet;
  };

  let { tone = "info", title, message, class: className, actions, ...rest }: ToastProps = $props();
  const classes = () => ["st-toast", `st-toast--${tone}`, className].filter(Boolean).join(" ");
  const role = () => (tone === "error" ? "alert" : "status");
</script>

<section {...rest} class={classes()} role={role()}>
  <div class="st-toast__content">
    <h2 class="st-toast__title">{title}</h2>
    {#if message}<p class="st-toast__message">{message}</p>{/if}
  </div>
  {#if actions}
    <div class="st-toast__actions">
      {@render actions()}
    </div>
  {/if}
</section>

<style>
  .st-toast {
    background: var(--st-component-toast-background, var(--st-semantic-surface-raised));
    border: 1px solid var(--st-component-toast-border, var(--st-semantic-border-subtle));
    border-radius: 0;
    box-sizing: border-box;
    box-shadow: var(--st-component-toast-shadow, 0 18px 45px rgb(15 23 42 / 0.18));
    color: var(--st-component-toast-text, var(--st-semantic-text-primary));
    display: grid;
    gap: var(--st-spacing-4, 1rem);
    text-align: center;
    padding: var(--st-spacing-4, 1rem);
    width: min(100%, 28rem);
    z-index: var(--st-component-toast-zIndex, 60);
  }

  .st-toast__content {
    display: grid;
    gap: 0.25rem;
  }

  .st-toast__title {
    font-size: 0.9375rem;
    margin: 0;
  }

  .st-toast__message {
    color: var(--st-semantic-text-secondary);
    font-size: 0.875rem;
    line-height: 1.5;
    margin: 0;
  }

  .st-toast__actions {
    align-items: start;
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    justify-content: center;
  }

  @media (width < 600px) {
    :global(.st-toast__actions:has(> :is(button, a[href]):first-child):not(:has(> :nth-child(3)))) {
      direction: ltr;
      width: 100%;
    }

    :global(.st-toast__actions:has(> :is(button, a[href]):first-child):not(:has(> :nth-child(3))) > :is(button, a[href])) {
      flex: 1 1 0;
      min-width: 0;
    }

    :global(.st-toast__actions:has(> :is(button, a[href]):first-child):not(:has(> :nth-child(3))) > :is(button, a[href])) {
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
  /* Some ports provide a built-in close button in addition to the action slot. */
  :global(:where(.st-toast > button)) {
    justify-self: center;
  }

  @media (width < 600px) {
    :global(.st-toast > button) {
      box-sizing: border-box;
      height: 48px;
      width: 100%;
    }

    :global(.st-toast:has(> button):has(> .st-toast__actions > :is(button, a[href]):only-child)) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: var(--st-spacing-2, 0.5rem);
    }

    :global(.st-toast:has(> button):has(> .st-toast__actions > :is(button, a[href]):only-child) > .st-toast__content) {
      grid-column: 1 / -1;
    }
  }
</style>
