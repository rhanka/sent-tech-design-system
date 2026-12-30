<script lang="ts">
  import { X } from "./lucide/index.js";
  import { enterModal } from "./modal-layer.js";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type ModalProps = Omit<HTMLAttributes<HTMLElement>, "class"> & {
    open?: boolean;
    title: string;
    description?: string;
    /** Set the alignment of the dialog text and footer actions. */
    alignment?: "start" | "center";
    closeLabel?: string;
    class?: string;
    /** Ferme sur clic du fond + Échap (défaut true). `false` = modale « statique »
     *  (étape obligatoire, wizard) que seul un bouton explicite peut fermer. */
    dismissible?: boolean;
    closeOnOutsideClick?: boolean;
    preventDismiss?: boolean;
    keepCloseFocusable?: boolean;
    lockScroll?: boolean;
    /** Override d'empilement (z-index du fond) — pour superposer une modale au-dessus
     *  d'un tiroir/une autre modale. Défaut = token `--st-component-overlay-zIndex`. */
    zIndex?: number;
    children?: Snippet;
    footer?: Snippet;
    onclose?: () => void;
  };

  let {
    open = false,
    title,
    description,
    alignment,
    closeLabel = "Close",
    class: className,
    dismissible = true,
    closeOnOutsideClick = true,
    preventDismiss = false,
    keepCloseFocusable = false,
    lockScroll = false,
    zIndex,
    children,
    footer,
    onclose,
    ...rest
  }: ModalProps = $props();

  const classes = () => ["st-modal", alignment && `st-modal--${alignment}`, className].filter(Boolean).join(" ");

  let current: ReturnType<typeof enterModal> | undefined;

  function requestClose() {
    if (!preventDismiss && onclose) current?.close(onclose);
  }

  function layer(dialog: HTMLElement, lock: boolean) {
    current = enterModal(dialog, () => {
      if (!dismissible || preventDismiss || !onclose) return false;
      requestClose();
      return true;
    }, lock);
    return { destroy: current.destroy, update: current.setLockScroll };
  }

  function onBackdropClick(event: MouseEvent) {
    if (dismissible && closeOnOutsideClick && event.target === event.currentTarget) requestClose();
  }
</script>

{#if open}
  <div
    class="st-modal__backdrop"
    onclick={onBackdropClick}
    role="presentation"
    style={zIndex != null ? `z-index:${zIndex}` : undefined}
  >
    <section
      {...rest}
      use:layer={lockScroll}
      class={classes()}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabindex="-1"
    >
      <header class="st-modal__header">
        <div>
          <h2 class="st-modal__title">{title}</h2>
          {#if description}<p class="st-modal__description">{description}</p>{/if}
        </div>
        {#if !preventDismiss || keepCloseFocusable}
          <button
            class="st-modal__close"
            type="button"
            aria-label={closeLabel}
            aria-disabled={preventDismiss || undefined}
            onclick={requestClose}
          >
            <X size={18} strokeWidth={2.25} aria-hidden="true" />
          </button>
        {/if}
      </header>
      <div class="st-modal__body">
        {@render children?.()}
      </div>
      {#if footer}
        <footer class="st-modal__footer">
          {@render footer()}
        </footer>
      {/if}
    </section>
  </div>
{/if}

<style>
  .st-modal__backdrop {
    align-items: center;
    background: var(--st-component-overlay-backdrop, var(--st-semantic-surface-overlay));
    display: grid;
    inset: 0;
    justify-items: center;
    padding: var(--st-spacing-4, 1rem);
    position: fixed;
    z-index: var(--st-component-overlay-zIndex, 90);
  }

  .st-modal {
    background: var(--st-component-overlay-surface, var(--st-semantic-surface-raised));
    border: 1px solid var(--st-component-overlay-border, var(--st-semantic-border-subtle));
    border-radius: var(--st-component-overlay-radius, 0.5rem);
    box-shadow: var(--st-component-overlay-shadow, 0 18px 45px rgb(15 23 42 / 0.18));
    color: var(--st-semantic-text-primary);
    display: grid;
    gap: var(--st-spacing-4, 1rem);
    max-height: min(42rem, calc(100vh - 2rem));
    max-width: 36rem;
    overflow: auto;
    padding: var(--st-spacing-4, 1rem);
    width: min(100%, 36rem);
  }

  .st-modal__header {
    align-items: start;
    display: flex;
    gap: var(--st-spacing-4, 1rem);
    justify-content: space-between;
  }

  .st-modal__title {
    font-size: 1.25rem;
    line-height: 1.2;
    margin: 0;
  }

  .st-modal__description {
    color: var(--st-semantic-text-secondary);
    line-height: 1.5;
    margin: 0.5rem 0 0;
  }

  .st-modal__close {
    align-items: center;
    background: transparent;
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-small, 0.375rem);
    color: var(--st-semantic-text-primary);
    cursor: pointer;
    display: inline-flex;
    height: 2rem;
    justify-content: center;
    width: 2rem;
  }

  .st-modal__body {
    line-height: 1.5;
  }

  .st-modal__footer {
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    justify-content: flex-end;
  }

  .st-modal--start {
    text-align: start;
  }

  .st-modal--start .st-modal__footer {
    justify-content: flex-start;
  }

  .st-modal--center {
    box-sizing: border-box;
    text-align: center;
  }

  .st-modal--center .st-modal__header {
    justify-content: center;
    position: relative;
  }

  .st-modal--center .st-modal__header:has(.st-modal__close) {
    min-height: 2rem;
    padding-inline: 2.5rem;
  }

  .st-modal--center .st-modal__close {
    inset-block-start: 0;
    inset-inline-end: 0;
    position: absolute;
  }

  .st-modal--center .st-modal__footer {
    justify-content: center;
  }

  @media (width < 600px) {
    .st-modal { box-sizing: border-box; }

    :global(.st-modal__footer:has(> :is(button, a[href]):first-child):not(:has(> :nth-child(3)))) {
      direction: ltr;
      width: 100%;
    }

    :global(.st-modal__footer:has(> :is(button, a[href]):first-child):not(:has(> :nth-child(3))) > :is(button, a[href])) {
      flex: 1 1 0;
      min-width: 0;
    }

    :global(.st-modal__footer:has(> :is(button, a[href]):first-child):not(:has(> :nth-child(3))) > :is(button, a[href])) {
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
