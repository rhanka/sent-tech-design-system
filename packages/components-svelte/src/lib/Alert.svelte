<script lang="ts">
  import "./phone-actions.css";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type AlertProps = Omit<HTMLAttributes<HTMLElement>, "class"> & {
    tone?: "info" | "success" | "warning" | "error";
    title: string;
    message?: string;
    class?: string;
    actions?: Snippet;
    children?: Snippet;
  };

  let {
    tone = "info",
    title,
    message,
    class: className,
    actions,
    children,
    ...rest
  }: AlertProps = $props();

  const classes = () => ["st-alert", `st-alert--${tone}`, className].filter(Boolean).join(" ");
  const role = () => (tone === "error" || tone === "warning" ? "alert" : "status");
</script>

<section {...rest} class={classes()} role={role()}>
  <div class="st-alert__content">
    <h2 class="st-alert__title">{title}</h2>
    {#if message}<p class="st-alert__message">{message}</p>{/if}
    {@render children?.()}
  </div>
  {#if actions}
    <div class="st-alert__actions">
      {@render actions()}
    </div>
  {/if}
</section>

<style>
  .st-alert {
    background: var(--st-component-alert-background, var(--st-semantic-surface-raised));
    border: 1px solid var(--st-component-alert-border, var(--st-semantic-border-subtle));
    border-radius: 0;
    color: var(--st-component-alert-text, var(--st-semantic-text-primary));
    display: grid;
    font-size: var(--st-component-alert-fontSize, inherit);
    line-height: var(--st-component-alert-lineHeight, normal);
    letter-spacing: var(--st-component-alert-letterSpacing, normal);
    gap: var(--st-spacing-4, 1rem);
    text-align: center;
    position: relative;
    padding: var(--st-component-alert-paddingTop, var(--st-spacing-4, 1rem))
      var(--st-component-alert-paddingRight, var(--st-spacing-4, 1rem))
      var(--st-component-alert-paddingBottom, var(--st-spacing-4, 1rem))
      var(--st-component-alert-paddingLeft, var(--st-spacing-4, 1rem));
  }

  .st-alert__content {
    display: grid;
    gap: var(--st-spacing-1, 0.25rem);
  }

  .st-alert__title {
    font-size: 0.9375rem;
    margin: 0;
  }

  .st-alert__message {
    color: var(--st-semantic-text-secondary);
    font-size: 0.875rem;
    line-height: 1.5;
    margin: 0;
  }

  .st-alert__actions {
    align-items: start;
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    justify-content: center;
  }
</style>
